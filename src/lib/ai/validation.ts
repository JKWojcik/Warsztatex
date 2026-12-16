import { AI_ANSWER_MAX_LENGTH, AI_AUDIO_MAX_BYTES, AI_AUDIO_MIME_TYPES, AI_QUESTION_MAX_LENGTH } from "@/lib/ai/config";
import { AI_AUDIO_INVALID_MESSAGE, AI_AUDIO_TOO_LARGE_MESSAGE } from "@/lib/ai/messages";
import type { AiAskResult, AiSource } from "@/lib/ai/types";

const AI_SOURCES_MAX = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readUnknownArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? (value as unknown[]) : null;
}

function readRequiredString(record: Record<string, unknown>, field: string): string | null {
  const value = record[field];

  return typeof value === "string" && value.length > 0 ? value : null;
}

function isValidSourceHref(type: "service" | "vehicle" | "client", href: string): boolean {
  if (href.length === 0 || /\s/.test(href)) {
    return false;
  }

  const prefix = type === "client" ? "/clients/" : "/vehicles/";

  return href.startsWith(prefix) && href.length > prefix.length;
}

function parseSource(raw: unknown): AiSource | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (raw.type === "service") {
    const id = readRequiredString(raw, "id");
    const serviceDate = readRequiredString(raw, "serviceDate");
    const description = readRequiredString(raw, "description");
    const vehicleId = readRequiredString(raw, "vehicleId");
    const vehicleLabel = readRequiredString(raw, "vehicleLabel");
    const href = readRequiredString(raw, "href");

    if (
      id === null ||
      serviceDate === null ||
      description === null ||
      vehicleId === null ||
      vehicleLabel === null ||
      href === null ||
      !isValidSourceHref("service", href)
    ) {
      return null;
    }

    return { type: "service", id, serviceDate, description, vehicleId, vehicleLabel, href };
  }

  if (raw.type === "vehicle") {
    const id = readRequiredString(raw, "id");
    const make = readRequiredString(raw, "make");
    const model = readRequiredString(raw, "model");
    const registrationNumber = readRequiredString(raw, "registrationNumber");
    const ownerName = readRequiredString(raw, "ownerName");
    const href = readRequiredString(raw, "href");

    if (
      id === null ||
      make === null ||
      model === null ||
      registrationNumber === null ||
      ownerName === null ||
      href === null ||
      !isValidSourceHref("vehicle", href)
    ) {
      return null;
    }

    return { type: "vehicle", id, make, model, registrationNumber, ownerName, href };
  }

  if (raw.type === "client") {
    const id = readRequiredString(raw, "id");
    const fullName = readRequiredString(raw, "fullName");
    const phone = readRequiredString(raw, "phone");
    const href = readRequiredString(raw, "href");

    if (id === null || fullName === null || phone === null || href === null || !isValidSourceHref("client", href)) {
      return null;
    }

    return { type: "client", id, fullName, phone, href };
  }

  return null;
}

export function parseAskPayload(raw: unknown): { ok: true; question: string } | { ok: false } {
  if (!isRecord(raw)) {
    return { ok: false };
  }

  const questionValue = raw.question;

  if (typeof questionValue !== "string") {
    return { ok: false };
  }

  const question = questionValue.trim();

  if (question.length === 0 || question.length > AI_QUESTION_MAX_LENGTH) {
    return { ok: false };
  }

  return { ok: true, question };
}

export function parseAskResponse(raw: unknown): AiAskResult | null {
  if (!isRecord(raw)) {
    return null;
  }

  const answerValue = raw.answer;

  if (typeof answerValue !== "string") {
    return null;
  }

  const answer = answerValue.trim();

  if (answer.length === 0 || answer.length > AI_ANSWER_MAX_LENGTH) {
    return null;
  }

  const rawSources = readUnknownArray(raw.sources);

  if (rawSources === null || rawSources.length > AI_SOURCES_MAX) {
    return null;
  }

  const sources: AiSource[] = [];

  for (const rawSource of rawSources) {
    const source = parseSource(rawSource);

    if (source === null) {
      return null;
    }

    sources.push(source);
  }

  const limited = raw.limited;

  if (typeof limited !== "boolean") {
    return null;
  }

  return { answer, sources, limited };
}

export function readApiError(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }

  const errorValue = payload.error;

  if (typeof errorValue !== "string") {
    return null;
  }

  const error = errorValue.trim();

  return error.length > 0 ? error : null;
}

export function isSupportedAudioMimeType(type: string): boolean {
  const baseType = type.split(";")[0].trim().toLowerCase();

  return AI_AUDIO_MIME_TYPES.includes(baseType);
}

export function validateAudioUpload(
  file: { size: number; type: string } | null | undefined,
): { ok: true } | { ok: false; status: 400 | 413; message: string } {
  if (!file || !Number.isFinite(file.size) || file.size <= 0 || !isSupportedAudioMimeType(file.type)) {
    return { ok: false, status: 400, message: AI_AUDIO_INVALID_MESSAGE };
  }

  if (file.size > AI_AUDIO_MAX_BYTES) {
    return { ok: false, status: 413, message: AI_AUDIO_TOO_LARGE_MESSAGE };
  }

  return { ok: true };
}

export function exceedsContentLength(headers: Headers, maxBytes: number): boolean {
  const raw = headers.get("content-length");

  if (raw === null) {
    return false;
  }

  const length = Number(raw);

  return Number.isFinite(length) && length > maxBytes;
}

export async function cloneRequestWithinLimit(request: Request, maxBytes: number): Promise<Request | null> {
  if (!request.body) {
    return request;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }

      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new Request(request.url, { method: request.method, headers: request.headers, body });
}
