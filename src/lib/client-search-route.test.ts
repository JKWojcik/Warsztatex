import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "@/lib/observability";
import { CLIENT_SEARCH_LIMIT } from "@/lib/records";
import { createClient } from "@/lib/supabase";
import { GET as searchClients } from "@/pages/api/clients/search";
import { installLogCapture, type LogCapture } from "@/test/log-capture";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "owner@example.com";
const REQUEST_ID = "req-client-search";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const RAW_MESSAGE_MARKER = "RAW-SEARCH-MESSAGE-MARKER";
const RAW_DETAILS_MARKER = "RAW-SEARCH-DETAILS-MARKER";
const RAW_HINT_MARKER = "RAW-SEARCH-HINT-MARKER";
const PII_MARKERS = [USER_ID, EMAIL, FULL_NAME, PHONE, RAW_MESSAGE_MARKER, RAW_DETAILS_MARKER, RAW_HINT_MARKER];
const FORBIDDEN_LOG_KEYS = [
  "errorMessage",
  "errorDetails",
  "errorName",
  "errorStatus",
  "message",
  "details",
  "hint",
  "stack",
  "email",
  "full_name",
  "phone",
  "user_id",
];

interface SearchOutcome {
  data: { id: string; full_name: string; phone: string }[] | null;
  error: { code: string; message: string; details?: string; hint?: string } | null;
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

function expectCleanLogs(logCapture: LogCapture): void {
  logCapture.expectNoForbiddenKeys(FORBIDDEN_LOG_KEYS);
  logCapture.expectNoMarkers(PII_MARKERS);
}

function expectCompleted(logCapture: LogCapture): void {
  const entry = logCapture.single("operation.completed");
  expect(entry.level).toBe("info");
  expect(Object.keys(entry.fields).sort()).toEqual(["durationMs", "operation"]);
  expect(entry.fields.operation).toBe("records.clients.search");
  expect(typeof entry.fields.durationMs).toBe("number");
}

describe("GET /api/clients/search", () => {
  let capture: LogCapture;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
    vi.restoreAllMocks();
  });

  it("requires an authenticated user", async () => {
    const response = await searchClients(createContext("http://localhost/api/clients/search", null));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Wymagane zalogowanie." });
    expect(createClient).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it("returns 503 when Supabase is not configured", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const response = await searchClients(createContext("http://localhost/api/clients/search"));

    expect(response.status).toBe(503);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: "Nie udało się pobrać klientów." });
    capture.expectEmpty();
  });

  it("rejects an invalid search query", async () => {
    vi.mocked(createClient).mockReturnValue(stubSearch({ data: [], error: null }, createSearchCapture()));

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=*"));

    expect(response.status).toBe(400);
    const body: unknown = await response.json();
    const parsed = body as { error?: unknown };
    expect(typeof parsed.error).toBe("string");
    expect(parsed.error).toBe("Nieprawidłowy filtr listy. Popraw frazę i spróbuj ponownie.");
    capture.expectEmpty();
  });

  it("returns matching clients with a bounded query", async () => {
    const searchCapture = createSearchCapture();
    vi.mocked(createClient).mockReturnValue(
      stubSearch({ data: [{ id: "client-1", full_name: FULL_NAME, phone: PHONE }], error: null }, searchCapture),
    );

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=Anna"));
    const payload: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(payload).toEqual({ clients: [{ id: "client-1", full_name: FULL_NAME, phone: PHONE }] });
    expect(searchCapture.table).toBe("clients");
    expect(searchCapture.columns).toBe("id, full_name, phone");
    expect(searchCapture.orFilter).toBe("full_name.ilike.%Anna%,phone.ilike.%Anna%");
    expect(searchCapture.orderColumn).toBe("full_name_sort");
    expect(searchCapture.limit).toBe(CLIENT_SEARCH_LIMIT);
    capture.expectEvents(["operation.completed"]);
    expectCompleted(capture);
    expectCleanLogs(capture);
  });

  it("returns the first clients when no query is provided", async () => {
    const searchCapture = createSearchCapture();
    vi.mocked(createClient).mockReturnValue(stubSearch({ data: [], error: null }, searchCapture));

    const response = await searchClients(createContext("http://localhost/api/clients/search"));

    expect(response.status).toBe(200);
    expect(searchCapture.orFilter).toBeNull();
    expect(searchCapture.limit).toBe(CLIENT_SEARCH_LIMIT);
    capture.expectEvents(["operation.completed"]);
    expectCompleted(capture);
    expectCleanLogs(capture);
  });

  it("maps a database failure to a 500 without logging PII", async () => {
    const error = {
      code: "XX000",
      message: `${RAW_MESSAGE_MARKER} database error ${FULL_NAME} ${EMAIL}`,
      details: `${RAW_DETAILS_MARKER} ${PHONE} ${FULL_NAME}`,
      hint: `${RAW_HINT_MARKER} ${PHONE}`,
    };
    vi.mocked(createClient).mockReturnValue(stubSearch({ data: null, error }, createSearchCapture()));

    const response = await searchClients(createContext("http://localhost/api/clients/search?q=Anna"));

    expect(response.status).toBe(500);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: "Nie udało się pobrać klientów." });
    const serializedBody = JSON.stringify(body);

    for (const marker of PII_MARKERS) {
      expect(serializedBody).not.toContain(marker);
    }

    capture.expectEvents(["records.clients_search_failed", "operation.completed"]);
    const failure = capture.single("records.clients_search_failed");
    expect(failure.level).toBe("error");
    capture.expectExactFields(failure, {
      operation: "records.clients.search",
      errorCode: "XX000",
    });
    expectCompleted(capture);
    expect(capture.entries().filter((entry) => entry.level === "error")).toHaveLength(1);
    expect(capture.entriesFor("operation.failed")).toEqual([]);
    expectCleanLogs(capture);
  });
});
