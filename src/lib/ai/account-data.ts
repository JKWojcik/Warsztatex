import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AI_FETCH_PAGE_SIZE,
  AI_MAX_SCAN_ROWS,
  AI_PREFILTER_RELATION_LIMIT,
  AI_PREFILTER_ROW_LIMIT,
} from "@/lib/ai/config";
import { buildTableSearchFilter, extractSearchTerms, serializeAccountData } from "@/lib/ai/grounding";
import type { AccountData, ClientContextRow, ServiceContextRow, VehicleContextRow } from "@/lib/ai/types";
import type { Database } from "@/lib/database.types";
import { readRecordErrorCode } from "@/lib/records";

export type LoadAccountDataResult =
  { ok: true; data: AccountData; limited: boolean } | { ok: false; errorCode: string | null };

interface QueryError {
  ok: false;
  errorCode: string | null;
}
type RowsResult<TRow> = { ok: true; rows: TRow[] } | QueryError;

interface ScanState {
  data: AccountData;
  scannedRows: number;
}

function queryError(error: unknown): QueryError {
  return { ok: false, errorCode: readRecordErrorCode(error) };
}

function mergeById<TRow extends { id: string }>(existing: TRow[], incoming: TRow[]): TRow[] {
  const seen = new Set(existing.map((row) => row.id));
  const merged = [...existing];

  for (const row of incoming) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }

  return merged;
}

function mergeClientRows(data: AccountData, rows: ClientContextRow[]): void {
  data.clients = mergeById(data.clients, rows);
}

function mergeVehicleRows(data: AccountData, rows: VehicleContextRow[]): void {
  data.vehicles = mergeById(data.vehicles, rows);
}

function mergeServiceRows(data: AccountData, rows: ServiceContextRow[]): void {
  data.services = mergeById(data.services, rows);
}

function missingIds(ids: string[], existing: Set<string>): string[] {
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const id of ids) {
    if (!existing.has(id) && !seen.has(id)) {
      seen.add(id);
      missing.push(id);
    }
  }

  return missing;
}

