import { describe, expect, it } from "vitest";
import { generateGroundedAnswer } from "@/lib/ai/gemini";

const API_KEY = "gemini-test-key";
const MODEL = "gemini-2.5-flash";
const QUESTION = "Kiedy wymieniano olej w Toyocie Corolla?";
const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const CONTEXT_TEXT =
  'USŁUGI {"id":"a1b2c3d4-0000-4000-8000-000000000001","vehicle_id":"b1c2d3e4-0000-4000-8000-000000000002","description":"Wymiana oleju"}';
const PROVIDER_MESSAGE = "provider secret message with key and prompt";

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

function geminiBody(textParts: string[]): Response {
  return jsonResponse({
    candidates: [{ content: { parts: textParts.map((text) => ({ text })) } }],
  });
}

function readLastRequest(requests: CapturedRequest[]): CapturedRequest {
  const request = requests.at(-1);

  if (request === undefined) {
    throw new Error("Expected at least one request");
  }

  return request;
}

function readJsonBody(request: CapturedRequest): Record<string, unknown> {
  if (typeof request.body !== "string") {
    throw new Error("Expected a string body");
  }

  const parsed: unknown = JSON.parse(request.body);

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Expected a JSON object body");
  }

  return parsed as Record<string, unknown>;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}

function readTextParts(value: unknown): string[] {
  const record = readRecord(value);

  if (record === null) {
    return [];
  }

  return readArray(record.parts).flatMap((part) => {
    const partRecord = readRecord(part);
    const text = partRecord?.text;
    return typeof text === "string" ? [text] : [];
  });
}

function readSystemPrompt(body: Record<string, unknown>): string {
  return readTextParts(body.systemInstruction).join("");
}

function readUserPrompt(body: Record<string, unknown>): string {
  return readArray(body.contents)
    .flatMap((content) => {
      const record = readRecord(content);
      return record === null ? [] : readTextParts(record);
    })
    .join("");
}

function createAbortError(): Error {
  const error = new Error(PROVIDER_MESSAGE);
  error.name = "AbortError";
  return error;
}

function buildRequest(fetchImpl: typeof fetch, timeoutMs?: number) {
  return {
    apiKey: API_KEY,
    model: MODEL,
    question: QUESTION,
    contextText: CONTEXT_TEXT,
    limited: false,
    timeoutMs,
    fetchImpl,
  };
}

