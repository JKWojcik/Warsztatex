import { describe, expect, it } from "vitest";
import { AI_ANSWER_MAX_LENGTH, AI_AUDIO_MAX_BYTES, AI_AUDIO_MIME_TYPES, AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_AUDIO_INVALID_MESSAGE,
  AI_AUDIO_TOO_LARGE_MESSAGE,
  AI_CONTEXT_LIMITED_NOTICE,
  AI_DATA_FAILED_MESSAGE,
  AI_MIC_DENIED_MESSAGE,
  AI_MIC_UNSUPPORTED_MESSAGE,
  AI_NOT_LOGGED_MESSAGE,
  AI_NO_DATA_MESSAGE,
  AI_NO_MATCH_MESSAGE,
  AI_QUESTION_INVALID_MESSAGE,
  AI_RATE_LIMITED_MESSAGE,
  AI_RECORDING_LIMIT_MESSAGE,
  AI_REQUEST_INVALID_MESSAGE,
  AI_TIMEOUT_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_TIMEOUT_MESSAGE,
  AI_TRANSCRIBE_TOO_LONG_MESSAGE,
} from "@/lib/ai/messages";
import type { AiSource } from "@/lib/ai/types";
import {
  cloneRequestWithinLimit,
  exceedsContentLength,
  isSupportedAudioMimeType,
  parseAskPayload,
  parseAskResponse,
  readApiError,
  validateAudioUpload,
} from "@/lib/ai/validation";

const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const CLIENT_ID = "c1d2e3f4-0000-4000-8000-000000000003";

const SERVICE_SOURCE: AiSource = {
  type: "service",
  id: SERVICE_ID,
  serviceDate: "2024-05-10",
  description: "Wymiana oleju silnikowego i filtra.",
  vehicleId: VEHICLE_ID,
  vehicleLabel: "Toyota Corolla — WX 1234A",
  href: `/vehicles/${VEHICLE_ID}`,
};

const VEHICLE_SOURCE: AiSource = {
  type: "vehicle",
  id: VEHICLE_ID,
  make: "Toyota",
  model: "Corolla",
  registrationNumber: "WX 1234A",
  ownerName: "Anna Kowalska",
  href: `/vehicles/${VEHICLE_ID}`,
};

const CLIENT_SOURCE: AiSource = {
  type: "client",
  id: CLIENT_ID,
  fullName: "Anna Kowalska",
  phone: "+48 500 100 100",
  href: `/clients/${CLIENT_ID}`,
};

function buildResponse(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    answer: "Odpowiedź",
    sources: [],
    limited: false,
    ...overrides,
  };
}

describe("AI messages", () => {
  it("exposes the Polish message texts", () => {
    expect(AI_QUESTION_INVALID_MESSAGE).toBe("Wpisz pytanie (do 500 znaków).");
    expect(AI_REQUEST_INVALID_MESSAGE).toBe("Nieprawidłowe żądanie.");
    expect(AI_NOT_LOGGED_MESSAGE).toBe("Wymagane zalogowanie.");
    expect(AI_DATA_FAILED_MESSAGE).toBe("Nie udało się pobrać danych konta. Spróbuj ponownie.");
    expect(AI_ANSWER_FAILED_MESSAGE).toBe("Nie udało się uzyskać odpowiedzi AI. Spróbuj ponownie.");
    expect(AI_RATE_LIMITED_MESSAGE).toBe("Limit zapytań do AI został chwilowo wyczerpany. Spróbuj ponownie za chwilę.");
    expect(AI_TIMEOUT_MESSAGE).toBe("Odpowiedź AI trwa zbyt długo. Spróbuj ponownie.");
    expect(AI_NO_DATA_MESSAGE).toBe("Na koncie nie ma jeszcze zapisanych klientów, aut ani usług do przeszukania.");
    expect(AI_NO_MATCH_MESSAGE).toBe("Nie znalazłem pasujących informacji w zapisanych danych.");
    expect(AI_CONTEXT_LIMITED_NOTICE).toBe(
      "Odpowiedź oparta na dopasowanym wycinku danych konta, bo pełny zbiór przekracza limit kontekstu.",
    );
    expect(AI_AUDIO_INVALID_MESSAGE).toBe("Nieprawidłowe nagranie. Nagraj pytanie ponownie.");
    expect(AI_AUDIO_TOO_LARGE_MESSAGE).toBe("Nagranie jest zbyt duże. Nagraj krótsze pytanie.");
    expect(AI_TRANSCRIBE_FAILED_MESSAGE).toBe("Nie udało się rozpoznać mowy. Spróbuj ponownie.");
    expect(AI_TRANSCRIBE_RATE_LIMITED_MESSAGE).toBe(
      "Limit rozpoznawania mowy został chwilowo wyczerpany. Spróbuj ponownie za chwilę.",
    );
    expect(AI_TRANSCRIBE_TIMEOUT_MESSAGE).toBe("Rozpoznawanie mowy trwa zbyt długo. Spróbuj ponownie.");
    expect(AI_TRANSCRIBE_TOO_LONG_MESSAGE).toBe(
      "Rozpoznane pytanie jest zbyt długie (maks. 500 znaków). Nagraj krótsze pytanie.",
    );
    expect(AI_MIC_UNSUPPORTED_MESSAGE).toBe("Ta przeglądarka nie obsługuje nagrywania dźwięku.");
    expect(AI_MIC_DENIED_MESSAGE).toBe("Nie udało się uzyskać dostępu do mikrofonu.");
    expect(AI_RECORDING_LIMIT_MESSAGE).toBe("Nagrywanie zatrzymane po 60 sekundach.");
  });
});

