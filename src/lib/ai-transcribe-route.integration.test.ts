import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_OPERATION_BUDGET_MS,
  AI_QUESTION_MAX_LENGTH,
  AI_STT_TIMEOUT_MS,
  AI_TRANSCRIBE_MAX_BODY_BYTES,
} from "@/lib/ai/config";
import {
  AI_AUDIO_INVALID_MESSAGE,
  AI_AUDIO_TOO_LARGE_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_TIMEOUT_MESSAGE,
  AI_TRANSCRIBE_TOO_LONG_MESSAGE,
} from "@/lib/ai/messages";
import { createLogger } from "@/lib/observability";
import { POST as transcribe } from "@/pages/api/ai/transcribe";
import { installLogCapture, type LogCapture } from "@/test/log-capture";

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
const REQUEST_ID = "req-ai-transcribe-integration";
const GROQ_API_KEY = "test-groq-key";
const GROQ_STT_MODEL = "test-groq-model";
const AUDIO_BYTES = "fake-audio-bytes";
const TRANSCRIPT = "  Kiedy wymieniano olej w Toyocie Corolla?  ";
const TRIMMED_TRANSCRIPT = "Kiedy wymieniano olej w Toyocie Corolla?";
const TRANSCRIPT_MARKER = "TAJNA-TRANSKRYPCJA";
const RAW_PROVIDER_MARKER = "RAW-PROVIDER-SECRET Anna Kowalska +48 500 100 100 WX 1234A";
const LONG_TRANSCRIPT = `${TRANSCRIPT_MARKER} ${"a".repeat(AI_QUESTION_MAX_LENGTH)}`;

interface TestUser {
  id: string;
  email: string;
}

interface FetchCall {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: BodyInit | null | undefined;
  signal: AbortSignal | null;
}

function authenticatedUser(): TestUser {
  return { id: USER_ID, email: EMAIL };
}

function audioFile(): File {
  return new File([AUDIO_BYTES], "nagranie.webm", { type: "audio/webm" });
}

function audioRequest(file = audioFile()): Request {
  const form = new FormData();

  form.set("audio", file, file.name);

  return new Request("http://localhost/api/ai/transcribe", { method: "POST", body: form });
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
      body: init?.body,
      signal: init?.signal ?? null,
    };
    calls.push(call);
    return Promise.resolve(responder(init));
  };

  vi.stubGlobal("fetch", fetchStub);
  return calls;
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

function readFormData(call: FetchCall | undefined): FormData {
  if (!(call?.body instanceof FormData)) {
    throw new Error("Expected a FormData request body");
  }

  return call.body;
}

function readFile(formData: FormData): File {
  const file = formData.get("file");

  if (!(file instanceof File)) {
    throw new Error("Expected a file field");
  }

  return file;
}

function expectJsonHeaders(response: Response): void {
  expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
}

