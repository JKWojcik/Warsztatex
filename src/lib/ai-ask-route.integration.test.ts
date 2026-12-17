import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_CONTEXT_MAX_CHARS, AI_LLM_TIMEOUT_MS, AI_OPERATION_BUDGET_MS } from "@/lib/ai/config";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_DATA_FAILED_MESSAGE,
  AI_NO_DATA_MESSAGE,
  AI_NO_MATCH_MESSAGE,
  AI_RATE_LIMITED_MESSAGE,
  AI_TIMEOUT_MESSAGE,
} from "@/lib/ai/messages";
import type { AccountData, AiSource, ClientContextRow, ServiceContextRow, VehicleContextRow } from "@/lib/ai/types";
import { createLogger } from "@/lib/observability";
import { createClient } from "@/lib/supabase";
import { POST as askQuestion } from "@/pages/api/ai/ask";
import { installLogCapture, type LogCapture } from "@/test/log-capture";
import { createSupabaseQueryStub } from "@/test/supabase-query-stub";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/ai/env", () => ({
  aiEnv: {
    geminiApiKey: "test-gemini-key",
    groqApiKey: "test-groq-key",
    geminiModel: "test-gemini-model",
    groqSttModel: "test-groq-model",
  },
}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "owner@example.com";
const REQUEST_ID = "req-ai-ask-integration";
const GEMINI_API_KEY = "test-gemini-key";
const GEMINI_MODEL = "test-gemini-model";
const CLIENT_ID = "c1d2e3f4-0000-4000-8000-000000000003";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const UNKNOWN_ID = "99999999-9999-4999-8999-999999999999";
const OMITTED_SERVICE_ID = "f1f2f3f4-0000-4000-8000-000000000006";
const CREATED_AT = "2026-12-15T10:00:00Z";
const QUESTION = "Kiedy wymieniano olej w Toyocie Corolla?";
const ANSWER = "Ostatnia wymiana oleju odbyła się 10.05.2024.";
const FABRICATED_ANSWER = "Wczoraj wymieniono cały silnik na nowy.";
const SERVICE_DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const OMITTED_DESCRIPTION_MARKER = "TAJNY-OPIS-USLUGI";
const RAW_PROVIDER_MARKER = "RAW-PROVIDER-SECRET Anna Kowalska +48 500 100 100 WX 1234A";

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
  description: SERVICE_DESCRIPTION,
  created_at: CREATED_AT,
};

const ACCOUNT: AccountData = { clients: [CLIENT], vehicles: [VEHICLE], services: [SERVICE] };

const SERVICE_SOURCE: AiSource = {
  type: "service",
  id: SERVICE_ID,
  serviceDate: "2024-05-10",
  description: SERVICE_DESCRIPTION,
  vehicleId: VEHICLE_ID,
  vehicleLabel: "Toyota Corolla — WX 1234A",
  href: `/vehicles/${VEHICLE_ID}`,
};

interface TestUser {
  id: string;
  email: string;
}

interface FetchCall {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: string;
  signal: AbortSignal | null;
}

function authenticatedUser(): TestUser {
  return { id: USER_ID, email: EMAIL };
}

function askRequest(question: string): Request {
  return new Request("http://localhost/api/ai/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
}

function createContext(request: Request): APIContext {
  return {
    request,
    url: new URL(request.url),
    locals: {
      user: authenticatedUser(),
      requestId: REQUEST_ID,
      logger: createLogger({ requestId: REQUEST_ID }),
    },
    cookies: {},
  } as unknown as APIContext;
}

function stubAccount(data: AccountData): ReturnType<typeof createSupabaseQueryStub> {
  return createSupabaseQueryStub((query) => {
    if (query.table === "clients") {
      return { data: data.clients, error: null };
    }

    if (query.table === "vehicles") {
      return { data: data.vehicles, error: null };
    }

    return { data: data.services, error: null };
  });
}

function modelAnswer(answer: string, citations: unknown[]): string {
  return JSON.stringify({ answer, citations });
}

function geminiResponse(modelText: string): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: modelText }] } }],
    }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    },
  );
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createAbortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function installFetch(responder: (init: RequestInit | undefined) => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  const fetchStub: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const call: FetchCall = {
      url,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : "",
      signal: init?.signal ?? null,
    };
    calls.push(call);
    return Promise.resolve(responder(init));
  };

  vi.stubGlobal("fetch", fetchStub);
  return calls;
}

function installGeminiFetch(modelText: string): FetchCall[] {
  return installFetch(() => geminiResponse(modelText));
}

function installHangingFetch(): { calls: FetchCall[]; started: Promise<void> } {
  let markStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = () => {
      resolve();
    };
  });
  const calls = installFetch((init) => {
    markStarted?.();

    return new Promise<Response>((_, reject) => {
      const signal = init?.signal;

      if (signal?.aborted) {
        reject(createAbortError());
        return;
      }

      signal?.addEventListener(
        "abort",
        () => {
          reject(createAbortError());
        },
        { once: true },
      );
    });
  });

  return { calls, started };
}

