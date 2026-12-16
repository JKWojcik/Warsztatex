import { describe, expect, it } from "vitest";
import { AI_ANSWER_MAX_LENGTH, AI_CITATIONS_MAX, AI_CONTEXT_MAX_CHARS, AI_SEARCH_TERMS_MAX } from "@/lib/ai/config";
import {
  buildTableSearchFilter,
  extractSearchTerms,
  hasAnyAccountData,
  parseModelAnswer,
  resolveGroundedAnswer,
  serializeAccountData,
} from "@/lib/ai/grounding";
import { AI_NO_MATCH_MESSAGE } from "@/lib/ai/messages";
import type { AccountData, ClientContextRow, ServiceContextRow, VehicleContextRow } from "@/lib/ai/types";

const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const CLIENT_ID = "c1d2e3f4-0000-4000-8000-000000000003";
const OTHER_CLIENT_ID = "d1d2d3d4-0000-4000-8000-000000000004";
const OTHER_VEHICLE_ID = "e1e2e3e4-0000-4000-8000-000000000005";
const OTHER_SERVICE_ID = "f1f2f3f4-0000-4000-8000-000000000006";
const UNKNOWN_ID = "99999999-9999-4999-8999-999999999999";
const CREATED_AT = "2026-12-15T10:00:00Z";

const CLIENT: ClientContextRow = {
  id: CLIENT_ID,
  full_name: "Anna Kowalska",
  phone: "+48 500 100 100",
  created_at: CREATED_AT,
};

const VEHICLE: VehicleContextRow = {
  id: VEHICLE_ID,
  client_id: CLIENT_ID,
  make: "Toyota",
  model: "Corolla",
  registration_number: "WX 1234A",
  created_at: CREATED_AT,
};

const SERVICE: ServiceContextRow = {
  id: SERVICE_ID,
  vehicle_id: VEHICLE_ID,
  service_date: "2024-05-10",
  description: "Wymiana oleju silnikowego i filtra.",
  created_at: CREATED_AT,
};

const ACCOUNT_DATA: AccountData = {
  clients: [CLIENT],
  vehicles: [VEHICLE],
  services: [SERVICE],
};

