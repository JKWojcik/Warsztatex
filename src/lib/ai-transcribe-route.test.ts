import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  AI_AUDIO_MAX_BYTES,
  AI_QUESTION_MAX_LENGTH,
  AI_STT_TIMEOUT_MS,
  AI_TRANSCRIBE_MAX_BODY_BYTES,
} from "@/lib/ai/config";
import { transcribeAudio } from "@/lib/ai/groq";
import {
  AI_AUDIO_INVALID_MESSAGE,
  AI_AUDIO_TOO_LARGE_MESSAGE,
  AI_NOT_LOGGED_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_TIMEOUT_MESSAGE,
  AI_TRANSCRIBE_TOO_LONG_MESSAGE,
} from "@/lib/ai/messages";
import { createLogger } from "@/lib/observability";
import { POST as transcribe } from "@/pages/api/ai/transcribe";

vi.mock("@/lib/ai/env", () => ({
  aiEnv: {
    geminiApiKey: "test-gemini-key",
    groqApiKey: "test-groq-key",
    geminiModel: "test-gemini-model",
    groqSttModel: "test-groq-model",
  },
}));

vi.mock("@/lib/ai/groq", () => ({
  transcribeAudio: vi.fn(),
}));

type ConsoleSpy = MockInstance<typeof console.info>;

const USER_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "owner@example.com";
const REQUEST_ID = "req-ai-transcribe";
const GROQ_API_KEY = "test-groq-key";
const GROQ_STT_MODEL = "test-groq-model";
const QUESTION = "Kiedy wymieniano olej w Toyocie Corolla?";
const ANSWER = "Ostatnia wymiana oleju odbyła się 10.05.2024.";
const TRANSCRIPT = "Kiedy wymieniano olej w Toyocie?";
const LONG_TRANSCRIPT = `${TRANSCRIPT} ${"a".repeat(AI_QUESTION_MAX_LENGTH)}`;
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const REGISTRATION = "WX 1234A";
const SERVICE_DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const PROVIDER_SECRET = "raw provider error with audio and transcript";

interface TestUser {
  id: string;
  email: string;
}

function authenticatedUser(): TestUser {
  return { id: USER_ID, email: EMAIL };
}

function audioFile(
  type = "audio/webm",
  name = "nagranie.webm",
  bytes: string | Uint8Array<ArrayBuffer> = "fake-audio",
): File {
  return new File([bytes], name, { type });
}

function audioRequest({
  field = "audio",
  file = audioFile(),
}: {
  field?: string;
  file?: File;
} = {}): Request {
  const form = new FormData();

  form.set(field, file, file.name);

  return new Request("http://localhost/api/ai/transcribe", { method: "POST", body: form });
}

function emptyAudioRequest(): Request {
  return new Request("http://localhost/api/ai/transcribe", { method: "POST", body: new FormData() });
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
  expect(output).not.toContain(GROQ_API_KEY);
}

