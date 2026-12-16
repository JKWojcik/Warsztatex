import {
  AI_ANSWER_MAX_LENGTH,
  AI_CITATIONS_MAX,
  AI_CONTEXT_MAX_CHARS,
  AI_SEARCH_TERMS_MAX,
  AI_SEARCH_TERM_MIN_LENGTH,
} from "@/lib/ai/config";
import { AI_NO_MATCH_MESSAGE } from "@/lib/ai/messages";
import type {
  AccountData,
  AiAskResult,
  AiCitation,
  AiEntityType,
  AiSource,
  ClientContextRow,
  ServiceContextRow,
  VehicleContextRow,
} from "@/lib/ai/types";
import { escapeLikePattern, isUuid } from "@/lib/records";

const SEARCH_STOPWORDS = new Set<string>([
  "kiedy",
  "ostatnio",
  "jaki",
  "jaka",
  "jakie",
  "jakim",
  "jakiego",
  "jakiej",
  "czy",
  "dla",
  "oraz",
  "lub",
  "tego",
  "tej",
  "tym",
  "ktory",
  "ktora",
  "ktore",
  "ktorego",
  "ktorej",
  "ktorym",
  "ktorych",
  "jak",
  "kto",
  "gdzie",
  "ile",
  "mnie",
  "moje",
  "moja",
  "moj",
  "mojego",
  "mojej",
  "auta",
  "auto",
  "usluga",
  "uslugi",
  "usluge",
  "uslug",
  "klient",
  "klienta",
  "klienci",
  "klientow",
  "dane",
]);

const TABLE_SEARCH_COLUMNS: Record<"clients" | "vehicles" | "services", readonly string[]> = {
  clients: ["full_name_sort", "phone"],
  vehicles: ["make_sort", "model_sort", "registration_number_sort"],
  services: ["description_sort"],
};

const AI_ENTITY_TYPES = new Set<string>(["service", "vehicle", "client"]);

const SECTION_CLIENTS = "KLIENCI";
const SECTION_VEHICLES = "AUTA";
const SECTION_SERVICES = "USŁUGI";
const BASE_CONTEXT_LENGTH = `${SECTION_CLIENTS}\n\n${SECTION_VEHICLES}\n\n${SECTION_SERVICES}`.length;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readUnknownArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? (value as unknown[]) : null;
}

function isAiEntityType(value: unknown): value is AiEntityType {
  return typeof value === "string" && AI_ENTITY_TYPES.has(value);
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l");
}

function buildSection(header: string, lines: string[]): string {
  return lines.length > 0 ? `${header}\n${lines.join("\n")}` : header;
}

function toClientRow(row: ClientContextRow): ClientContextRow {
  return {
    id: row.id,
    full_name: row.full_name,
    phone: row.phone,
    created_at: row.created_at,
  };
}

function toVehicleRow(row: VehicleContextRow): VehicleContextRow {
  return {
    id: row.id,
    client_id: row.client_id,
    make: row.make,
    model: row.model,
    registration_number: row.registration_number,
    created_at: row.created_at,
  };
}

function toServiceRow(row: ServiceContextRow): ServiceContextRow {
  return {
    id: row.id,
    vehicle_id: row.vehicle_id,
    service_date: row.service_date,
    description: row.description,
    created_at: row.created_at,
  };
}

function parseCitation(raw: unknown): AiCitation | null {
  if (!isRecord(raw)) {
    return null;
  }

  const keys = Object.keys(raw);

  if (keys.length !== 2 || !("type" in raw) || !("id" in raw)) {
    return null;
  }

  const { type, id } = raw;

  if (!isAiEntityType(type) || typeof id !== "string" || !isUuid(id)) {
    return null;
  }

  return { type, id: id.toLowerCase() };
}

function resolveSource(
  citation: AiCitation,
  clientsById: Map<string, ClientContextRow>,
  vehiclesById: Map<string, VehicleContextRow>,
  servicesById: Map<string, ServiceContextRow>,
): AiSource | null {
  if (citation.type === "service") {
    const service = servicesById.get(citation.id);

    if (!service) {
      return null;
    }

    const vehicle = vehiclesById.get(service.vehicle_id);

    if (!vehicle) {
      return null;
    }

    return {
      type: "service",
      id: service.id,
      serviceDate: service.service_date,
      description: service.description,
      vehicleId: service.vehicle_id,
      vehicleLabel: `${vehicle.make} ${vehicle.model} — ${vehicle.registration_number}`,
      href: `/vehicles/${service.vehicle_id}`,
    };
  }

  if (citation.type === "vehicle") {
    const vehicle = vehiclesById.get(citation.id);

    if (!vehicle) {
      return null;
    }

    const client = clientsById.get(vehicle.client_id);

    if (!client) {
      return null;
    }

    return {
      type: "vehicle",
      id: vehicle.id,
      make: vehicle.make,
      model: vehicle.model,
      registrationNumber: vehicle.registration_number,
      ownerName: client.full_name,
      href: `/vehicles/${vehicle.id}`,
    };
  }

  const client = clientsById.get(citation.id);

  if (!client) {
    return null;
  }

  return {
    type: "client",
    id: client.id,
    fullName: client.full_name,
    phone: client.phone,
    href: `/clients/${client.id}`,
  };
}

