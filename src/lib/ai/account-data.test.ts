import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadAccountData } from "@/lib/ai/account-data";
import { AI_FETCH_PAGE_SIZE, AI_PREFILTER_RELATION_LIMIT, AI_PREFILTER_ROW_LIMIT } from "@/lib/ai/config";
import { buildTableSearchFilter, serializeAccountData } from "@/lib/ai/grounding";
import type { ClientContextRow, ServiceContextRow, VehicleContextRow } from "@/lib/ai/types";
import type { Database } from "@/lib/database.types";

const CREATED_AT = "2026-12-15T10:00:00Z";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";

interface StubError {
  code?: string | null;
  message?: string;
  details?: string;
}

interface StubOutcome {
  data: unknown;
  error: StubError | null;
}

interface OrderRecord {
  column: string;
  ascending: boolean | undefined;
}

interface QueryRecord {
  table: string;
  columns: string;
  orders: OrderRecord[];
  orFilter: string | null;
  inColumn: string | null;
  inValues: string[];
  eqCriteria: string | null;
  rangeFrom: number | null;
  rangeTo: number | null;
  limit: number | null;
  abortSignal: AbortSignal | null;
}

interface QueryBuilderStub {
  select(columns: string): QueryBuilderStub;
  order(column: string, options?: { ascending?: boolean }): QueryBuilderStub;
  range(from: number, to: number): Promise<StubOutcome>;
  or(filter: string): QueryBuilderStub;
  limit(value: number): Promise<StubOutcome>;
  in(column: string, values: readonly string[]): QueryBuilderStub;
  eq(column: string, value: string): QueryBuilderStub;
  abortSignal(signal: AbortSignal): QueryBuilderStub;
}

type StubHandler = (query: QueryRecord) => StubOutcome | Promise<StubOutcome>;

function createStub(handler: StubHandler): { client: SupabaseClient<Database>; queries: QueryRecord[] } {
  const queries: QueryRecord[] = [];

  const client = {
    from(table: string) {
      const query: QueryRecord = {
        table,
        columns: "",
        orders: [],
        orFilter: null,
        inColumn: null,
        inValues: [],
        eqCriteria: null,
        rangeFrom: null,
        rangeTo: null,
        limit: null,
        abortSignal: null,
      };
      queries.push(query);

      const builder: QueryBuilderStub = {
        select(columns) {
          query.columns = columns;
          return builder;
        },
        order(column, options) {
          query.orders.push({ column, ascending: options?.ascending });
          return builder;
        },
        or(filter) {
          query.orFilter = filter;
          return builder;
        },
        in(column, values) {
          query.inColumn = column;
          query.inValues = [...values];
          return builder;
        },
        eq(column, value) {
          query.eqCriteria = `${column}:${value}`;
          return builder;
        },
        range(from, to) {
          query.rangeFrom = from;
          query.rangeTo = to;
          return Promise.resolve(handler(query));
        },
        limit(value) {
          query.limit = value;
          return Promise.resolve(handler(query));
        },
        abortSignal(signal) {
          query.abortSignal = signal;
          return builder;
        },
      };

      return builder;
    },
  } as unknown as SupabaseClient<Database>;

  return { client, queries };
}

function buildHugeClients(): ClientContextRow[] {
  return Array.from({ length: 5 }, (_, index) => ({
    id: `huge-${index}`,
    full_name: "x".repeat(20_000),
    phone: "1",
    created_at: "2026",
  }));
}