describe("parseAskPayload", () => {
  it("trims a valid question", () => {
    expect(parseAskPayload({ question: "  Kiedy wymieniano olej?  " })).toEqual({
      ok: true,
      question: "Kiedy wymieniano olej?",
    });
  });

  it("rejects empty and whitespace-only questions", () => {
    expect(parseAskPayload({ question: "" })).toEqual({ ok: false });
    expect(parseAskPayload({ question: "   " })).toEqual({ ok: false });
  });

  it("accepts a question at the length limit and rejects one over it", () => {
    const question = "a".repeat(AI_QUESTION_MAX_LENGTH);

    expect(parseAskPayload({ question })).toEqual({ ok: true, question });
    expect(parseAskPayload({ question: `${question}a` })).toEqual({ ok: false });
  });

  it.each([null, undefined, "question", [], {}, { question: 42 }, { question: null }, { question: ["Kiedy?"] }])(
    "rejects the invalid payload %j",
    (raw) => {
      expect(parseAskPayload(raw)).toEqual({ ok: false });
    },
  );
});

describe("parseAskResponse", () => {
  it("accepts responses with every source type", () => {
    const payload = buildResponse({
      answer: "  Wymieniono olej.  ",
      sources: [CLIENT_SOURCE, VEHICLE_SOURCE, SERVICE_SOURCE],
      limited: true,
    });

    expect(parseAskResponse(payload)).toEqual({
      answer: "Wymieniono olej.",
      sources: [CLIENT_SOURCE, VEHICLE_SOURCE, SERVICE_SOURCE],
      limited: true,
    });
  });

  it("accepts an empty source list and limited false", () => {
    expect(parseAskResponse(buildResponse())).toEqual({ answer: "Odpowiedź", sources: [], limited: false });
  });

  it.each([null, undefined, "response", [], 42])("rejects the non-object payload %j", (raw) => {
    expect(parseAskResponse(raw)).toBeNull();
  });

  it.each([
    buildResponse({ answer: "" }),
    buildResponse({ answer: "   " }),
    buildResponse({ answer: 42 }),
    buildResponse({ answer: "a".repeat(AI_ANSWER_MAX_LENGTH + 1) }),
    buildResponse({ sources: null }),
    buildResponse({ sources: "none" }),
    buildResponse({ limited: "false" }),
    buildResponse({ limited: undefined }),
    { answer: "Odpowiedź", sources: [] },
    { answer: "Odpowiedź", limited: false },
  ])("rejects the invalid response shape %j", (raw) => {
    expect(parseAskResponse(raw)).toBeNull();
  });

  it("accepts an answer at the length limit", () => {
    const answer = "a".repeat(AI_ANSWER_MAX_LENGTH);

    expect(parseAskResponse(buildResponse({ answer }))).toEqual({ answer, sources: [], limited: false });
  });

  it.each([
    { type: "service", id: SERVICE_ID },
    { type: "vehicle", id: VEHICLE_ID },
    { type: "client", id: CLIENT_ID },
    { type: "invoice", id: CLIENT_ID },
    { type: "client" },
    { type: "client", id: CLIENT_ID, fullName: "Anna Kowalska", phone: "+48 500 100 100" },
    "client",
    null,
  ])("rejects the invalid source %j", (source) => {
    expect(parseAskResponse(buildResponse({ sources: [source] }))).toBeNull();
  });

  it.each(["", " ", "https://evil.example", "javascript:alert(1)", "vehicles/x", "//evil.example/vehicles/x"])(
    "rejects the invalid href %j",
    (href) => {
      expect(parseAskResponse(buildResponse({ sources: [{ ...SERVICE_SOURCE, href }] }))).toBeNull();
      expect(parseAskResponse(buildResponse({ sources: [{ ...CLIENT_SOURCE, href }] }))).toBeNull();
    },
  );

  it("rejects an href pointing to the wrong entity path", () => {
    expect(
      parseAskResponse(buildResponse({ sources: [{ ...SERVICE_SOURCE, href: `/clients/${CLIENT_ID}` }] })),
    ).toBeNull();
    expect(
      parseAskResponse(buildResponse({ sources: [{ ...VEHICLE_SOURCE, href: `/clients/${CLIENT_ID}` }] })),
    ).toBeNull();
    expect(
      parseAskResponse(buildResponse({ sources: [{ ...CLIENT_SOURCE, href: `/vehicles/${VEHICLE_ID}` }] })),
    ).toBeNull();
  });

  it("rejects more than 50 sources and accepts 50", () => {
    const sources = Array.from({ length: 51 }, () => CLIENT_SOURCE);

    expect(parseAskResponse(buildResponse({ sources }))).toBeNull();
    expect(parseAskResponse(buildResponse({ sources: sources.slice(0, 50) }))).toEqual(
      buildResponse({ sources: sources.slice(0, 50) }),
    );
  });
});

