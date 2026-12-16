import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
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
type ConsoleSpy = MockInstance<typeof console.info>;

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLogLine(line: unknown): Record<string, unknown> {
  if (typeof line !== "string") {
    throw new Error("Expected a string log line");
  }

  const parsed: unknown = JSON.parse(line);

  if (!isRecord(parsed)) {
    throw new Error("Expected a JSON object log entry");
  }

  return parsed;
}

function logLines(spy: ConsoleSpy): string[] {
  return spy.mock.calls.map((call) => {
    const line: unknown = call[0];
    return String(line);
  });
}

function findEntry(spy: ConsoleSpy, event: string): Record<string, unknown> {
  const entry = logLines(spy)
    .map((line) => parseLogLine(line))
    .find((candidate) => candidate.event === event);

  if (!entry) {
    throw new Error(`Expected log event ${event}`);
  }

  return entry;
}

function expectNoAiPii(spies: ConsoleSpy[]): void {
  const output = spies.flatMap((spy) => logLines(spy)).join("\n");

  expect(output).not.toContain(QUESTION);
  expect(output).not.toContain(ANSWER);
  expect(output).not.toContain(TRANSCRIPT);
  expect(output).not.toContain(FULL_NAME);
  expect(output).not.toContain(PHONE);
  expect(output).not.toContain(REGISTRATION);
  expect(output).not.toContain(SERVICE_DESCRIPTION);
  expect(output).not.toContain(PROVIDER_SECRET);
  expect(output).not.toContain(GEMINI_API_KEY);
}

describe("POST /api/ai/ask", () => {
  let infoSpy: ConsoleSpy;
  let warnSpy: ConsoleSpy;
  let errorSpy: ConsoleSpy;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.mocked(runGroundedSearch).mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires an authenticated user", async () => {
    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }), user: null }));

    expect(response.status).toBe(401);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_NOT_LOGGED_MESSAGE });
    expect(createClient).not.toHaveBeenCalled();
    expect(runGroundedSearch).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects a non-JSON body", async () => {
    const body = new FormData();
    body.set("question", QUESTION);
    const request = new Request("http://localhost/api/ai/ask", { method: "POST", body });
    const response = await askQuestion(createContext({ request }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: AI_REQUEST_INVALID_MESSAGE });
    expect(runGroundedSearch).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("returns 503 when Supabase is not configured", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(503);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_DATA_FAILED_MESSAGE });
    expect(runGroundedSearch).not.toHaveBeenCalled();
    expect(findEntry(warnSpy, "ai.unavailable")).toMatchObject({ operation: "ai.search" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    const completed = findEntry(infoSpy, "operation.completed");
    expect(completed).toMatchObject({ operation: "ai.search" });
    expect(typeof completed.durationMs).toBe("number");
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expect(findEntry(warnSpy, "ai.search_rate_limited")).toMatchObject({
      operation: "ai.search",
      provider: "gemini",
      errorCode: "rate_limited",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expect(logLines(errorSpy)).toHaveLength(0);
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expect(findEntry(warnSpy, "ai.search_timeout")).toMatchObject({
      operation: "ai.search",
      provider: "gemini",
      errorCode: "timeout",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expect(logLines(errorSpy)).toHaveLength(0);
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expect(findEntry(errorSpy, "ai.search_failed")).toMatchObject({
      operation: "ai.search",
      provider: "gemini",
      errorCode: code,
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expect(findEntry(warnSpy, "ai.search_timeout")).toMatchObject({
      operation: "ai.search",
      provider: "supabase",
      errorCode: "timeout",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expect(logLines(errorSpy)).toHaveLength(0);
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
    expect(findEntry(errorSpy, "ai.search_failed")).toMatchObject({
      operation: "ai.search",
      provider: "supabase",
      errorCode: "XX000",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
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
  });

  it("logs unexpected search exceptions as internal without leaking them", async () => {
    vi.mocked(createClient).mockReturnValue(SUPABASE_STUB);
    vi.mocked(runGroundedSearch).mockRejectedValue(new Error(PROVIDER_SECRET));

    const response = await askQuestion(createContext({ request: askRequest({ question: QUESTION }) }));

    expect(response.status).toBe(500);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_ANSWER_FAILED_MESSAGE });
    expect(findEntry(errorSpy, "ai.search_failed")).toMatchObject({
      operation: "ai.search",
      provider: "internal",
      errorCode: "internal",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.search" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });
});
