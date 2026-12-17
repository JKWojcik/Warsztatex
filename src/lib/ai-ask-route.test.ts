import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_ASK_MAX_BODY_BYTES, AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_DATA_FAILED_MESSAGE,
  AI_NOT_LOGGED_MESSAGE,
  AI_QUESTION_INVALID_MESSAGE,
  AI_RATE_LIMITED_MESSAGE,
  AI_REQUEST_INVALID_MESSAGE,
  AI_TIMEOUT_MESSAGE,
} from "@/lib/ai/messages";
import { runGroundedSearch } from "@/lib/ai/search";
import type { AiSource } from "@/lib/ai/types";
import { createLogger } from "@/lib/observability";
import { createClient } from "@/lib/supabase";
import { POST as askQuestion } from "@/pages/api/ai/ask";
import { installLogCapture, type LogCapture } from "@/test/log-capture";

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

vi.mock("@/lib/ai/search", () => ({
  runGroundedSearch: vi.fn(),
}));

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "owner@example.com";
const REQUEST_ID = "req-ai-ask";
const GEMINI_API_KEY = "test-gemini-key";
const GEMINI_MODEL = "test-gemini-model";
const QUESTION = "Kiedy wymieniano olej w Toyocie Corolla?";
const ANSWER = "Ostatnia wymiana oleju odbyła się 10.05.2024.";
const TRANSCRIPT = "tajna transkrypcja nagrania";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const REGISTRATION = "WX 1234A";
const SERVICE_DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const PROVIDER_SECRET = "raw provider error with prompt and key";
const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const FORBIDDEN_LOG_KEYS = [
  "errorMessage",
  "errorDetails",
  "errorName",
  "errorStatus",
  "message",
  "details",
  "hint",
  "stack",
];
const AI_MARKERS = [
  QUESTION,
  ANSWER,
  TRANSCRIPT,
  FULL_NAME,
  PHONE,
  REGISTRATION,
  SERVICE_DESCRIPTION,
  PROVIDER_SECRET,
  GEMINI_API_KEY,
];

const SERVICE_SOURCE: AiSource = {
  type: "service",
  id: SERVICE_ID,
  serviceDate: "2024-05-10",
  description: SERVICE_DESCRIPTION,
  vehicleId: VEHICLE_ID,
  vehicleLabel: "Toyota Corolla — WX 1234A",
  href: `/vehicles/${VEHICLE_ID}`,
};

const SUPABASE_STUB = {} as unknown as SupabaseClientStub;

interface TestUser {
  id: string;
  email: string;
}

function authenticatedUser(): TestUser {
  return { id: USER_ID, email: EMAIL };
}

function askRequest(body: unknown): Request {
  return new Request("http://localhost/api/ai/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function createContext({
  request,
  user = authenticatedUser(),
}: {
  request: Request;
  user?: TestUser | null;
}): APIContext {
  return {
    request,
    url: new URL(request.url),
    locals: {
      user,
      requestId: REQUEST_ID,
      logger: createLogger({ requestId: REQUEST_ID }),
    },
    cookies: {},
  } as unknown as APIContext;
}

function expectJsonHeaders(response: Response): void {
  expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
}

function expectCleanLogs(capture: LogCapture): void {
  capture.expectNoForbiddenKeys(FORBIDDEN_LOG_KEYS);
  capture.expectNoMarkers(AI_MARKERS);
}

function expectCompleted(capture: LogCapture): void {
  const entry = capture.single("operation.completed");
  expect(entry.level).toBe("info");
  expect(Object.keys(entry.fields).sort()).toEqual(["durationMs", "operation"]);
  expect(entry.fields.operation).toBe("ai.search");
  expect(typeof entry.fields.durationMs).toBe("number");
}

function expectSearchEvent(
  capture: LogCapture,
  event: string,
  level: "warn" | "error",
  fields: Record<string, unknown>,
): void {
  const entry = capture.single(event);
  expect(entry.level).toBe(level);
  capture.expectExactFields(entry, fields);
}

function expectNoErrorLogs(capture: LogCapture): void {
  expect(capture.entries().filter((entry) => entry.method === "error")).toEqual([]);
}