describe("readApiError", () => {
  it("returns a non-empty error string", () => {
    expect(readApiError({ error: "Nie udało się." })).toBe("Nie udało się.");
    expect(readApiError({ error: "  Błąd  " })).toBe("Błąd");
  });

  it.each([null, undefined, "error", [], {}, { error: "" }, { error: "   " }, { error: 42 }])(
    "returns null for the invalid payload %j",
    (payload) => {
      expect(readApiError(payload)).toBeNull();
    },
  );
});

describe("isSupportedAudioMimeType", () => {
  it("accepts every configured base MIME type", () => {
    for (const type of AI_AUDIO_MIME_TYPES) {
      expect(isSupportedAudioMimeType(type)).toBe(true);
    }
  });

  it("strips codec parameters before matching", () => {
    expect(isSupportedAudioMimeType("audio/webm;codecs=opus")).toBe(true);
    expect(isSupportedAudioMimeType("AUDIO/WEBM; codecs=opus")).toBe(true);
  });

  it.each(["video/webm", "audio/flac", "audio/webm2", ""])("rejects the unsupported MIME type %j", (type) => {
    expect(isSupportedAudioMimeType(type)).toBe(false);
  });
});

describe("validateAudioUpload", () => {
  it("accepts a supported non-empty upload within the size limit", () => {
    expect(validateAudioUpload({ size: 1024, type: "audio/webm;codecs=opus" })).toEqual({ ok: true });
    expect(validateAudioUpload({ size: AI_AUDIO_MAX_BYTES, type: "audio/mp4" })).toEqual({ ok: true });
  });

  it("rejects a missing, empty or unsupported upload with 400", () => {
    const invalid = { ok: false, status: 400, message: AI_AUDIO_INVALID_MESSAGE };

    expect(validateAudioUpload(null)).toEqual(invalid);
    expect(validateAudioUpload(undefined)).toEqual(invalid);
    expect(validateAudioUpload({ size: 0, type: "audio/webm" })).toEqual(invalid);
    expect(validateAudioUpload({ size: -1, type: "audio/webm" })).toEqual(invalid);
    expect(validateAudioUpload({ size: 1024, type: "video/webm" })).toEqual(invalid);
  });

  it("rejects an upload over the size limit with 413", () => {
    expect(validateAudioUpload({ size: AI_AUDIO_MAX_BYTES + 1, type: "audio/webm" })).toEqual({
      ok: false,
      status: 413,
      message: AI_AUDIO_TOO_LARGE_MESSAGE,
    });
  });
});

describe("exceedsContentLength", () => {
  it("returns false for missing, non-numeric or within-limit headers", () => {
    expect(exceedsContentLength(new Headers(), 1024)).toBe(false);
    expect(exceedsContentLength(new Headers({ "content-length": "abc" }), 1024)).toBe(false);
    expect(exceedsContentLength(new Headers({ "content-length": "1024" }), 1024)).toBe(false);
  });

  it("returns true when content-length is over the limit", () => {
    expect(exceedsContentLength(new Headers({ "content-length": "1025" }), 1024)).toBe(true);
  });
});

describe("cloneRequestWithinLimit", () => {
  it("returns a readable copy when the body fits the limit", async () => {
    const request = new Request("http://localhost/test", { method: "POST", body: "abcdef" });
    const cloned = await cloneRequestWithinLimit(request, 6);

    expect(cloned).not.toBeNull();
    await expect(cloned?.text()).resolves.toBe("abcdef");
  });

  it("returns null when the body exceeds the limit without a Content-Length header", async () => {
    const request = new Request("http://localhost/test", { method: "POST", body: "abcdef" });

    expect(await cloneRequestWithinLimit(request, 5)).toBeNull();
  });

  it("returns the original request when there is no body", async () => {
    const request = new Request("http://localhost/test", { method: "GET" });

    expect(await cloneRequestWithinLimit(request, 5)).toBe(request);
  });
});
