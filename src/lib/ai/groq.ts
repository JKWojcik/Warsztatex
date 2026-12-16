import { AI_STT_TIMEOUT_MS } from "@/lib/ai/config";
import type { ProviderErrorCode, ProviderResult } from "@/lib/ai/types";

const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const DEFAULT_AUDIO_FILENAME = "pytanie.webm";

export interface TranscribeAudioRequest {
  apiKey: string;
  model: string;
  audio: Blob;
  filename?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAbortError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}

function fail(code: ProviderErrorCode): { ok: false; error: { code: ProviderErrorCode } } {
  return { ok: false, error: { code } };
}

function createAbortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function buildFormData(request: TranscribeAudioRequest): FormData {
  const formData = new FormData();

  formData.append("model", request.model);
  formData.append("file", request.audio, request.filename ?? DEFAULT_AUDIO_FILENAME);
  formData.append("language", "pl");
  formData.append("response_format", "json");

  return formData;
}

export async function transcribeAudio(request: TranscribeAudioRequest): Promise<ProviderResult<{ text: string }>> {
  const fetchImpl = request.fetchImpl ?? fetch;
  const timeoutMs = request.timeoutMs ?? AI_STT_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(createAbortError());
      }, timeoutMs);
    });

    const response = await Promise.race([
      fetchImpl(GROQ_TRANSCRIPTION_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${request.apiKey}`,
        },
        body: buildFormData(request),
        signal: controller.signal,
      }),
      timeout,
    ]);

    if (!response.ok) {
      await response.body?.cancel();
      return fail(response.status === 429 ? "rate_limited" : "unavailable");
    }

    let payload: unknown;

    try {
      payload = await response.json();
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        return fail("timeout");
      }

      return fail("unavailable");
    }

    if (!isRecord(payload) || typeof payload.text !== "string") {
      return fail("invalid_response");
    }

    const text = payload.text.trim();

    if (text.length === 0) {
      return fail("invalid_response");
    }

    return { ok: true, value: { text } };
  } catch (error) {
    return fail(isAbortError(error) || controller.signal.aborted ? "timeout" : "unavailable");
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