describe("POST /api/ai/ask", () => {
  let capture: LogCapture;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.mocked(runGroundedSearch).mockReset();
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
    vi.restoreAllMocks();
  });

  it("requires an authenticated user", async () => {
    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }), user: null }));

    expect(response.status).toBe(401);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_NOT_LOGGED_MESSAGE });
    expect(createClient).not.toHaveBeenCalled();
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it("rejects a malformed JSON body", async () => {
    const request = new Request("http://localhost/api/ai/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not-json",
    });
    const response = await askQuestion(createContext({ request }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_REQUEST_INVALID_MESSAGE });
    expect(createClient).not.toHaveBeenCalled();
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it("rejects a non-JSON body", async () => {
    const body = new FormData();
    body.set("question", QUESTION);
    const request = new Request("http://localhost/api/ai/ask", { method: "POST", body });
    const response = await askQuestion(createContext({ request }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: AI_REQUEST_INVALID_MESSAGE });
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it.each([
    { label: "empty", body: { question: "" } },
    { label: "whitespace-only", body: { question: "   " } },
    { label: "too long", body: { question: "x".repeat(AI_QUESTION_MAX_LENGTH + 1) } },
  ])("rejects an invalid $label question", async ({ body }) => {
    const response = await askQuestion(createContext({ request: askRequest(body) }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_QUESTION_INVALID_MESSAGE });
    expect(createClient).not.toHaveBeenCalled();
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it("returns 503 when Supabase is not configured", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(503);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_DATA_FAILED_MESSAGE });
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEvents(["ai.unavailable"]);
    expectSearchEvent(capture, "ai.unavailable", "warn", { operation: "ai.search" });
    expectCleanLogs(capture);
  });

  it("returns the grounded answer with sources and limited flag", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: true,
      result: { answer: ANSWER, sources: [SERVICE_SOURCE], limited: true },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(200);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({
      answer: ANSWER,
      sources: [SERVICE_SOURCE],
      limited: true,
    });
    expect(runGroundedSearch).toHaveBeenCalledWith({
      supabase: SUPABASE_STUB,
      question: QUESTION,
      config: { geminiApiKey: GEMINI_API_KEY, geminiModel: GEMINI_MODEL },
    });
    capture.expectEvents(["operation.completed"]);
    expectCompleted(capture);
    expectCleanLogs(capture);
  });

  it("maps rate_limited to a 429 response", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: false,
      error: { kind: "provider", provider: "gemini", code: "rate_limited" },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(429);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_RATE_LIMITED_MESSAGE });
    capture.expectEvents(["ai.search_rate_limited", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_rate_limited", "warn", {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "rate_limited",
    });
    expectCompleted(capture);
    expectNoErrorLogs(capture);
    expectCleanLogs(capture);
  });

  it("maps timeout to a 504 response", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: false,
      error: { kind: "provider", provider: "gemini", code: "timeout" },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(504);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TIMEOUT_MESSAGE });
    capture.expectEvents(["ai.search_timeout", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_timeout", "warn", {
      operation: "ai.search",
      provider: "gemini",
      errorCode: "timeout",
    });
    expectCompleted(capture);
    expectNoErrorLogs(capture);
    expectCleanLogs(capture);
  });

  it.each(["unavailable", "invalid_response"] as const)("maps %s to a 502 response", async (code) => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: false,
      error: { kind: "provider", provider: "gemini", code },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(502);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_failed", "error", {
      operation: "ai.search",
      provider: "gemini",
      errorCode: code,
    });
    expectCompleted(capture);
    expectCleanLogs(capture);
  });

  it("logs loader timeouts with the data source and returns 504", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: false,
      error: { kind: "timeout", source: "data" },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(504);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TIMEOUT_MESSAGE });
    capture.expectEvents(["ai.search_timeout", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_timeout", "warn", {
      operation: "ai.search",
      provider: "supabase",
      errorCode: "timeout",
    });
    expectCompleted(capture);
    expectNoErrorLogs(capture);
    expectCleanLogs(capture);
  });

  it("maps data failures to a 500 response", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockResolvedValue({
      ok: false,
      error: { kind: "data_failed", errorCode: "XX000" },
    });

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(500);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_DATA_FAILED_MESSAGE });
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_failed", "error", {
      operation: "ai.search",
      provider: "supabase",
      errorCode: "XX000",
    });
    expectCompleted(capture);
    expectCleanLogs(capture);
  });

  it("rejects an oversized body before parsing and without calling the search", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);

    const response = await askQuestion(
      createContext({
        request: askRequest({ question: "x".repeat(AI_ASK_MAX_BODY_BYTES) }),
      }),
    );

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_REQUEST_INVALID_MESSAGE });
    expect(runGroundedSearch).not.toHaveBeenCalled();
    capture.expectEmpty();
  });

  it("logs unexpected search exceptions as internal without leaking them", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockRejectedValue(new Error(PROVIDER_SECRET));

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(500);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    capture.expectEvents(["ai.search_failed", "operation.completed"]);
    expectSearchEvent(capture, "ai.search_failed", "error", {
      operation: "ai.search",
      provider: "internal",
      errorCode: "internal",
    });
    expectCompleted(capture);
    expectCleanLogs(capture);
  });
});
