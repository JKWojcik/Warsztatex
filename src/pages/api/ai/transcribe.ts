import type { APIRoute } from "astro";
import {
  AI_OPERATION_BUDGET_MS,
  AI_QUESTION_MAX_LENGTH,
  AI_STT_TIMEOUT_MS,
  AI_TRANSCRIBE_MAX_BODY_BYTES,
} from "@/lib/ai/config";
import { aiEnv } from "@/lib/ai/env";
import { transcribeAudio, type TranscribeAudioRequest } from "@/lib/ai/groq";
import {
  AI_AUDIO_INVALID_MESSAGE,
  AI_AUDIO_TOO_LARGE_MESSAGE,
  AI_NOT_LOGGED_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  AI_TRANSCRIBE_RATE_LIMITED_MESSAGE,
  AI_TRANSCRIBE_TIMEOUT_MESSAGE,
  AI_TRANSCRIBE_TOO_LONG_MESSAGE,
} from "@/lib/ai/messages";
import type { ProviderResult } from "@/lib/ai/types";
import { cloneRequestWithinLimit, exceedsContentLength, validateAudioUpload } from "@/lib/ai/validation";
import { getRequestLogger, withOperation } from "@/lib/observability";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

interface AudioUpload {
  audio: Blob;
  filename?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function readAudioUpload(value: unknown): AudioUpload | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  if (
    typeof candidate.size !== "number" ||
    typeof candidate.type !== "string" ||
    (typeof candidate.arrayBuffer !== "function" && typeof candidate.text !== "function")
  ) {
    return null;
  }

  const name = candidate.name;
  const filename = typeof name === "string" && name.length > 0 ? name : undefined;

  return { audio: value as Blob, filename };
}

type TranscribeOutcome = ProviderResult<{ text: string }> | { ok: false; error: { code: "internal" } };

async function transcribeSafely(request: TranscribeAudioRequest): Promise<TranscribeOutcome> {
  try {
    return await transcribeAudio(request);
  } catch {
    return { ok: false, error: { code: "internal" } };
  }
}

export const POST: APIRoute = async (context) => {
  if (!context.locals.user) {
    return jsonResponse({ error: AI_NOT_LOGGED_MESSAGE }, 401);
  }

  if (exceedsContentLength(context.request.headers, AI_TRANSCRIBE_MAX_BODY_BYTES)) {
    return jsonResponse({ error: AI_AUDIO_TOO_LARGE_MESSAGE }, 413);
  }

  const boundedRequest = await cloneRequestWithinLimit(context.request, AI_TRANSCRIBE_MAX_BODY_BYTES);

  if (!boundedRequest) {
    return jsonResponse({ error: AI_AUDIO_TOO_LARGE_MESSAGE }, 413);
  }

  let form: FormData;

  try {
    form = await boundedRequest.formData();
  } catch {
    return jsonResponse({ error: AI_AUDIO_INVALID_MESSAGE }, 400);
  }

  const upload = readAudioUpload(form.get("audio"));

  if (!upload) {
    return jsonResponse({ error: AI_AUDIO_INVALID_MESSAGE }, 400);
  }

  const validation = validateAudioUpload({ size: upload.audio.size, type: upload.audio.type });

  if (!validation.ok) {
    return jsonResponse({ error: validation.message }, validation.status);
  }

  const logger = getRequestLogger(context.locals);
  const outcome = await withOperation(logger, { name: "ai.transcribe", budgetMs: AI_OPERATION_BUDGET_MS }, async () => {
    const transcript = await transcribeSafely({
      apiKey: aiEnv.groqApiKey,
      model: aiEnv.groqSttModel,
      audio: upload.audio,
      filename: upload.filename,
      timeoutMs: AI_STT_TIMEOUT_MS,
    });

    if (!transcript.ok) {
      const code = transcript.error.code;

      if (code === "internal") {
        logger.error("ai.transcribe_failed", {
          operation: "ai.transcribe",
          provider: "internal",
          errorCode: "internal",
        });
        return { status: 500 as const, body: { error: AI_TRANSCRIBE_FAILED_MESSAGE } };
      }

      if (code === "rate_limited") {
        logger.warn("ai.transcribe_rate_limited", {
          operation: "ai.transcribe",
          provider: "groq",
          errorCode: code,
        });
        return { status: 429 as const, body: { error: AI_TRANSCRIBE_RATE_LIMITED_MESSAGE } };
      }

      if (code === "timeout") {
        logger.warn("ai.transcribe_timeout", {
          operation: "ai.transcribe",
          provider: "groq",
          errorCode: "timeout",
        });
        return { status: 504 as const, body: { error: AI_TRANSCRIBE_TIMEOUT_MESSAGE } };
      }

      logger.error("ai.transcribe_failed", {
        operation: "ai.transcribe",
        provider: "groq",
        errorCode: code,
      });
      return { status: 502 as const, body: { error: AI_TRANSCRIBE_FAILED_MESSAGE } };
    }

    const text = transcript.value.text;

    if (text.length > AI_QUESTION_MAX_LENGTH) {
      return { status: 400 as const, body: { error: AI_TRANSCRIBE_TOO_LONG_MESSAGE } };
    }

    return { status: 200 as const, body: { text } };
  });

  return jsonResponse(outcome.body, outcome.status);
};
