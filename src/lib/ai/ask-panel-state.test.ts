import { describe, expect, it } from "vitest";
import {
  askFailureTransition,
  askStartTransition,
  askSuccessTransition,
  askValidationFailedTransition,
  canSubmitAsk,
  isBusyPhase,
  questionEdited,
  resolveAskInput,
  resolveAskResponse,
  resolveTranscribeHttpResult,
  selectRetryTarget,
  shouldShowRetry,
  transcribeFailedTransition,
  transcribeStartTransition,
  transcribeSucceededTransition,
  transcribeValidationFailedTransition,
  type AskPanelState,
} from "@/lib/ai/ask-panel-state";
import { AI_AUDIO_MAX_BYTES, AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import {
  AI_ANSWER_FAILED_MESSAGE,
  AI_AUDIO_INVALID_MESSAGE,
  AI_AUDIO_TOO_LARGE_MESSAGE,
  AI_QUESTION_INVALID_MESSAGE,
  AI_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_TOO_LONG_MESSAGE,
} from "@/lib/ai/messages";
import type { AiAskResult } from "@/lib/ai/types";
import { validateAudioUpload } from "@/lib/ai/validation";

const QUESTION = "Kiedy wymieniano olej w Toyocie Corolla?";
const AUDIO = new Blob(["fake-audio"], { type: "audio/webm" });
const ANSWER: AiAskResult = {
  answer: "Ostatnia wymiana oleju odbyła się 10.05.2024.",
  sources: [],
  limited: false,
};

function initialState(overrides: Partial<AskPanelState> = {}): AskPanelState {
  return {
    question: "",
    phase: "idle",
    answer: null,
    error: null,
    retryQuestion: null,
    retryAudio: null,
    statusMessage: null,
    ...overrides,
  };
}

function apply(state: AskPanelState, transition: Partial<AskPanelState>): AskPanelState {
  return { ...state, ...transition };
}

describe("resolveAskInput", () => {
  it("trims and accepts questions within the 1-500 character range", () => {
    expect(resolveAskInput(`  ${QUESTION}  `)).toEqual({ ok: true, question: QUESTION });
    expect(resolveAskInput("a".repeat(AI_QUESTION_MAX_LENGTH))).toEqual({
      ok: true,
      question: "a".repeat(AI_QUESTION_MAX_LENGTH),
    });
    expect(resolveAskInput("")).toEqual({ ok: false });
    expect(resolveAskInput("   ")).toEqual({ ok: false });
    expect(resolveAskInput("a".repeat(AI_QUESTION_MAX_LENGTH + 1))).toEqual({ ok: false });
  });
});

describe("ask state transitions", () => {
  it("keeps the typed question and sets retry state after an ask failure", () => {
    let state = initialState({
      question: QUESTION,
      answer: ANSWER,
      error: "stary błąd",
      statusMessage: "stary status",
    });

    state = apply(state, askStartTransition());
    expect(state).toEqual(initialState({ question: QUESTION, phase: "asking" }));

    const response = resolveAskResponse({
      ok: false,
      isJson: true,
      payload: { error: `  ${AI_RATE_LIMITED_MESSAGE}  ` },
    });

    expect(response).toEqual({ ok: false, error: AI_RATE_LIMITED_MESSAGE });

    if (response.ok) {
      throw new Error("Expected an ask failure");
    }

    state = apply(state, askFailureTransition(QUESTION, response.error));
    expect(state).toEqual({
      question: QUESTION,
      phase: "idle",
      answer: null,
      error: AI_RATE_LIMITED_MESSAGE,
      retryQuestion: QUESTION,
      retryAudio: null,
      statusMessage: null,
    });
  });

  it("clears retry state and stores the parsed answer on success", () => {
    let state = initialState({
      question: QUESTION,
      phase: "asking",
      error: AI_ANSWER_FAILED_MESSAGE,
      retryQuestion: QUESTION,
      retryAudio: AUDIO,
    });

    const response = resolveAskResponse({
      ok: true,
      isJson: true,
      payload: { answer: `  ${ANSWER.answer}  `, sources: [], limited: false },
    });

    expect(response).toEqual({ ok: true, answer: ANSWER });

    if (!response.ok) {
      throw new Error("Expected an ask success");
    }

    state = apply(state, askStartTransition());
    state = apply(state, askSuccessTransition(response.answer));

    expect(state).toEqual({
      question: QUESTION,
      phase: "idle",
      answer: ANSWER,
      error: null,
      retryQuestion: null,
      retryAudio: null,
      statusMessage: null,
    });
  });

  it.each([
    {
      label: "a non-JSON failure",
      input: { ok: false, isJson: false, payload: null },
      error: AI_ANSWER_FAILED_MESSAGE,
    },
    {
      label: "a failure without a usable error string",
      input: { ok: false, isJson: true, payload: { error: "   " } },
      error: AI_ANSWER_FAILED_MESSAGE,
    },
    {
      label: "a 200 response without JSON",
      input: { ok: true, isJson: false, payload: null },
      error: AI_ANSWER_FAILED_MESSAGE,
    },
    {
      label: "a 200 response with an invalid answer payload",
      input: { ok: true, isJson: true, payload: { answer: "  ", sources: [], limited: false } },
      error: AI_ANSWER_FAILED_MESSAGE,
    },
  ])("resolves $label to $error", ({ input, error }) => {
    expect(resolveAskResponse(input)).toEqual({ ok: false, error });
  });

  it("clears retry targets on edit without clearing the error or answer", () => {
    const state = initialState({
      question: "stare pytanie",
      answer: ANSWER,
      error: AI_RATE_LIMITED_MESSAGE,
      retryQuestion: "stare pytanie",
      retryAudio: AUDIO,
      statusMessage: "status",
    });

    const next = apply(state, questionEdited("nowe pytanie"));

    expect(next).toEqual({
      ...state,
      question: "nowe pytanie",
      retryQuestion: null,
      retryAudio: null,
    });
  });

  it.each(["   ", "x".repeat(AI_QUESTION_MAX_LENGTH + 1)])(
    "sets the invalid message and clears the question retry and answer while keeping text and audio retry",
    (rawQuestion) => {
      const state = initialState({
        question: rawQuestion,
        answer: ANSWER,
        retryQuestion: QUESTION,
        retryAudio: AUDIO,
      });

      expect(resolveAskInput(rawQuestion)).toEqual({ ok: false });

      const next = apply(state, askValidationFailedTransition());

      expect(next).toEqual({
        ...state,
        error: AI_QUESTION_INVALID_MESSAGE,
        retryQuestion: null,
        answer: null,
      });
      expect(next.question).toBe(rawQuestion);
      expect(next.retryAudio).toBe(AUDIO);
    },
  );
});

describe("transcribe state transitions", () => {
  it.each([
    {
      label: "400",
      status: 400,
      payload: { error: AI_TRANSCRIBE_TOO_LONG_MESSAGE },
      message: AI_TRANSCRIBE_TOO_LONG_MESSAGE,
      preserveAudio: false,
    },
    {
      label: "413",
      status: 413,
      payload: { error: AI_AUDIO_TOO_LARGE_MESSAGE },
      message: AI_AUDIO_TOO_LARGE_MESSAGE,
      preserveAudio: false,
    },
    {
      label: "429",
      status: 429,
      payload: { error: AI_TRANSCRIBE_RATE_LIMITED_MESSAGE },
      message: AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
      preserveAudio: true,
    },
    {
      label: "500",
      status: 500,
      payload: { error: AI_TRANSCRIBE_FAILED_MESSAGE },
      message: AI_TRANSCRIBE_FAILED_MESSAGE,
      preserveAudio: true,
    },
    {
      label: "503 without a JSON error",
      status: 503,
      payload: null,
      message: AI_TRANSCRIBE_FAILED_MESSAGE,
      preserveAudio: true,
    },
  ])(
    "handles an HTTP $label transcribe failure with preserveAudio=$preserveAudio",
    ({ status, payload, message, preserveAudio }) => {
      const state = initialState({
        question: QUESTION,
        phase: "transcribing",
        retryQuestion: null,
        retryAudio: null,
      });

      const result = resolveTranscribeHttpResult({
        status,
        ok: false,
        isJson: payload !== null,
        payload,
      });

      expect(result).toEqual({ ok: false, message, preserveAudio });

      if (result.ok) {
        throw new Error("Expected a transcribe failure");
      }

      const next = apply(state, transcribeFailedTransition(result.message, result.preserveAudio ? AUDIO : null));

      expect(next.phase).toBe("idle");
      expect(next.error).toBe(message);
      expect(next.question).toBe(QUESTION);

      if (preserveAudio) {
        expect(next.retryAudio).toBe(AUDIO);
      } else {
        expect(next.retryAudio).toBeNull();
      }
    },
  );

  it.each([
    { label: "a non-JSON body", input: { status: 200, ok: true, isJson: false, payload: null } },
    { label: "an invalid JSON payload", input: { status: 200, ok: true, isJson: true, payload: null } },
    { label: "a missing text field", input: { status: 200, ok: true, isJson: true, payload: {} } },
    { label: "an empty text field", input: { status: 200, ok: true, isJson: true, payload: { text: "   " } } },
    {
      label: "a too long text field",
      input: { status: 200, ok: true, isJson: true, payload: { text: "x".repeat(AI_QUESTION_MAX_LENGTH + 1) } },
    },
  ])("keeps the audio retry for $label in a 200 response", ({ input }) => {
    const result = resolveTranscribeHttpResult(input);

    expect(result).toEqual({ ok: false, message: AI_TRANSCRIBE_FAILED_MESSAGE, preserveAudio: true });

    if (result.ok) {
      throw new Error("Expected a transcribe failure");
    }

    const next = apply(
      initialState({ phase: "transcribing", retryAudio: null }),
      transcribeFailedTransition(result.message, result.preserveAudio ? AUDIO : null),
    );

    expect(next.phase).toBe("idle");
    expect(next.error).toBe(AI_TRANSCRIBE_FAILED_MESSAGE);
    expect(next.retryAudio).toBe(AUDIO);
  });

  it("clears previous errors and retries before transcription and keeps the blob on network failure", () => {
    const state = initialState({
      question: QUESTION,
      answer: ANSWER,
      error: "stary błąd",
      retryQuestion: QUESTION,
      retryAudio: AUDIO,
      statusMessage: "status",
    });

    const started = apply(state, transcribeStartTransition());

    expect(started).toEqual({
      ...state,
      phase: "transcribing",
      error: null,
      retryQuestion: null,
      retryAudio: null,
    });

    const failed = apply(started, transcribeFailedTransition(AI_TRANSCRIBE_FAILED_MESSAGE, AUDIO));

    expect(failed).toEqual({
      ...started,
      phase: "idle",
      error: AI_TRANSCRIBE_FAILED_MESSAGE,
      retryAudio: AUDIO,
    });
  });

  it.each([
    { label: "invalid audio", file: { size: 0, type: "audio/webm" }, status: 400, message: AI_AUDIO_INVALID_MESSAGE },
    {
      label: "oversized audio",
      file: { size: AI_AUDIO_MAX_BYTES + 1, type: "audio/webm" },
      status: 413,
      message: AI_AUDIO_TOO_LARGE_MESSAGE,
    },
  ])("clears the audio retry after local validation rejects $label", ({ file, status, message }) => {
    const validation = validateAudioUpload(file);

    expect(validation).toEqual({ ok: false, status, message });

    if (validation.ok) {
      throw new Error("Expected local validation failure");
    }

    const state = initialState({
      question: QUESTION,
      phase: "transcribing",
      retryQuestion: QUESTION,
      retryAudio: AUDIO,
    });

    const next = apply(state, transcribeValidationFailedTransition(validation.message));

    expect(next.phase).toBe("idle");
    expect(next.error).toBe(message);
    expect(next.retryAudio).toBeNull();
    expect(next.retryQuestion).toBe(QUESTION);
    expect(next.question).toBe(QUESTION);
  });

  it("puts the trimmed transcript into the question field without starting an ask", () => {
    const state = initialState({
      question: "stare pytanie",
      phase: "transcribing",
      error: AI_TRANSCRIBE_FAILED_MESSAGE,
      retryQuestion: QUESTION,
      retryAudio: AUDIO,
      statusMessage: "status",
    });

    const result = resolveTranscribeHttpResult({
      status: 200,
      ok: true,
      isJson: true,
      payload: { text: `  ${QUESTION}  ` },
    });

    expect(result).toEqual({ ok: true, text: QUESTION });

    if (!result.ok) {
      throw new Error("Expected a transcribe success");
    }

    const next = apply(state, transcribeSucceededTransition(result.text));

    expect(next).toEqual({
      question: QUESTION,
      phase: "idle",
      answer: null,
      error: null,
      retryQuestion: null,
      retryAudio: null,
      statusMessage: null,
    });
    expect(canSubmitAsk({ phase: next.phase, question: next.question })).toBe(true);
  });
});

describe("selectRetryTarget", () => {
  it("prefers the audio retry over the question retry", () => {
    const target = selectRetryTarget({ retryAudio: AUDIO, retryQuestion: QUESTION });

    expect(target?.kind).toBe("audio");

    if (target?.kind === "audio") {
      expect(target.audio).toBe(AUDIO);
    }
  });

  it("falls back to the question retry and returns null without a target", () => {
    expect(selectRetryTarget({ retryAudio: null, retryQuestion: QUESTION })).toEqual({
      kind: "question",
      question: QUESTION,
    });
    expect(selectRetryTarget({ retryAudio: null, retryQuestion: null })).toBeNull();
  });
});

describe("canSubmitAsk", () => {
  it("requires the idle phase and a valid trimmed question", () => {
    expect(canSubmitAsk({ phase: "idle", question: QUESTION })).toBe(true);
    expect(canSubmitAsk({ phase: "idle", question: `  ${QUESTION}  ` })).toBe(true);
    expect(canSubmitAsk({ phase: "idle", question: "a".repeat(AI_QUESTION_MAX_LENGTH) })).toBe(true);
    expect(canSubmitAsk({ phase: "idle", question: "" })).toBe(false);
    expect(canSubmitAsk({ phase: "idle", question: "   " })).toBe(false);
    expect(canSubmitAsk({ phase: "idle", question: "a".repeat(AI_QUESTION_MAX_LENGTH + 1) })).toBe(false);
    expect(canSubmitAsk({ phase: "asking", question: QUESTION })).toBe(false);
    expect(canSubmitAsk({ phase: "recording", question: QUESTION })).toBe(false);
    expect(canSubmitAsk({ phase: "transcribing", question: QUESTION })).toBe(false);
  });
});

describe("shouldShowRetry", () => {
  it("shows retry only in idle when a retry target exists", () => {
    expect(shouldShowRetry({ phase: "idle", retryQuestion: QUESTION, retryAudio: null })).toBe(true);
    expect(shouldShowRetry({ phase: "idle", retryQuestion: null, retryAudio: AUDIO })).toBe(true);
    expect(shouldShowRetry({ phase: "idle", retryQuestion: QUESTION, retryAudio: AUDIO })).toBe(true);
    expect(shouldShowRetry({ phase: "idle", retryQuestion: null, retryAudio: null })).toBe(false);
    expect(shouldShowRetry({ phase: "asking", retryQuestion: QUESTION, retryAudio: AUDIO })).toBe(false);
    expect(shouldShowRetry({ phase: "recording", retryQuestion: QUESTION, retryAudio: AUDIO })).toBe(false);
    expect(shouldShowRetry({ phase: "transcribing", retryQuestion: QUESTION, retryAudio: AUDIO })).toBe(false);
  });
});

describe("isBusyPhase", () => {
  it("treats every non-idle phase as busy", () => {
    expect(isBusyPhase("idle")).toBe(false);
    expect(isBusyPhase("recording")).toBe(true);
    expect(isBusyPhase("transcribing")).toBe(true);
    expect(isBusyPhase("asking")).toBe(true);
  });
});