describe("POST /api/ai/ask grounding integration", () => {
  let capture: LogCapture;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns a DB source card and limited false for a valid service citation through the real grounding chain", async () => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(modelAnswer(ANSWER, [{ type: "service", id: SERVICE_ID }]));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      answer: ANSWER,
      sources: [SERVICE_SOURCE],
      limited: false,
    });
    expect(fetchCalls).toHaveLength(1);
    const request = fetchCalls[0];
    expect(request.url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`);
    expect(request.method).toBe("POST");
    expect(request.headers.get("x-goog-api-key")).toBe(GEMINI_API_KEY);
    expect(request.body).toContain(QUESTION);
    expect(request.body).toContain(SERVICE_DESCRIPTION);
    capture.expectEvents(["operation.completed"]);
  });

  it("returns the Polish no-match message when the model cites a well-formed unknown id", async () => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(
      modelAnswer("Model wymyślił nieistniejącą usługę.", [{ type: "service", id: UNKNOWN_ID }]),
    );

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      answer: AI_NO_MATCH_MESSAGE,
      sources: [],
      limited: false,
    });
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["operation.completed"]);
  });

  it("omits a record over the context limit from the Gemini request and turns its citation into limited no-match", async () => {
    const omittedService: ServiceContextRow = {
      id: OMITTED_SERVICE_ID,
      vehicle_id: VEHICLE_ID,
      service_date: "2024-06-11",
      description: `${OMITTED_DESCRIPTION_MARKER} ${"x".repeat(AI_CONTEXT_MAX_CHARS)}`,
      created_at: CREATED_AT,
    };
    const stub = stubAccount({ clients: [CLIENT], vehicles: [VEHICLE], services: [omittedService] });
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(
      modelAnswer("Model zacytował pominiętą usługę.", [{ type: "service", id: OMITTED_SERVICE_ID }]),
    );

    const response = await askQuestion(createContext(askRequest("Kiedy?")));

    expect(stub.queries.some((query) => query.table === "services")).toBe(true);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      answer: AI_NO_MATCH_MESSAGE,
      sources: [],
      limited: true,
    });
    expect(fetchCalls).toHaveLength(1);
    const request = fetchCalls[0];
    expect(request.body).not.toContain(OMITTED_SERVICE_ID);
    expect(request.body).not.toContain(OMITTED_DESCRIPTION_MARKER);
    expect(request.body).toContain(CLIENT_ID);
    expect(request.body).toContain(VEHICLE_ID);
    expect(request.body).toContain("limited: true");
    capture.expectEvents(["operation.completed"]);
  });

  it("returns the no-data message without calling Gemini when the account is empty", async () => {
    const stub = stubAccount({ clients: [], vehicles: [], services: [] });
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(modelAnswer(ANSWER, []));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      answer: AI_NO_DATA_MESSAGE,
      sources: [],
      limited: false,
    });
    expect(fetchCalls).toHaveLength(0);
    expect(stub.queries.map((query) => query.table)).toEqual(["clients", "vehicles", "services"]);
    capture.expectEvents(["operation.completed"]);
  });

  it.each([
    {
      label: "malformed citation shape",
      modelText: modelAnswer("Odpowiedź ze złym cytowaniem.", [{ type: "service", id: "not-a-uuid" }]),
      marker: "złym cytowaniem",
    },
    {
      label: "malformed model JSON",
      modelText: "{not-json",
      marker: "{not-json",
    },
  ])("returns 502 invalid_response for $label instead of no-match", async ({ modelText, marker }) => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(modelText);

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(502);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    const failure = capture.single("ai.search_failed");
    expect(failure.level).toBe("error");
    capture.expectExactFields(failure, {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "invalid_response",
    });
    capture.expectNoMarkers([marker]);
  });

  it("maps Gemini 429 to 429 rate_limited with an exact warn and without leaking the raw provider body", async () => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installFetch(() => jsonResponse({ error: { message: RAW_PROVIDER_MARKER } }, 429));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(429);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_RATE_LIMITED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.search_rate_limited", "operation.completed"]);
    const warned = capture.single("ai.search_rate_limited");
    expect(warned.level).toBe("warn");
    capture.expectExactFields(warned, {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "rate_limited",
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it.each([500, 503])("maps Gemini HTTP %i to 502 unavailable with an exact error log", async (status) => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installFetch(() => jsonResponse({ error: { message: RAW_PROVIDER_MARKER } }, status));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(502);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    const failed = capture.single("ai.search_failed");
    expect(failed.level).toBe("error");
    capture.expectExactFields(failed, {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "unavailable",
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it.each([
    {
      label: "a non-JSON body",
      buildResponse: () => new Response(RAW_PROVIDER_MARKER, { status: 200 }),
    },
    {
      label: "a malformed JSON body",
      buildResponse: () =>
        new Response(`{"error":"${RAW_PROVIDER_MARKER}"`, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    },
  ])("maps a 200 Gemini response with $label to 502 unavailable", async ({ buildResponse }) => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installFetch(() => buildResponse());

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(502);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    const failed = capture.single("ai.search_failed");
    expect(failed.level).toBe("error");
    capture.expectExactFields(failed, {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "unavailable",
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it("maps a hanging Gemini fetch to 504 timeout after AI_LLM_TIMEOUT_MS with a single fetch", async () => {
    vi.useFakeTimers();

    try {
      const stub = stubAccount(ACCOUNT);
      vi.mocked(createClient).mockReturnValue(stub.client);
      const { calls, started } = installHangingFetch();

      const pending = askQuestion(createContext(askRequest(QUESTION)));
      await started;
      await vi.advanceTimersByTimeAsync(AI_LLM_TIMEOUT_MS);
      const response = await pending;

      expect(response.status).toBe(504);
      expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({ error: AI_TIMEOUT_MESSAGE });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.signal?.aborted).toBe(true);
      capture.expectEvents(["ai.search_timeout", "operation.completed"]);
      const warned = capture.single("ai.search_timeout");
      expect(warned.level).toBe("warn");
      capture.expectExactFields(warned, {
        operation: "ai.search",
        provider: "gemini",
        errorCode: "timeout",
      });
      expect(capture.single("operation.completed").level).toBe("info");
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs operation.slow at 28_001 ms without operation.completed", async () => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const slowDurationMs = AI_OPERATION_BUDGET_MS + 1;
    let now = 0;
    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);

    try {
      const fetchCalls = installFetch(() => {
        now = slowDurationMs;
        return geminiResponse(modelAnswer(ANSWER, [{ type: "service", id: SERVICE_ID }]));
      });

      const response = await askQuestion(createContext(askRequest(QUESTION)));

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        answer: ANSWER,
        sources: [SERVICE_SOURCE],
        limited: false,
      });
      expect(fetchCalls).toHaveLength(1);
      capture.expectEvents(["operation.slow"]);
      const slow = capture.single("operation.slow");
      expect(slow.level).toBe("warn");
      capture.expectExactFields(slow, {
        operation: "ai.search",
        durationMs: slowDurationMs,
        budgetMs: AI_OPERATION_BUDGET_MS,
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("returns a fabricated narrative unchanged with the DB source (current contract limitation: narrative is not verified)", async () => {
    const stub = stubAccount(ACCOUNT);
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(modelAnswer(FABRICATED_ANSWER, [{ type: "service", id: SERVICE_ID }]));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      answer: FABRICATED_ANSWER,
      sources: [SERVICE_SOURCE],
      limited: false,
    });
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["operation.completed"]);
  });

  it("maps a PostgREST loader error with PII markers to 500 with only the error code logged", async () => {
    const errorCode = "XX000";
    const rawMessageMarker = "RAW-POSTGREST-MESSAGE-MARKER";
    const rawDetailsMarker = "RAW-POSTGREST-DETAILS-MARKER";
    const rawHintMarker = "RAW-POSTGREST-HINT-MARKER";
    const markers = [
      rawMessageMarker,
      rawDetailsMarker,
      rawHintMarker,
      CLIENT.full_name,
      CLIENT.phone,
      VEHICLE.registration_number,
      EMAIL,
      SERVICE_DESCRIPTION,
    ];
    const stub = createSupabaseQueryStub(() => ({
      data: null,
      error: {
        code: errorCode,
        message: `${rawMessageMarker} ${CLIENT.full_name} ${CLIENT.phone}`,
        details: `${rawDetailsMarker} ${VEHICLE.registration_number} ${EMAIL}`,
        hint: `${rawHintMarker} ${SERVICE_DESCRIPTION}`,
      },
    }));
    vi.mocked(createClient).mockReturnValue(stub.client);
    const fetchCalls = installGeminiFetch(modelAnswer(ANSWER, [{ type: "service", id: SERVICE_ID }]));

    const response = await askQuestion(createContext(askRequest(QUESTION)));

    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_DATA_FAILED_MESSAGE });
    const serializedBody = JSON.stringify(body);

    for (const marker of markers) {
      expect(serializedBody).not.toContain(marker);
    }

    expect(fetchCalls).toHaveLength(0);
    expect(stub.queries.map((query) => query.table)).toEqual(["clients"]);
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    const failed = capture.single("ai.search_failed");
    expect(failed.level).toBe("error");
    capture.expectExactFields(failed, { operation: "ai.search", provider: "supabase", errorCode });
    expect(capture.entries().filter((entry) => entry.level === "error")).toHaveLength(1);
    expect(capture.entriesFor("operation.failed")).toEqual([]);
    expect(capture.single("operation.completed").level).toBe("info");
    capture.expectNoForbiddenKeys([
      "errorMessage",
      "errorDetails",
      "errorName",
      "errorStatus",
      "message",
      "details",
      "hint",
      "stack",
    ]);
    capture.expectNoMarkers(markers);
  });
});