export function extractSearchTerms(question: string): string[] {
  const normalized = normalizeSearchText(question);
  const tokens = normalized.match(/[a-z0-9]+/g) ?? [];
  const terms: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (token.length < AI_SEARCH_TERM_MIN_LENGTH || SEARCH_STOPWORDS.has(token) || seen.has(token)) {
      continue;
    }

    seen.add(token);
    terms.push(token);

    if (terms.length >= AI_SEARCH_TERMS_MAX) {
      break;
    }
  }

  return terms;
}

export function buildTableSearchFilter(table: "clients" | "vehicles" | "services", terms: string[]): string | null {
  if (terms.length === 0) {
    return null;
  }

  const columns = TABLE_SEARCH_COLUMNS[table];
  const clauses: string[] = [];

  for (const term of terms) {
    const pattern = `%${escapeLikePattern(term)}%`;

    for (const column of columns) {
      clauses.push(`${column}.ilike.${pattern}`);
    }
  }

  return clauses.join(",");
}

export function serializeAccountData(data: AccountData): { text: string; included: AccountData; limited: boolean } {
  const clientLines: string[] = [];
  const vehicleLines: string[] = [];
  const serviceLines: string[] = [];
  const includedClients: ClientContextRow[] = [];
  const includedVehicles: VehicleContextRow[] = [];
  const includedServices: ServiceContextRow[] = [];
  const includedClientIds = new Set<string>();
  const includedVehicleIds = new Set<string>();
  let length = BASE_CONTEXT_LENGTH;
  let limited = false;

  for (const row of data.clients) {
    const normalized = toClientRow(row);
    const line = JSON.stringify(normalized);

    if (length + line.length + 1 > AI_CONTEXT_MAX_CHARS) {
      limited = true;
      continue;
    }

    includedClients.push(normalized);
    includedClientIds.add(normalized.id);
    clientLines.push(line);
    length += line.length + 1;
  }

  for (const row of data.vehicles) {
    if (!includedClientIds.has(row.client_id)) {
      limited = true;
      continue;
    }

    const normalized = toVehicleRow(row);
    const line = JSON.stringify(normalized);

    if (length + line.length + 1 > AI_CONTEXT_MAX_CHARS) {
      limited = true;
      continue;
    }

    includedVehicles.push(normalized);
    includedVehicleIds.add(normalized.id);
    vehicleLines.push(line);
    length += line.length + 1;
  }

  for (const row of data.services) {
    if (!includedVehicleIds.has(row.vehicle_id)) {
      limited = true;
      continue;
    }

    const normalized = toServiceRow(row);
    const line = JSON.stringify(normalized);

    if (length + line.length + 1 > AI_CONTEXT_MAX_CHARS) {
      limited = true;
      continue;
    }

    includedServices.push(normalized);
    serviceLines.push(line);
    length += line.length + 1;
  }

  const text = [
    buildSection(SECTION_CLIENTS, clientLines),
    buildSection(SECTION_VEHICLES, vehicleLines),
    buildSection(SECTION_SERVICES, serviceLines),
  ].join("\n\n");

  return {
    text,
    included: {
      clients: includedClients,
      vehicles: includedVehicles,
      services: includedServices,
    },
    limited,
  };
}

export function parseModelAnswer(raw: string): { answer: string; citations: AiCitation[] } | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) {
    return null;
  }

  const answerValue = parsed.answer;

  if (typeof answerValue !== "string") {
    return null;
  }

  const answer = answerValue.trim();

  if (answer.length === 0 || answer.length > AI_ANSWER_MAX_LENGTH) {
    return null;
  }

  const citationsValue = readUnknownArray(parsed.citations);

  if (citationsValue === null || citationsValue.length > AI_CITATIONS_MAX) {
    return null;
  }

  const citations: AiCitation[] = [];
  const seen = new Set<string>();

  for (const rawCitation of citationsValue) {
    const citation = parseCitation(rawCitation);

    if (citation === null) {
      return null;
    }

    const key = `${citation.type}:${citation.id}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    citations.push(citation);
  }

  return { answer, citations };
}

export function resolveGroundedAnswer({
  answer,
  citations,
  data,
  limited,
}: {
  answer: string;
  citations: AiCitation[];
  data: AccountData;
  limited: boolean;
}): AiAskResult {
  const clientsById = new Map<string, ClientContextRow>(
    data.clients.map((client): [string, ClientContextRow] => [client.id, client]),
  );
  const vehiclesById = new Map<string, VehicleContextRow>(
    data.vehicles.map((vehicle): [string, VehicleContextRow] => [vehicle.id, vehicle]),
  );
  const servicesById = new Map<string, ServiceContextRow>(
    data.services.map((service): [string, ServiceContextRow] => [service.id, service]),
  );
  const seen = new Set<string>();
  const sources: AiSource[] = [];

  for (const citation of citations) {
    const key = `${citation.type}:${citation.id}`;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const source = resolveSource(citation, clientsById, vehiclesById, servicesById);

    if (source !== null) {
      sources.push(source);
    }
  }

  if (sources.length === 0) {
    return { answer: AI_NO_MATCH_MESSAGE, sources: [], limited };
  }

  return { answer, sources, limited };
}

export function hasAnyAccountData(data: AccountData): boolean {
  return data.clients.length > 0 || data.vehicles.length > 0 || data.services.length > 0;
}
