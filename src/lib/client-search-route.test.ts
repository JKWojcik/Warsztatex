import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createLogger } from "@/lib/observability";
import { CLIENT_SEARCH_LIMIT } from "@/lib/records";
import { createClient } from "@/lib/supabase";
import { GET as searchClients } from "@/pages/api/clients/search";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;
type ConsoleSpy = MockInstance<typeof console.info>;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "owner@example.com";
const REQUEST_ID = "req-client-search";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";

interface SearchOutcome {
  data: { id: string; full_name: string; phone: string }[] | null;
  error: { code: string; message: string; details?: string } | null;
}

interface SearchCapture {
  table: string | null;
  columns: string | null;
  orFilter: string | null;
  orderColumn: string | null;
  limit: number | null;
}

interface SearchBuilderStub {
  select(columns: string): SearchBuilderStub;
  or(filter: string): SearchBuilderStub;
  order(column: string): SearchBuilderStub;
  limit(value: number): Promise<SearchOutcome>;
}

function createSearchCapture(): SearchCapture {
  return { table: null, columns: null, orFilter: null, orderColumn: null, limit: null };
}

function stubSearch(outcome: SearchOutcome, capture: SearchCapture): SupabaseClientStub {
  const builder: SearchBuilderStub = {
    select(columns) {
      capture.columns = columns;
      return builder;
    },
    or(filter) {
      capture.orFilter = filter;
      return builder;
    },
    order(column) {
      capture.orderColumn = column;
      return builder;
    },
    limit(value) {
      capture.limit = value;
      return Promise.resolve(outcome);
    },
  };

  return {
    from(table: string) {
      capture.table = table;
      return builder;
    },
  } as unknown as SupabaseClientStub;
}

function createContext(
  url: string,
  user: { id: string; email: string } | null = { id: USER_ID, email: EMAIL },
): APIContext {
  const request = new Request(url);

  return {
    request,
    url: new URL(url),
    locals: {
      user,
      requestId: REQUEST_ID,
      logger: createLogger({ requestId: REQUEST_ID }),
    },
    cookies: {},
  } as unknown as APIContext;
}

function parseLastEntry(spy: ConsoleSpy): Record<string, unknown> {
  const line: unknown = spy.mock.calls.at(-1)?.[0];

  if (typeof line !== "string") {
    throw new Error("Expected a string log line");
  }

  const parsed: unknown = JSON.parse(line);

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Expected a JSON object log entry");
  }

  return parsed as Record<string, unknown>;
}

describe("GET /api/clients/search", () => {
  let infoSpy: ConsoleSpy;
  let errorSpy: ConsoleSpy;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires an authenticated user", async () => {
    const response = await searchClients(createContext("http://localhost/api/clients/search", null));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Wymagane zalogowanie." });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("returns 503 when Supabase is not configured", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const response = await searchClients(createContext("http://localhost/api/clients/search"));

    expect(response.status).toBe(503);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: "Nie udało się pobrać klientów." });
  });

  it("rejects an invalid search query", async () => {
    vi.mocked(createClient).mockReturnValue(stubSearch({ data: [], error: null }, createSearchCapture()));

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=*"));

    expect(response.status).toBe(400);
    const body: unknown = await response.json();
    const parsed = body as { error?: unknown };
    expect(typeof parsed.error).toBe("string");
    expect(parsed.error).toContain("Nieprawidłowy filtr");
  });

  it("returns matching clients with a bounded query", async () => {
    const capture = createSearchCapture();
    vi.mocked(createClient).mockReturnValue(
      stubSearch({ data: [{ id: "client-1", full_name: FULL_NAME, phone: PHONE }], error: null }, capture),
    );

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=Anna"));
    const payload: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(payload).toEqual({ clients: [{ id: "client-1", full_name: FULL_NAME, phone: PHONE }] });
    expect(capture.table).toBe("clients");
    expect(capture.columns).toBe("id, full_name, phone");
    expect(capture.orFilter).toBe("full_name.ilike.%Anna%,phone.ilike.%Anna%");
    expect(capture.orderColumn).toBe("full_name_sort");
    expect(capture.limit).toBe(CLIENT_SEARCH_LIMIT);
  });

  it("returns the first clients when no query is provided", async () => {
    const capture = createSearchCapture();
    vi.mocked(createClient).mockReturnValue(stubSearch({ data: [], error: null }, capture));

    const response = await searchClients(createContext("http://localhost/api/clients/search"));

    expect(response.status).toBe(200);
    expect(capture.orFilter).toBeNull();
    expect(capture.limit).toBe(CLIENT_SEARCH_LIMIT);
  });

  it("maps a database failure to a 500 without logging PII", async () => {
    vi.mocked(createClient).mockReturnValue(
      stubSearch(
        {
          data: null,
          error: { code: "XX000", message: "database error", details: FULL_NAME },
        },
        createSearchCapture(),
      ),
    );

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=Anna"));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "Nie udało się pobrać klientów." });
    expect(parseLastEntry(errorSpy)).toMatchObject({
      event: "records.clients_search_failed",
      operation: "records.clients.search",
      errorCode: "XX000",
    });
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(FULL_NAME);
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(FULL_NAME);
  });
});