describe("extractSearchTerms", () => {
  it("normalizes Polish diacritics to ASCII tokens", () => {
    expect(extractSearchTerms("Wymiana oleju w Łodzi — żółta Ćma")).toEqual([
      "wymiana",
      "oleju",
      "lodzi",
      "zolta",
      "cma",
    ]);
  });

  it("drops Polish question words and stopwords", () => {
    expect(
      extractSearchTerms(
        "Kiedy ostatnio jaki jaka jakie czy dla oraz lub tego tej tym który która które jak co kto gdzie ile mnie moje auta auto usługa usługi klient klienta dane",
      ),
    ).toEqual([]);
  });

  it("drops tokens shorter than the minimum length", () => {
    expect(extractSearchTerms("ab abc a1 od xyz")).toEqual(["abc", "xyz"]);
  });

  it("removes punctuation and special characters", () => {
    const terms = extractSearchTerms("olej, (filtr) * 100%");

    expect(terms).toEqual(["olej", "filtr", "100"]);
    expect(terms.every((term) => /^[a-z0-9]+$/.test(term))).toBe(true);
  });

  it("deduplicates terms and lowercases them", () => {
    expect(extractSearchTerms("Olej olej OLEJ filtr Filtr")).toEqual(["olej", "filtr"]);
  });

  it("limits the number of terms", () => {
    const terms = extractSearchTerms("alfa beta gamma delta epsilon zeta eta theta iota kappa");

    expect(terms).toHaveLength(AI_SEARCH_TERMS_MAX);
    expect(terms).toEqual(["alfa", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"]);
  });

  it("returns an empty list for empty or symbol-only questions", () => {
    expect(extractSearchTerms("")).toEqual([]);
    expect(extractSearchTerms("   — * % ( )")).toEqual([]);
  });
});

describe("buildTableSearchFilter", () => {
  it("returns null for an empty term list", () => {
    expect(buildTableSearchFilter("clients", [])).toBeNull();
    expect(buildTableSearchFilter("vehicles", [])).toBeNull();
    expect(buildTableSearchFilter("services", [])).toBeNull();
  });

  it("builds OR filters across the client columns", () => {
    expect(buildTableSearchFilter("clients", ["jan"])).toBe("full_name_sort.ilike.%jan%,phone.ilike.%jan%");
    expect(buildTableSearchFilter("clients", ["jan", "kowalska"])).toBe(
      "full_name_sort.ilike.%jan%,phone.ilike.%jan%,full_name_sort.ilike.%kowalska%,phone.ilike.%kowalska%",
    );
  });

  it("builds OR filters across the vehicle columns", () => {
    expect(buildTableSearchFilter("vehicles", ["toyota"])).toBe(
      "make_sort.ilike.%toyota%,model_sort.ilike.%toyota%,registration_number_sort.ilike.%toyota%",
    );
  });

  it("builds the service description filter", () => {
    expect(buildTableSearchFilter("services", ["olej"])).toBe("description_sort.ilike.%olej%");
  });

  it("escapes LIKE wildcards and the escape character", () => {
    expect(buildTableSearchFilter("services", ["100%"])).toBe("description_sort.ilike.%100\\%%");
    expect(buildTableSearchFilter("services", ["a_b"])).toBe("description_sort.ilike.%a\\_b%");
    expect(buildTableSearchFilter("services", ["c:\\temp"])).toBe("description_sort.ilike.%c:\\\\temp%");
  });
});

describe("serializeAccountData", () => {
  it("serializes rows in labeled JSON sections with full row fields", () => {
    const result = serializeAccountData(ACCOUNT_DATA);

    expect(result.limited).toBe(false);
    expect(result.included).toEqual(ACCOUNT_DATA);
    expect(result.text).toBe(
      [
        "KLIENCI",
        JSON.stringify(CLIENT),
        "",
        "AUTA",
        JSON.stringify(VEHICLE),
        "",
        "USŁUGI",
        JSON.stringify(SERVICE),
      ].join("\n"),
    );
    expect(result.text.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
  });

  it("skips whole rows above the character budget and reports limited", () => {
    const longDescription = "x".repeat(2000);
    const services = Array.from({ length: 30 }, (_, index): ServiceContextRow => {
      return {
        id: `service-${String(index + 1).padStart(2, "0")}`,
        vehicle_id: VEHICLE_ID,
        service_date: "2024-05-10",
        description: `${index + 1}-${longDescription}`,
        created_at: CREATED_AT,
      };
    });

    const result = serializeAccountData({ clients: [CLIENT], vehicles: [VEHICLE], services });

    expect(result.limited).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
    expect(result.included.clients).toEqual([CLIENT]);
    expect(result.included.vehicles).toEqual([VEHICLE]);
    expect(result.included.services.length).toBeGreaterThan(0);
    expect(result.included.services.length).toBeLessThan(services.length);
    expect(result.included.services).toEqual(services.slice(0, result.included.services.length));
    expect(result.included.services.every((service) => result.text.includes(JSON.stringify(service)))).toBe(true);
    expect(result.text).not.toContain(services[services.length - 1].id);
  });

  it("skips a row that does not fit as a whole and keeps later rows that fit", () => {
    const hugeService: ServiceContextRow = {
      ...SERVICE,
      id: "service-huge",
      description: "x".repeat(AI_CONTEXT_MAX_CHARS),
    };
    const smallService: ServiceContextRow = {
      ...SERVICE,
      id: "service-small",
      description: "Wymiana klocków hamulcowych.",
    };

    const result = serializeAccountData({
      clients: [CLIENT],
      vehicles: [VEHICLE],
      services: [hugeService, smallService],
    });

    expect(result.limited).toBe(true);
    expect(result.included.services).toEqual([smallService]);
    expect(result.text).not.toContain("service-huge");
    expect(result.text).toContain("service-small");
    expect(result.text).toContain("Wymiana klocków hamulcowych.");
    expect(result.text.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
  });

  it("removes rows that break the parent completeness invariant", () => {
    const orphanVehicle: VehicleContextRow = { ...VEHICLE, id: OTHER_VEHICLE_ID, client_id: OTHER_CLIENT_ID };
    const orphanService: ServiceContextRow = { ...SERVICE, id: OTHER_SERVICE_ID, vehicle_id: OTHER_VEHICLE_ID };

    const result = serializeAccountData({
      clients: [CLIENT],
      vehicles: [orphanVehicle, VEHICLE],
      services: [orphanService, SERVICE],
    });

    expect(result.limited).toBe(true);
    expect(result.included.clients).toEqual([CLIENT]);
    expect(result.included.vehicles).toEqual([VEHICLE]);
    expect(result.included.services).toEqual([SERVICE]);
    expect(result.text).not.toContain(OTHER_VEHICLE_ID);
    expect(result.text).not.toContain(OTHER_SERVICE_ID);
    expect(result.text).toContain(VEHICLE_ID);
    expect(result.text).toContain(SERVICE_ID);
  });

  it("drops dependent vehicles and services when their parent does not fit", () => {
    const hugeClient: ClientContextRow = {
      ...CLIENT,
      full_name: "a".repeat(59_800),
    };

    const result = serializeAccountData({ clients: [hugeClient], vehicles: [VEHICLE], services: [SERVICE] });

    expect(result.limited).toBe(true);
    expect(result.included.clients).toEqual([hugeClient]);
    expect(result.included.vehicles).toEqual([]);
    expect(result.included.services).toEqual([]);
    expect(result.text.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
    expect(result.text).not.toContain(VEHICLE_ID);
    expect(result.text).not.toContain(SERVICE_ID);
  });
});

describe("parseModelAnswer", () => {
  it("parses a strict JSON answer and normalizes citations", () => {
    const raw = JSON.stringify({
      answer: "  Wymieniono olej.  ",
      citations: [
        { type: "service", id: SERVICE_ID.toUpperCase() },
        { type: "service", id: SERVICE_ID },
        { type: "vehicle", id: VEHICLE_ID },
        { type: "client", id: CLIENT_ID },
      ],
    });

    expect(parseModelAnswer(raw)).toEqual({
      answer: "Wymieniono olej.",
      citations: [
        { type: "service", id: SERVICE_ID },
        { type: "vehicle", id: VEHICLE_ID },
        { type: "client", id: CLIENT_ID },
      ],
    });
  });

  it("accepts an answer at the length limit and an empty citation list", () => {
    const answer = "a".repeat(AI_ANSWER_MAX_LENGTH);

    expect(parseModelAnswer(JSON.stringify({ answer, citations: [] }))).toEqual({ answer, citations: [] });
  });

  it.each([
    "",
    "not json",
    "{answer: 1}",
    '```json\n{"answer":"OK","citations":[]}\n```',
    JSON.stringify({ answer: "OK" }),
    JSON.stringify({ citations: [] }),
    JSON.stringify({ answer: "   ", citations: [] }),
    JSON.stringify({ answer: 42, citations: [] }),
    JSON.stringify({ answer: "a".repeat(AI_ANSWER_MAX_LENGTH + 1), citations: [] }),
    JSON.stringify({ answer: "OK", citations: null }),
    JSON.stringify({ answer: "OK", citations: "none" }),
  ])("returns null for the invalid payload %j", (raw) => {
    expect(parseModelAnswer(raw)).toBeNull();
  });

  it.each(["null", "[]", '"text"', "42"])("returns null for the non-object JSON %s", (raw) => {
    expect(parseModelAnswer(raw)).toBeNull();
  });

  it.each([
    [{ type: "invoice", id: SERVICE_ID }],
    [{ type: "service", id: "not-a-uuid" }],
    [{ type: "service" }],
    [{ id: SERVICE_ID }],
    [{ type: "service", id: SERVICE_ID, extra: true }],
    ["service"],
    [null],
  ])("returns null for the invalid citations %j", (citations) => {
    expect(parseModelAnswer(JSON.stringify({ answer: "OK", citations }))).toBeNull();
  });

  it("rejects more than the citation limit and deduplicates within the limit", () => {
    const citation = { type: "client", id: CLIENT_ID };
    const tooMany = Array.from({ length: AI_CITATIONS_MAX + 1 }, () => citation);
    const atLimit = Array.from({ length: AI_CITATIONS_MAX }, () => citation);

    expect(parseModelAnswer(JSON.stringify({ answer: "OK", citations: tooMany }))).toBeNull();
    expect(parseModelAnswer(JSON.stringify({ answer: "OK", citations: atLimit }))).toEqual({
      answer: "OK",
      citations: [{ type: "client", id: CLIENT_ID }],
    });
  });
});

describe("resolveGroundedAnswer", () => {
  it("builds source cards for services, vehicles and clients", () => {
    const result = resolveGroundedAnswer({
      answer: "Odpowiedź",
      citations: [
        { type: "service", id: SERVICE_ID },
        { type: "vehicle", id: VEHICLE_ID },
        { type: "client", id: CLIENT_ID },
      ],
      data: ACCOUNT_DATA,
      limited: false,
    });

    expect(result).toEqual({
      answer: "Odpowiedź",
      limited: false,
      sources: [
        {
          type: "service",
          id: SERVICE_ID,
          serviceDate: "2024-05-10",
          description: "Wymiana oleju silnikowego i filtra.",
          vehicleId: VEHICLE_ID,
          vehicleLabel: "Toyota Corolla — WX 1234A",
          href: `/vehicles/${VEHICLE_ID}`,
        },
        {
          type: "vehicle",
          id: VEHICLE_ID,
          make: "Toyota",
          model: "Corolla",
          registrationNumber: "WX 1234A",
          ownerName: "Anna Kowalska",
          href: `/vehicles/${VEHICLE_ID}`,
        },
        {
          type: "client",
          id: CLIENT_ID,
          fullName: "Anna Kowalska",
          phone: "+48 500 100 100",
          href: `/clients/${CLIENT_ID}`,
        },
      ],
    });
  });

  it("deduplicates citations while preserving order", () => {
    const result = resolveGroundedAnswer({
      answer: "Odpowiedź",
      citations: [
        { type: "client", id: CLIENT_ID },
        { type: "service", id: SERVICE_ID },
        { type: "client", id: CLIENT_ID },
        { type: "service", id: SERVICE_ID },
      ],
      data: ACCOUNT_DATA,
      limited: false,
    });

    expect(result.sources.map((source) => `${source.type}:${source.id}`)).toEqual([
      `client:${CLIENT_ID}`,
      `service:${SERVICE_ID}`,
    ]);
  });

  it("drops citations with unknown ids or the wrong entity type", () => {
    const result = resolveGroundedAnswer({
      answer: "Model coś wymyślił",
      citations: [
        { type: "client", id: UNKNOWN_ID },
        { type: "vehicle", id: SERVICE_ID },
        { type: "service", id: CLIENT_ID },
      ],
      data: ACCOUNT_DATA,
      limited: false,
    });

    expect(result).toEqual({ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: false });
  });

  it("keeps valid sources and drops invalid ones", () => {
    const result = resolveGroundedAnswer({
      answer: "Odpowiedź",
      citations: [
        { type: "client", id: UNKNOWN_ID },
        { type: "service", id: SERVICE_ID },
      ],
      data: ACCOUNT_DATA,
      limited: true,
    });

    expect(result.answer).toBe("Odpowiedź");
    expect(result.limited).toBe(true);
    expect(result.sources).toEqual([
      {
        type: "service",
        id: SERVICE_ID,
        serviceDate: "2024-05-10",
        description: "Wymiana oleju silnikowego i filtra.",
        vehicleId: VEHICLE_ID,
        vehicleLabel: "Toyota Corolla — WX 1234A",
        href: `/vehicles/${VEHICLE_ID}`,
      },
    ]);
  });

  it("returns the no-match message when there are no citations", () => {
    expect(
      resolveGroundedAnswer({ answer: "Model coś wymyślił", citations: [], data: ACCOUNT_DATA, limited: true }),
    ).toEqual({ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true });
  });

  it("drops vehicle sources whose client is missing from the data", () => {
    const data: AccountData = { clients: [], vehicles: [VEHICLE], services: [] };

    const result = resolveGroundedAnswer({
      answer: "Odpowiedź",
      citations: [{ type: "vehicle", id: VEHICLE_ID }],
      data,
      limited: false,
    });

    expect(result).toEqual({ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: false });
  });

  it("drops service sources whose vehicle is missing from the data", () => {
    const data: AccountData = { clients: [CLIENT], vehicles: [], services: [SERVICE] };

    const result = resolveGroundedAnswer({
      answer: "Odpowiedź",
      citations: [{ type: "service", id: SERVICE_ID }],
      data,
      limited: false,
    });

    expect(result).toEqual({ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: false });
  });
});

describe("hasAnyAccountData", () => {
  it("returns false for empty account data", () => {
    expect(hasAnyAccountData({ clients: [], vehicles: [], services: [] })).toBe(false);
  });

  it("returns true when any collection has rows", () => {
    expect(hasAnyAccountData({ clients: [CLIENT], vehicles: [], services: [] })).toBe(true);
    expect(hasAnyAccountData({ clients: [], vehicles: [VEHICLE], services: [] })).toBe(true);
    expect(hasAnyAccountData({ clients: [], vehicles: [], services: [SERVICE] })).toBe(true);
  });
});
