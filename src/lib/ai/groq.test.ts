import { describe, expect, it } from "vitest";
import { transcribeAudio } from "@/lib/ai/groq";

const API_KEY = "groq-test-key";
const MODEL = "whisper-large-v3-turbo";
const AUDIO_BYTES = "fake-audio-bytes";
const PROVIDER_MESSAGE = "provider secret message with audio and transcript";

interface CapturedRequest {
  url: string;
  method: string | undefined;
  headers: Headers;
  body: BodyInit | null | undefined;
}

function createFetchStub(handler: (request: CapturedRequest) => Promise<Response>): {
  fetchImpl: typeof fetch;
  requests: CapturedRequest[];
} {
  const requests: CapturedRequest[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const request: CapturedRequest = {
      url,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: init?.body,
    };
    requests.push(request);
    return handler(request);
  };

  return { fetchImpl, requests };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function readLastRequest(requests: CapturedRequest[]): CapturedRequest {
  const request = requests.at(-1);

  if (request === undefined) {
    throw new Error("Expected at least one request");
  }

  return request;
}

function readFormData(request: CapturedRequest): FormData {
  if (!(request.body instanceof FormData)) {
    throw new Error("Expected a FormData body");
  }

  return request.body;
}

function readFile(formData: FormData): File {
  const file = formData.get("file");

  if (!(file instanceof File)) {
    throw new Error("Expected a file field");
  }

  return file;
}

function createAbortError(): Error {
  const error = new Error(PROVIDER_MESSAGE);
  error.name = "AbortError";
  return error;
}

function buildAudio(type = "audio/webm"): Blob {
  return new Blob([AUDIO_BYTES], { type });
}

function buildRequest(fetchImpl: typeof fetch, timeoutMs?: number) {
  return {
    apiKey: API_KEY,
    model: MODEL,
    audio: buildAudio(),
    timeoutMs,
    fetchImpl,
  };
}

describe("transcribeAudio request contract", () => {
  it("sends multipart audio with bearer auth and returns trimmed text", async () => {
    const { fetchImpl, requests } = createFetchStub(() =>
      Promise.resolve(jsonResponse({ text: "  Kiedy wymieniano olej?  " })),
    );

    const result = await transcribeAudio({
      apiKey: API_KEY,
      model: MODEL,
      audio: buildAudio(),
      filename: "nagranie.webm",
      fetchImpl,
    });

    expect(result).toEqual({ ok: true, value: { text: "Kiedy wymieniano olej?" } });

    const request = readLastRequest(requests);
    expect(request.url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect(request.method).toBe("POST");
    expect(request.headers.get("Authorization")).toBe(`Bearer ${API_KEY}`);

    const formData = readFormData(request);
    expect(formData.get("model")).toBe(MODEL);
    expect(formData.get("language")).toBe("pl");
    expect(formData.get("response_format")).toBe("json");

    const file = readFile(formData);
    expect(file.name).toBe("nagranie.webm");
    expect(file.type).toBe("audio/webm");
    await expect(file.text()).resolves.toBe(AUDIO_BYTES);
  });

  it("uses the default filename while preserving the blob type", async () => {
    const { fetchImpl, requests } = createFetchStub(() => Promise.resolve(jsonResponse({ text: "Pytanie" })));

    const result = await transcribeAudio({
      apiKey: API_KEY,
      model: MODEL,
      audio: buildAudio("audio/mp4"),
      fetchImpl,
    });

    expect(result).toEqual({ ok: true, value: { text: "Pytanie" } });

    const file = readFile(readFormData(readLastRequest(requests)));
    expect(file.name).toBe("pytanie.webm");
    expect(file.type).toBe("audio/mp4");
  });
});

describe("transcribeAudio error mapping", () => {
  it("maps HTTP 429 to rate_limited without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() =>
      Promise.resolve(jsonResponse({ error: { message: PROVIDER_MESSAGE } }, 429)),
    );

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "rate_limited" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps HTTP 500 to unavailable without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() =>
      Promise.resolve(jsonResponse({ error: { message: PROVIDER_MESSAGE } }, 500)),
    );

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps a network rejection to unavailable without leaking the error message", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.reject(new Error(PROVIDER_MESSAGE)));

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps an AbortError rejection to timeout", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.reject(createAbortError()));

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "timeout" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps an expired timeout to timeout", async () => {
    const { fetchImpl } = createFetchStub(() => new Promise<Response>(() => undefined));

    const result = await transcribeAudio(buildRequest(fetchImpl, 5));

    expect(result).toEqual({ ok: false, error: { code: "timeout" } });
  });

  it("maps invalid external JSON to unavailable without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.resolve(new Response(PROVIDER_MESSAGE, { status: 200 })));

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  const invalidPayloads: [string, unknown][] = [
    ["missing text", { error: PROVIDER_MESSAGE }],
    ["an empty text", { text: "" }],
    ["a whitespace-only text", { text: "   " }],
    ["a non-string text", { text: 42 }],
    ["a non-object payload", "transcript"],
  ];

  it.each(invalidPayloads)("maps %s to invalid_response without leaking provider body", async (_label, payload) => {
    const { fetchImpl } = createFetchStub(() => Promise.resolve(jsonResponse(payload)));

    const result = await transcribeAudio(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "invalid_response" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });
});