describe("POST /api/ai/transcribe", () => {
  let infoSpy: ConsoleSpy;
  let warnSpy: ConsoleSpy;
  let errorSpy: ConsoleSpy;

  beforeEach(() => {
    vi.mocked(transcribeAudio).mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requires an authenticated user", async () => {
    const response = await transcribe(createContext({ request: audioRequest(), user: null }));

    expect(response.status).toBe(401);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_NOT_LOGGED_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects a non-multipart body", async () => {
    const request = new Request("http://localhost/api/ai/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio: QUESTION }),
    });
    const response = await transcribe(createContext({ request }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_INVALID_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects a request without an audio file", async () => {
    const response = await transcribe(createContext({ request: emptyAudioRequest() }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_INVALID_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects an audio file under the wrong field name", async () => {
    const response = await transcribe(createContext({ request: audioRequest({ field: "file" }) }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_INVALID_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it.each([
    {
      label: "unsupported MIME type",
      file: audioFile("text/plain", "nagranie.txt"),
    },
    {
      label: "empty audio file",
      file: audioFile("audio/webm", "nagranie.webm", new Uint8Array()),
    },
  ])("rejects an $label with 400", async ({ file }) => {
    const response = await transcribe(createContext({ request: audioRequest({ file }) }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_INVALID_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects an upload over the size limit with 413", async () => {
    const file = audioFile("audio/webm", "nagranie.webm", new Uint8Array(AI_AUDIO_MAX_BYTES + 1));
    const response = await transcribe(createContext({ request: audioRequest({ file }) }));

    expect(response.status).toBe(413);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_TOO_LARGE_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("returns the transcribed text", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ ok: true, value: { text: TRANSCRIPT } });

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(200);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ text: TRANSCRIPT });
    const call = vi.mocked(transcribeAudio).mock.calls[0]?.[0];
    expect(call).toBeDefined();
    expect(call).toMatchObject({
      apiKey: GROQ_API_KEY,
      model: GROQ_STT_MODEL,
      filename: "nagranie.webm",
      timeoutMs: AI_STT_TIMEOUT_MS,
    });
    expect(call.audio).toBeInstanceOf(Blob);
    const completed = findEntry(infoSpy, "operation.completed");
    expect(completed).toMatchObject({ operation: "ai.transcribe" });
    expect(typeof completed.durationMs).toBe("number");
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects a transcript over the question length limit with 400", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ ok: true, value: { text: LONG_TRANSCRIPT } });

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_TOO_LONG_MESSAGE });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.transcribe" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("maps rate_limited to a 429 response", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ ok: false, error: { code: "rate_limited" } });

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(429);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_RATE_LIMITED_MESSAGE });
    expect(findEntry(warnSpy, "ai.transcribe_rate_limited")).toMatchObject({
      operation: "ai.transcribe",
      provider: "groq",
      errorCode: "rate_limited",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.transcribe" });
    expect(logLines(errorSpy)).toHaveLength(0);
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("maps timeout to a 504 response", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ ok: false, error: { code: "timeout" } });

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(504);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_TIMEOUT_MESSAGE });
    expect(findEntry(warnSpy, "ai.transcribe_timeout")).toMatchObject({
      operation: "ai.transcribe",
      provider: "groq",
      errorCode: "timeout",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.transcribe" });
    expect(logLines(errorSpy)).toHaveLength(0);
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it.each(["unavailable", "invalid_response"] as const)("maps %s to a 502 response", async (code) => {
    vi.mocked(transcribeAudio).mockResolvedValue({ ok: false, error: { code } });

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(502);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_FAILED_MESSAGE });
    expect(findEntry(errorSpy, "ai.transcribe_failed")).toMatchObject({
      operation: "ai.transcribe",
      provider: "groq",
      errorCode: code,
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.transcribe" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });

  it("rejects an oversized multipart body with 413 before calling Groq", async () => {
    const request = new Request("http://localhost/api/ai/transcribe", {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=test" },
      body: "x".repeat(AI_TRANSCRIBE_MAX_BODY_BYTES + 100),
    });

    const response = await transcribe(createContext({ request }));

    expect(response.status).toBe(413);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_TOO_LARGE_MESSAGE });
    expect(transcribeAudio).not.toHaveBeenCalled();
  });

  it("logs unexpected transcription exceptions as internal without leaking them", async () => {
    vi.mocked(transcribeAudio).mockRejectedValue(new Error(PROVIDER_SECRET));

    const response = await transcribe(createContext({ request: audioRequest() }));

    expect(response.status).toBe(500);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_FAILED_MESSAGE });
    expect(findEntry(errorSpy, "ai.transcribe_failed")).toMatchObject({
      operation: "ai.transcribe",
      provider: "internal",
      errorCode: "internal",
    });
    expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "ai.transcribe" });
    expectNoAiPii([infoSpy, warnSpy, errorSpy]);
  });
});