describe("loadAccountData", () => {
  it("paginates full pages with .range and returns complete data without user_id filters", async () => {
    const clients: ClientContextRow[] = Array.from({ length: 501 }, (_, index) => ({
      id: `client-${index}`,
      full_name: "A",
      phone: "1",
      created_at: "2026",
    }));
    const { client, queries } = createStub((query) => {
      if (query.rangeFrom === null || query.rangeTo === null) {
        return { data: null, error: { code: "XX000", message: "range expected" } };
      }

      if (query.table === "clients") {
        return { data: clients.slice(query.rangeFrom, query.rangeTo + 1), error: null };
      }

      return { data: [], error: null };
    });

    const result = await loadAccountData(client, "Kiedy wymieniano olej?");

    if (!result.ok) {
      throw new Error("Expected account data");
    }

    expect(result.limited).toBe(false);
    expect(result.data.clients).toEqual(clients);
    expect(result.data.vehicles).toEqual([]);
    expect(result.data.services).toEqual([]);

    const clientQueries = queries.filter((query) => query.table === "clients");

    expect(clientQueries.map((query) => [query.rangeFrom, query.rangeTo])).toEqual([
      [0, AI_FETCH_PAGE_SIZE - 1],
      [AI_FETCH_PAGE_SIZE, AI_FETCH_PAGE_SIZE * 2 - 1],
    ]);
    expect(clientQueries[0].orders).toEqual([{ column: "id", ascending: undefined }]);
    expect(queries.every((query) => query.orFilter === null && query.inColumn === null)).toBe(true);
    expect(JSON.stringify(queries)).not.toContain("user_id");
  });

  it("returns complete data with deterministic ordering when it fits the context budget", async () => {
    const clientRow: ClientContextRow = {
      id: "client-1",
      full_name: FULL_NAME,
      phone: PHONE,
      created_at: CREATED_AT,
    };
    const vehicleRow: VehicleContextRow = {
      id: "vehicle-1",
      client_id: "client-1",
      make: "Toyota",
      model: "Corolla",
      registration_number: "WX 1234A",
      created_at: CREATED_AT,
    };
    const serviceRow: ServiceContextRow = {
      id: "service-1",
      vehicle_id: "vehicle-1",
      service_date: "2024-05-10",
      description: "Wymiana oleju silnikowego i filtra.",
      created_at: CREATED_AT,
    };
    const { client, queries } = createStub((query) => {
      if (query.table === "clients") {
        return { data: [clientRow], error: null };
      }

      if (query.table === "vehicles") {
        return { data: [vehicleRow], error: null };
      }

      return { data: [serviceRow], error: null };
    });

    const result = await loadAccountData(client, "olej");

    expect(result).toEqual({
      ok: true,
      data: { clients: [clientRow], vehicles: [vehicleRow], services: [serviceRow] },
      limited: false,
    });

    const serviceQuery = queries.find((query) => query.table === "services");

    if (!serviceQuery) {
      throw new Error("Expected a services query");
    }

    expect(serviceQuery.orders).toEqual([
      { column: "service_date", ascending: false },
      { column: "id", ascending: false },
    ]);
    expect(JSON.stringify(queries)).not.toContain("user_id");
  });

  it("uses the SQL prefilter with relation completion when the context budget is exceeded", async () => {
    const matchedClient: ClientContextRow = {
      id: "client-matched",
      full_name: FULL_NAME,
      phone: PHONE,
      created_at: CREATED_AT,
    };
    const parentClient: ClientContextRow = {
      id: "client-parent",
      full_name: "Jan Nowak",
      phone: "+48 600 200 200",
      created_at: CREATED_AT,
    };
    const matchedVehicle: VehicleContextRow = {
      id: "vehicle-matched",
      client_id: "client-parent",
      make: "Toyota",
      model: "Corolla",
      registration_number: "WX 1234A",
      created_at: CREATED_AT,
    };
    const parentVehicle: VehicleContextRow = {
      id: "vehicle-parent",
      client_id: "client-parent",
      make: "Honda",
      model: "Civic",
      registration_number: "WA 5678B",
      created_at: CREATED_AT,
    };
    const childVehicle: VehicleContextRow = {
      id: "vehicle-child",
      client_id: "client-matched",
      make: "Ford",
      model: "Focus",
      registration_number: "WB 9012C",
      created_at: CREATED_AT,
    };
    const matchedService: ServiceContextRow = {
      id: "service-matched",
      vehicle_id: "vehicle-parent",
      service_date: "2024-05-10",
      description: "Wymiana oleju silnikowego.",
      created_at: CREATED_AT,
    };
    const childService: ServiceContextRow = {
      id: "service-child",
      vehicle_id: "vehicle-child",
      service_date: "2024-06-11",
      description: "Wymiana filtrów.",
      created_at: CREATED_AT,
    };
    const hugeClients = buildHugeClients();
    const { client, queries } = createStub((query) => {
      if (query.rangeFrom !== null) {
        if (query.table === "clients") {
          return { data: hugeClients, error: null };
        }

        return { data: [], error: null };
      }

      if (query.orFilter !== null) {
        if (query.table === "clients") {
          return { data: [matchedClient], error: null };
        }

        if (query.table === "vehicles") {
          return { data: [matchedVehicle], error: null };
        }

        return { data: [matchedService], error: null };
      }

      if (query.inColumn === "id" && query.table === "clients") {
        return { data: [parentClient], error: null };
      }

      if (query.inColumn === "id" && query.table === "vehicles") {
        return { data: [parentVehicle], error: null };
      }

      if (query.inColumn === "client_id" && query.table === "vehicles") {
        return { data: [childVehicle, matchedVehicle], error: null };
      }

      if (query.inColumn === "vehicle_id" && query.table === "services") {
        return { data: [childService, matchedService], error: null };
      }

      return { data: [], error: null };
    });

    const result = await loadAccountData(client, "olej silnikowy");

    if (!result.ok) {
      throw new Error("Expected account data");
    }

    expect(result.limited).toBe(true);
    expect(result.data.clients.map((row) => row.id)).toEqual(["client-matched", "client-parent"]);
    expect(result.data.vehicles.map((row) => row.id)).toEqual(["vehicle-matched", "vehicle-parent", "vehicle-child"]);
    expect(result.data.services.map((row) => row.id)).toEqual(["service-matched", "service-child"]);

    const terms = ["olej", "silnikowy"];
    const prefilterQueries = queries.filter((query) => query.orFilter !== null);

    expect(prefilterQueries.map((query) => [query.table, query.orFilter])).toEqual([
      ["clients", buildTableSearchFilter("clients", terms)],
      ["vehicles", buildTableSearchFilter("vehicles", terms)],
      ["services", buildTableSearchFilter("services", terms)],
    ]);
    expect(prefilterQueries.every((query) => query.limit === AI_PREFILTER_ROW_LIMIT)).toBe(true);

    const relationQueries = queries.filter((query) => query.inColumn !== null);

    expect(relationQueries.length).toBeGreaterThan(0);
    expect(
      relationQueries.some(
        (query) => query.table === "clients" && query.inColumn === "id" && query.inValues.includes("client-parent"),
      ),
    ).toBe(true);
    expect(relationQueries.every((query) => query.limit === AI_PREFILTER_RELATION_LIMIT)).toBe(true);
    expect(relationQueries.every((query) => query.inValues.length <= AI_PREFILTER_RELATION_LIMIT)).toBe(true);
    expect(JSON.stringify(queries)).not.toContain("user_id");
  });

  it("caps relation lookups at AI_PREFILTER_RELATION_LIMIT ids", async () => {
    const vehicles: VehicleContextRow[] = Array.from({ length: 60 }, (_, index) => ({
      id: `vehicle-${index}`,
      client_id: `client-${index}`,
      make: "Toyota",
      model: "Corolla",
      registration_number: `WX ${index}`,
      created_at: CREATED_AT,
    }));
    const hugeClients = buildHugeClients();
    const { client, queries } = createStub((query) => {
      if (query.rangeFrom !== null) {
        if (query.table === "clients") {
          return { data: hugeClients, error: null };
        }

        return { data: [], error: null };
      }

      if (query.orFilter !== null && query.table === "vehicles") {
        return { data: vehicles, error: null };
      }

      return { data: [], error: null };
    });

    const result = await loadAccountData(client, "olej");

    expect(result).toEqual({
      ok: true,
      data: { clients: [], vehicles: [], services: [] },
      limited: true,
    });

    const clientRelations = queries.filter((query) => query.table === "clients" && query.inColumn === "id");

    expect(clientRelations).toHaveLength(1);
    expect(clientRelations[0].inValues).toEqual(
      vehicles.slice(0, AI_PREFILTER_RELATION_LIMIT).map((row) => row.client_id),
    );
    expect(clientRelations[0].limit).toBe(AI_PREFILTER_RELATION_LIMIT);

    const serviceRelations = queries.filter((query) => query.table === "services" && query.inColumn === "vehicle_id");

    expect(serviceRelations).toHaveLength(1);
    expect(serviceRelations[0].inValues).toHaveLength(AI_PREFILTER_RELATION_LIMIT);
    expect(serviceRelations[0].limit).toBe(AI_PREFILTER_RELATION_LIMIT);

    const relationQueries = queries.filter((query) => query.inColumn !== null);

    expect(relationQueries.every((query) => query.inValues.length <= AI_PREFILTER_RELATION_LIMIT)).toBe(true);
  });

  it("returns the collected prefix when the budget is exceeded and the question has no search terms", async () => {
    const hugeClients = buildHugeClients();
    const { client, queries } = createStub((query) => {
      if (query.table === "clients") {
        return { data: hugeClients, error: null };
      }

      return { data: [], error: null };
    });

    const result = await loadAccountData(client, "Kiedy moje auto?");

    const expectedPrefix = serializeAccountData({ clients: hugeClients, vehicles: [], services: [] }).included;

    expect(result).toEqual({ ok: true, data: expectedPrefix, limited: true });
    expect(expectedPrefix.clients.length).toBeGreaterThan(0);
    expect(expectedPrefix.clients.length).toBeLessThan(hugeClients.length);
    expect(queries).toHaveLength(1);
    expect(queries[0].orFilter).toBeNull();
    expect(queries[0].inColumn).toBeNull();
  });

  it("returns only the error code when PostgREST fails", async () => {
    const error = {
      code: "42501",
      message: "permission denied for table clients",
      details: `${FULL_NAME} ${PHONE}`,
    };
    const { client, queries } = createStub(() => ({ data: null, error }));

    const result = await loadAccountData(client, "olej");

    expect(result).toEqual({ ok: false, errorCode: "42501" });
    expect(JSON.stringify(result)).not.toContain(error.message);
    expect(JSON.stringify(result)).not.toContain(FULL_NAME);
    expect(JSON.stringify(result)).not.toContain(PHONE);
    expect(result).not.toHaveProperty("message");
    expect(result).not.toHaveProperty("details");
    expect(queries).toHaveLength(1);
  });

  it("returns timeout without querying when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { client, queries } = createStub(() => ({ data: [], error: null }));

    const result = await loadAccountData(client, "olej", controller.signal);

    expect(result).toEqual({ ok: false, errorCode: null, timedOut: true });
    expect(queries).toHaveLength(0);
  });

  it("passes an abort signal to queries and returns timeout when aborted during a query", async () => {
    const controller = new AbortController();
    const { client, queries } = createStub(() => {
      controller.abort();
      return { data: null, error: { code: "57014", message: "canceling statement due to user request" } };
    });

    const result = await loadAccountData(client, "olej", controller.signal);

    expect(result).toEqual({ ok: false, errorCode: null, timedOut: true });
    expect(queries[0]?.abortSignal).toBe(controller.signal);
  });
});
