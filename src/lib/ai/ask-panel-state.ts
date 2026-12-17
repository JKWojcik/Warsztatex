import { AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import { AI_ANSWER_FAILED_MESSAGE, AI_QUESTION_INVALID_MESSAGE, AI_TRANSCRIBE_FAILED_MESSAGE } from "@/lib/ai/messages";
import type { AiAskResult } from "@/lib/ai/types";
import { parseAskResponse, readApiError } from "@/lib/ai/validation";

export type PanelPhase = "idle" | "recording" | "transcribing" | "asking";

export interface AskPanelState {
  question: string;
  phase: PanelPhase;
  answer: AiAskResult | null;
  error: string | null;
  retryQuestion: string | null;
  retryAudio: Blob | null;
  statusMessage: string | null;
}

export type AskPanelTransition = Partial<AskPanelState>;

export function isBusyPhase(phase: PanelPhase): boolean {
  return phase !== "idle";
}

export type AskInputResult = { ok: true; question: string } | { ok: false };

export function resolveAskInput(rawQuestion: string): AskInputResult {
  const question = rawQuestion.trim();

  if (question.length === 0 || question.length > AI_QUESTION_MAX_LENGTH) {
    return { ok: false };
  }

  return { ok: true, question };
}

export function questionEdited(question: string): AskPanelTransition {
  return { question, retryQuestion: null, retryAudio: null };
}

export interface AskResponseInput {
  ok: boolean;
  isJson: boolean;
  payload: unknown;
}

export type AskResponseResolution = { ok: true; answer: AiAskResult } | { ok: false; error: string };

export function resolveAskResponse({ ok, isJson, payload }: AskResponseInput): AskResponseResolution {
  if (!ok) {
    return { ok: false, error: readApiError(payload) ?? AI_ANSWER_FAILED_MESSAGE };
  }

  if (!isJson) {
    return { ok: false, error: AI_ANSWER_FAILED_MESSAGE };
  }

  const parsed = parseAskResponse(payload);

  if (parsed === null) {
    return { ok: false, error: AI_ANSWER_FAILED_MESSAGE };
  }

  return { ok: true, answer: parsed };
}

export function askStartTransition(): AskPanelTransition {
  return {
    phase: "asking",
    error: null,
    statusMessage: null,
    retryQuestion: null,
    retryAudio: null,
    answer: null,
  };
}

export function askValidationFailedTransition(): AskPanelTransition {
  return { error: AI_QUESTION_INVALID_MESSAGE, retryQuestion: null, answer: null };
}

export function askFailureTransition(question: string, error: string): AskPanelTransition {
  return { phase: "idle", error, retryQuestion: question };
}

export function askSuccessTransition(answer: AiAskResult): AskPanelTransition {
  return { phase: "idle", answer, error: null, retryQuestion: null, retryAudio: null };
}

export type RetryTarget = { kind: "audio"; audio: Blob } | { kind: "question"; question: string } | null;

export function selectRetryTarget({
  retryAudio,
  retryQuestion,
}: {
  retryAudio: Blob | null;
  retryQuestion: string | null;
}): RetryTarget {
  if (retryAudio !== null) {
    return { kind: "audio", audio: retryAudio };
  }

  if (retryQuestion !== null) {
    return { kind: "question", question: retryQuestion };
  }

  return null;
}

export function canSubmitAsk({ phase, question }: { phase: PanelPhase; question: string }): boolean {
  if (isBusyPhase(phase)) {
    return false;
  }

  return resolveAskInput(question).ok;
}

export function shouldShowRetry({
  phase,
  retryQuestion,
  retryAudio,
}: {
  phase: PanelPhase;
  retryQuestion: string | null;
  retryAudio: Blob | null;
}): boolean {
  return !isBusyPhase(phase) && (retryQuestion !== null || retryAudio !== null);
}

export interface TranscribeHttpInput {
  status: number;
  ok: boolean;
  isJson: boolean;
  payload: unknown;
}

export type TranscribeHttpResult = { ok: true; text: string } | { ok: false; message: string; preserveAudio: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function resolveTranscribeHttpResult({
  status,
  ok,
  isJson,
  payload,
}: TranscribeHttpInput): TranscribeHttpResult {
  if (!ok) {
    return {
      ok: false,
      message: readApiError(payload) ?? AI_TRANSCRIBE_FAILED_MESSAGE,
      preserveAudio: status === 429 || status >= 500,
    };
  }

  if (!isJson || !isRecord(payload) || typeof payload.text !== "string") {
    return { ok: false, message: AI_TRANSCRIBE_FAILED_MESSAGE, preserveAudio: true };
  }

  const parsed = resolveAskInput(payload.text);

  if (!parsed.ok) {
    return { ok: false, message: AI_TRANSCRIBE_FAILED_MESSAGE, preserveAudio: true };
  }

  return { ok: true, text: parsed.question };
}

export function transcribeStartTransition(): AskPanelTransition {
  return { phase: "transcribing", error: null, retryQuestion: null, retryAudio: null };
}

export function transcribeValidationFailedTransition(message: string): AskPanelTransition {
  return { phase: "idle", error: message, retryAudio: null };
}

export function transcribeSucceededTransition(text: string): AskPanelTransition {
  return {
    phase: "idle",
    question: text,
    error: null,
    statusMessage: null,
    retryQuestion: null,
    retryAudio: null,
  };
}

export function transcribeFailedTransition(message: string, audio: Blob | null): AskPanelTransition {
  return { phase: "idle", error: message, retryAudio: audio };
}