describe("POST /api/ai/transcribe integration", () => {
  let capture: LogCapture;

  beforeEach(() => {
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns the trimmed transcript and sends the expected multipart fields to Groq", async () => {
    const fetchCalls = installFetch(() => jsonResponse({ text: TRANSCRIPT }));

    const response = await transcribe(createContext(audioRequest()));

    expect(response.status).toBe(200);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ text: TRIMMED_TRANSCRIPT });
    expect(fetchCalls).toHaveLength(1);
    const request = fetchCalls[0];
    expect(request.url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect(request.method).toBe("POST");
    expect(request.headers.get("Authorization")).toBe(`Bearer ${GROQ_API_KEY}`);
    const formData = readFormData(request);
    expect(formData.get("model")).toBe(GROQ_STT_MODEL);
    expect(formData.get("language")).toBe("pl");
    expect(formData.get("response_format")).toBe("json");
    const file = readFile(formData);
    expect(file.name).toBe("nagranie.webm");
    expect(file.type).toBe("audio/webm");
    await expect(file.text()).resolves.toBe(AUDIO_BYTES);
    capture.expectEvents(["operation.completed"]);
    const completed = capture.single("operation.completed");
    expect(completed.level).toBe("info");
    expect(Object.keys(completed.fields).sort()).toEqual(["durationMs", "operation"]);
    expect(completed.fields.operation).toBe("ai.transcribe");
    expect(typeof completed.fields.durationMs).toBe("number");
    capture.expectNoMarkers([TRANSCRIPT, TRANSCRIPT_MARKER, AUDIO_BYTES]);
  });

  it("rejects a transcript over the question limit with 400 and does not leak it", async () => {
    const fetchCalls = installFetch(() => jsonResponse({ text: LONG_TRANSCRIPT }));

    const response = await transcribe(createContext(audioRequest()));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_TRANSCRIBE_TOO_LONG_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(TRANSCRIPT_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["operation.completed"]);
    const completed = capture.single("operation.completed");
    expect(completed.level).toBe("info");
    expect(Object.keys(completed.fields).sort()).toEqual(["durationMs", "operation"]);
    expect(completed.fields.operation).toBe("ai.transcribe");
    expect(typeof completed.fields.durationMs).toBe("number");
    capture.expectNoMarkers([TRANSCRIPT_MARKER]);
  });

  it("maps Groq 429 to 429 rate_limited with an exact warn and without leaking the raw provider body", async () => {
    const fetchCalls = installFetch(() => jsonResponse({ error: { message: RAW_PROVIDER_MARKER } }, 429));

    const response = await transcribe(createContext(audioRequest()));

    expect(response.status).toBe(429);
    expectJsonHeaders(response);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_TRANSCRIBE_RATE_LIMITED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.transcribe_rate_limited", "operation.completed"]);
    const warned = capture.single("ai.transcribe_rate_limited");
    expect(warned.level).toBe("warn");
    capture.expectExactFields(warned, {
      operation: "ai.transcribe",
      provider: "groq",
      errorCode: "rate_limited",
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it.each([500, 503])("maps Groq HTTP %i to 502 unavailable with an exact error log", async (status) => {
    const fetchCalls = installFetch(() => jsonResponse({ error: { message: RAW_PROVIDER_MARKER } }, status));

    const response = await transcribe(createContext(audioRequest()));

    expect(response.status).toBe(502);
    expectJsonHeaders(response);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_TRANSCRIBE_FAILED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.transcribe_failed", "operation.completed"]);
    const failed = capture.single("ai.transcribe_failed");
    expect(failed.level).toBe("error");
    capture.expectExactFields(failed, {
      operation: "ai.transcribe",
      provider: "groq",
      errorCode: "unavailable",
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it.each([
    {
      label: "a non-JSON body",
      buildResponse: () => new Response(RAW_PROVIDER_MARKER, { status: 200 }),
      errorCode: "unavailable",
    },
    {
      label: "a malformed JSON body",
      buildResponse: () =>
        new Response(`{"text":"${RAW_PROVIDER_MARKER}"`, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      errorCode: "unavailable",
    },
    {
      label: "an empty transcript text",
      buildResponse: () => jsonResponse({ text: "   " }),
      errorCode: "invalid_response",
    },
  ])("maps a 200 Groq response with $label to 502 $errorCode", async ({ buildResponse, errorCode }) => {
    const fetchCalls = installFetch(() => buildResponse());

    const response = await transcribe(createContext(audioRequest()));

    expect(response.status).toBe(502);
    expectJsonHeaders(response);
    const body: unknown = await response.json();
    expect(body).toEqual({ error: AI_TRANSCRIBE_FAILED_MESSAGE });
    expect(JSON.stringify(body)).not.toContain(RAW_PROVIDER_MARKER);
    expect(fetchCalls).toHaveLength(1);
    capture.expectEvents(["ai.transcribe_failed", "operation.completed"]);
    const failed = capture.single("ai.transcribe_failed");
    expect(failed.level).toBe("error");
    capture.expectExactFields(failed, {
      operation: "ai.transcribe",
      provider: "groq",
      errorCode,
    });
    capture.expectNoMarkers([RAW_PROVIDER_MARKER]);
  });

  it("maps a hanging Groq fetch to 504 timeout after AI_STT_TIMEOUT_MS with a single fetch", async () => {
    vi.useFakeTimers();

    try {
      const { calls, started } = installHangingFetch();

      const pending = transcribe(createContext(audioRequest()));
      await started;
      await vi.advanceTimersByTimeAsync(AI_STT_TIMEOUT_MS);
      const response = await pending;

      expect(response.status).toBe(504);
      expectJsonHeaders(response);
      await expect(response.json()).resolves.toEqual({ error: AI_TRANSCRIBE_TIMEOUT_MESSAGE });
      expect(calls).toHaveLength(1);
      expect(calls[0]?.signal?.aborted).toBe(true);
      capture.expectEvents(["ai.transcribe_timeout", "operation.completed"]);
      const warned = capture.single("ai.transcribe_timeout");
      expect(warned.level).toBe("warn");
      capture.expectExactFields(warned, {
        operation: "ai.transcribe",
        provider: "groq",
        errorCode: "timeout",
      });
      expect(capture.single("operation.completed").level).toBe("info");
    } finally {
      vi.useRealTimers();
    }
  });

  it("logs operation.slow at 28_001 ms without operation.completed", async () => {
    const slowDurationMs = AI_OPERATION_BUDGET_MS + 1;
    let now = 0;
    const nowSpy = vi.spyOn(performance, "now").mockImplementation(() => now);

    try {
      const fetchCalls = installFetch(() => {
        now = slowDurationMs;
        return jsonResponse({ text: TRANSCRIPT });
      });

      const response = await transcribe(createContext(audioRequest()));

      expect(response.status).toBe(200);
      expectJsonHeaders(response);
      await expect(response.json()).resolves.toEqual({ text: TRIMMED_TRANSCRIPT });
      expect(fetchCalls).toHaveLength(1);
      capture.expectEvents(["operation.slow"]);
      const slow = capture.single("operation.slow");
      expect(slow.level).toBe("warn");
      capture.expectExactFields(slow, {
        operation: "ai.transcribe",
        durationMs: slowDurationMs,
        budgetMs: AI_OPERATION_BUDGET_MS,
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("rejects an oversized multipart body with 413 before calling Groq", async () => {
    const request = new Request("http://localhost/api/ai/transcribe", {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data; boundary=test" },
      body: "x".repeat(AI_TRANSCRIBE_MAX_BODY_BYTES + 100),
    });
    const fetchCalls = installFetch(() => jsonResponse({ text: TRANSCRIPT }));

    const response = await transcribe(createContext(request));

    expect(response.status).toBe(413);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_TOO_LARGE_MESSAGE });
    expect(fetchCalls).toHaveLength(0);
    capture.expectEmpty();
  });

  it("rejects an invalid audio file with 400 before calling Groq", async () => {
    const fetchCalls = installFetch(() => jsonResponse({ text: TRANSCRIPT }));
    const invalidFile = new File([AUDIO_BYTES], "nagranie.txt", { type: "text/plain" });

    const response = await transcribe(createContext(audioRequest(invalidFile)));

    expect(response.status).toBe(400);
    expectJsonHeaders(response);
    await expect(response.json()).resolves.toEqual({ error: AI_AUDIO_INVALID_MESSAGE });
    expect(fetchCalls).toHaveLength(0);
    capture.expectEmpty();
  });
});