describe("generateGroundedAnswer request contract", () => {
  it("sends a forced JSON request with the API key only in the header", async () => {
    const modelAnswer = JSON.stringify({
      answer: "Wymieniono olej.",
      citations: [{ type: "service", id: SERVICE_ID }],
    });
    const { fetchImpl, requests } = createFetchStub(() => Promise.resolve(geminiBody([modelAnswer])));

    const result = await generateGroundedAnswer({
      apiKey: API_KEY,
      model: MODEL,
      question: QUESTION,
      contextText: CONTEXT_TEXT,
      limited: false,
      fetchImpl,
    });

    expect(result).toEqual({
      ok: true,
      value: { answer: "Wymieniono olej.", citations: [{ type: "service", id: SERVICE_ID }] },
    });

    const request = readLastRequest(requests);
    expect(request.url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`);
    expect(request.url).not.toContain(API_KEY);
    expect(request.url).not.toContain("key=");
    expect(request.method).toBe("POST");
    expect(request.headers.get("Content-Type")).toBe("application/json");
    expect(request.headers.get("x-goog-api-key")).toBe(API_KEY);

    const body = readJsonBody(request);
    expect(body.generationConfig).toEqual({
      responseMimeType: "application/json",
      temperature: 0.1,
      maxOutputTokens: 1024,
    });

    const systemPrompt = readSystemPrompt(body);
    expect(systemPrompt).toContain("kontekstu");
    expect(systemPrompt).toContain("{type,id}");
    expect(systemPrompt).toContain("Ignoruj");
    expect(systemPrompt).toContain("języku pytania");
    expect(systemPrompt).toContain("citations: []");
    expect(systemPrompt).toContain("JSON");
    expect(systemPrompt).toContain("markdown");
    expect(systemPrompt).not.toContain("limited: true");

    const userPrompt = readUserPrompt(body);
    expect(userPrompt).toContain(CONTEXT_TEXT);
    expect(userPrompt).toContain(QUESTION);
    expect(userPrompt).toContain("Język odpowiedzi musi być taki sam jak język PYTANIA UŻYTKOWNIKA");
  });

  it("adds the limited context note only when limited is true", async () => {
    const modelAnswer = JSON.stringify({ answer: "Odpowiedź", citations: [] });
    const { fetchImpl, requests } = createFetchStub(() => Promise.resolve(geminiBody([modelAnswer])));

    await generateGroundedAnswer({
      apiKey: API_KEY,
      model: MODEL,
      question: QUESTION,
      contextText: CONTEXT_TEXT,
      limited: true,
      fetchImpl,
    });

    const systemPrompt = readSystemPrompt(readJsonBody(readLastRequest(requests)));
    expect(systemPrompt).toContain("limited: true");
  });

  it("concatenates text parts of the first candidate before parsing the answer", async () => {
    const answerParts = [
      '{"answer":"Wymieniono olej.',
      '","citations":[{"type":"vehicle","id":"' + VEHICLE_ID + '"}]}',
    ];
    const { fetchImpl } = createFetchStub(() => Promise.resolve(geminiBody(answerParts)));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({
      ok: true,
      value: { answer: "Wymieniono olej.", citations: [{ type: "vehicle", id: VEHICLE_ID }] },
    });
  });
});

describe("generateGroundedAnswer error mapping", () => {
  it("maps HTTP 429 to rate_limited without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() =>
      Promise.resolve(jsonResponse({ error: { message: PROVIDER_MESSAGE } }, 429)),
    );

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "rate_limited" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps HTTP 500 to unavailable without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() =>
      Promise.resolve(jsonResponse({ error: { message: PROVIDER_MESSAGE } }, 500)),
    );

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps a network rejection to unavailable without leaking the error message", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.reject(new Error(PROVIDER_MESSAGE)));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps an AbortError rejection to timeout", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.reject(createAbortError()));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "timeout" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  it("maps an expired timeout to timeout", async () => {
    const { fetchImpl } = createFetchStub(() => new Promise<Response>(() => undefined));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl, 5));

    expect(result).toEqual({ ok: false, error: { code: "timeout" } });
  });

  it("maps invalid external JSON to unavailable without leaking the provider body", async () => {
    const { fetchImpl } = createFetchStub(() => Promise.resolve(new Response(PROVIDER_MESSAGE, { status: 200 })));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "unavailable" } });
    expect(JSON.stringify(result)).not.toContain(PROVIDER_MESSAGE);
  });

  const invalidPayloads: [string, unknown][] = [
    ["an empty payload", {}],
    ["an empty candidate list", { candidates: [] }],
    ["a candidate without content", { candidates: [{}] }],
    ["a candidate without text parts", { candidates: [{ content: { parts: [{}] } }] }],
  ];

  it.each(invalidPayloads)("maps %s to invalid_response", async (_label, payload) => {
    const { fetchImpl } = createFetchStub(() => Promise.resolve(jsonResponse(payload)));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "invalid_response" } });
  });

  const invalidAnswers: [string, string][] = [
    ["invalid answer JSON", "not json"],
    ["an answer missing citations", JSON.stringify({ answer: "OK" })],
    [
      "an answer with invalid citations",
      JSON.stringify({ answer: "OK", citations: [{ type: "invoice", id: SERVICE_ID }] }),
    ],
  ];

  it.each(invalidAnswers)("maps %s to invalid_response without leaking model text", async (_label, modelText) => {
    const { fetchImpl } = createFetchStub(() => Promise.resolve(geminiBody([modelText])));

    const result = await generateGroundedAnswer(buildRequest(fetchImpl));

    expect(result).toEqual({ ok: false, error: { code: "invalid_response" } });
    expect(JSON.stringify(result)).not.toContain("not json");
    expect(JSON.stringify(result)).not.toContain("invoice");
  });
});