async function fetchClientPage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
): Promise<RowsResult<ClientContextRow>> {
  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .order("id")
    .range(from, to);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclePage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
): Promise<RowsResult<VehicleContextRow>> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .order("id")
    .range(from, to);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchServicePage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
): Promise<RowsResult<ServiceContextRow>> {
  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .order("service_date", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function searchClients(
  supabase: SupabaseClient<Database>,
  filter: string,
): Promise<RowsResult<ClientContextRow>> {
  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .or(filter)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function searchVehicles(
  supabase: SupabaseClient<Database>,
  filter: string,
): Promise<RowsResult<VehicleContextRow>> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .or(filter)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function searchServices(
  supabase: SupabaseClient<Database>,
  filter: string,
): Promise<RowsResult<ServiceContextRow>> {
  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .or(filter)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchClientsByIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
): Promise<RowsResult<ClientContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .in("id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclesByIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
): Promise<RowsResult<VehicleContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .in("id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclesByClientIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
): Promise<RowsResult<VehicleContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .in("client_id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function fetchServicesByVehicleIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
): Promise<RowsResult<ServiceContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .in("vehicle_id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error);
  }

  return { ok: true, rows: data };
}

async function scanTable<TRow extends { id: string }>(
  state: ScanState,
  fetchPage: (from: number, to: number) => Promise<RowsResult<TRow>>,
  mergeRows: (data: AccountData, rows: TRow[]) => void,
): Promise<{ ok: true; exceeded: boolean } | QueryError> {
  let offset = 0;

  for (;;) {
    const remaining = AI_MAX_SCAN_ROWS - state.scannedRows;

    if (remaining <= 0) {
      return { ok: true, exceeded: true };
    }

    const pageSize = Math.min(AI_FETCH_PAGE_SIZE, remaining);
    const page = await fetchPage(offset, offset + pageSize - 1);

    if (!page.ok) {
      return page;
    }

    mergeRows(state.data, page.rows);
    state.scannedRows += page.rows.length;

    if (serializeAccountData(state.data).limited) {
      return { ok: true, exceeded: true };
    }

    if (page.rows.length < pageSize) {
      return { ok: true, exceeded: false };
    }

    offset += page.rows.length;

    if (state.scannedRows >= AI_MAX_SCAN_ROWS) {
      return { ok: true, exceeded: true };
    }
  }
}

async function loadFilteredData(
  supabase: SupabaseClient<Database>,
  question: string,
  prefix: AccountData,
): Promise<LoadAccountDataResult> {
  const terms = extractSearchTerms(question);

  if (terms.length === 0) {
    return { ok: true, data: serializeAccountData(prefix).included, limited: true };
  }

  const clientFilter = buildTableSearchFilter("clients", terms);
  const vehicleFilter = buildTableSearchFilter("vehicles", terms);
  const serviceFilter = buildTableSearchFilter("services", terms);

  if (clientFilter === null || vehicleFilter === null || serviceFilter === null) {
    return { ok: true, data: serializeAccountData(prefix).included, limited: true };
  }

  const matchedClients = await searchClients(supabase, clientFilter);

  if (!matchedClients.ok) {
    return matchedClients;
  }

  const matchedVehicles = await searchVehicles(supabase, vehicleFilter);

  if (!matchedVehicles.ok) {
    return matchedVehicles;
  }

  const matchedServices = await searchServices(supabase, serviceFilter);

  if (!matchedServices.ok) {
    return matchedServices;
  }

  let clients = mergeById<ClientContextRow>([], matchedClients.rows);
  let vehicles = mergeById<VehicleContextRow>([], matchedVehicles.rows);
  let services = mergeById<ServiceContextRow>([], matchedServices.rows);

  const missingVehicles = missingIds(
    services.map((row) => row.vehicle_id),
    new Set(vehicles.map((row) => row.id)),
  );

  if (missingVehicles.length > 0) {
    const fetchedVehicles = await fetchVehiclesByIds(supabase, missingVehicles);

    if (!fetchedVehicles.ok) {
      return fetchedVehicles;
    }

    vehicles = mergeById(vehicles, fetchedVehicles.rows);
  }

  const missingClients = missingIds(
    vehicles.map((row) => row.client_id),
    new Set(clients.map((row) => row.id)),
  );

  if (missingClients.length > 0) {
    const fetchedClients = await fetchClientsByIds(supabase, missingClients);

    if (!fetchedClients.ok) {
      return fetchedClients;
    }

    clients = mergeById(clients, fetchedClients.rows);
  }

  const childVehicles = await fetchVehiclesByClientIds(
    supabase,
    clients.map((row) => row.id),
  );

  if (!childVehicles.ok) {
    return childVehicles;
  }

  vehicles = mergeById(vehicles, childVehicles.rows);

  const childServices = await fetchServicesByVehicleIds(
    supabase,
    vehicles.map((row) => row.id),
  );

  if (!childServices.ok) {
    return childServices;
  }

  services = mergeById(services, childServices.rows);

  const serialized = serializeAccountData({ clients, vehicles, services });

  return { ok: true, data: serialized.included, limited: true };
}

export async function loadAccountData(
  supabase: SupabaseClient<Database>,
  question: string,
): Promise<LoadAccountDataResult> {
  const state: ScanState = {
    data: { clients: [], vehicles: [], services: [] },
    scannedRows: 0,
  };

  const clientsScan = await scanTable<ClientContextRow>(
    state,
    (from, to) => fetchClientPage(supabase, from, to),
    mergeClientRows,
  );

  if (!clientsScan.ok) {
    return clientsScan;
  }

  if (clientsScan.exceeded) {
    return loadFilteredData(supabase, question, state.data);
  }

  const vehiclesScan = await scanTable<VehicleContextRow>(
    state,
    (from, to) => fetchVehiclePage(supabase, from, to),
    mergeVehicleRows,
  );

  if (!vehiclesScan.ok) {
    return vehiclesScan;
  }

  if (vehiclesScan.exceeded) {
    return loadFilteredData(supabase, question, state.data);
  }

  const servicesScan = await scanTable<ServiceContextRow>(
    state,
    (from, to) => fetchServicePage(supabase, from, to),
    mergeServiceRows,
  );

  if (!servicesScan.ok) {
    return servicesScan;
  }

  if (servicesScan.exceeded) {
    return loadFilteredData(supabase, question, state.data);
  }

  return { ok: true, data: state.data, limited: false };
}
