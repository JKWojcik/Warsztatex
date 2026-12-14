export type LogValue = string | number | boolean | null;

export type LogFields = Record<string, LogValue | undefined>;

export interface RequestLogContext {
  requestId: string;
  cfRay?: string | null;
  userId?: string | null;
}

export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

export interface OperationOptions {
  name: string;
  budgetMs?: number;
  now?: () => number;
}

const SENSITIVE_KEY_EXACT = new Set(["body", "query", "key"]);

const SENSITIVE_KEY_PARTS = ["token", "password", "secret", "cookie", "authorization", "email", "session", "apikey"];

const MAX_STRING_LENGTH = 512;

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi;

type LogLevel = "info" | "warn" | "error";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[-_]/g, "");

  return SENSITIVE_KEY_EXACT.has(normalized) || SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part));
}

function redactString(value: string): string {
  return value
    .replace(EMAIL_PATTERN, "[redacted-email]")
    .replace(JWT_PATTERN, "[redacted-token]")
    .replace(BEARER_PATTERN, "Bearer [redacted-token]");
}

export function sanitizeFields(fields: LogFields): LogFields {
  const sanitized: LogFields = {};

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || isSensitiveKey(key)) {
      continue;
    }

    if (typeof value === "string") {
      const redacted = redactString(value);
      sanitized[key] = redacted.length > MAX_STRING_LENGTH ? redacted.slice(0, MAX_STRING_LENGTH) : redacted;
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

export function createLogger(context: RequestLogContext): Logger {
  const baseFields = sanitizeFields({
    requestId: context.requestId,
    cfRay: context.cfRay ?? undefined,
    userId: context.userId ?? undefined,
  });

  function write(level: LogLevel, event: string, fields: LogFields = {}): void {
    const entry: LogFields = {
      ...sanitizeFields(fields),
      ts: new Date().toISOString(),
      level,
      event,
      ...baseFields,
    };
    const line = JSON.stringify(entry);

    if (level === "info") {
      console.info(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.error(line);
    }
  }

  return {
    info(event, fields) {
      write("info", event, fields);
    },
    warn(event, fields) {
      write("warn", event, fields);
    },
    error(event, fields) {
      write("error", event, fields);
    },
  };
}

function readErrorMetadata(error: unknown): LogFields {
  const metadata: LogFields = {};

  if (!isRecord(error)) {
    return metadata;
  }

  const code = error.code;
  const status = error.status;

  if (typeof code === "string" || typeof code === "number") {
    metadata.errorCode = code;
  }

  if (typeof status === "string" || typeof status === "number") {
    metadata.errorStatus = status;
  }

  return metadata;
}

export function serializeError(error: unknown): LogFields {
  if (error instanceof Error) {
    return {
      errorName: error.name,
      errorMessage: error.message,
      ...readErrorMetadata(error),
    };
  }

  if (isRecord(error)) {
    const name = error.name;
    const message = error.message;

    return {
      errorName: typeof name === "string" ? name : "Error",
      errorMessage: typeof message === "string" ? message : "Unknown error",
      ...readErrorMetadata(error),
    };
  }

  return {
    errorName: typeof error,
    errorMessage: String(error),
  };
}

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function elapsedMs(startedAt: number, now: number = performance.now()): number {
  return Math.round((now - startedAt) * 10) / 10;
}

export function finalizeResponse(
  response: Response,
  { requestId, durationMs }: { requestId: string; durationMs: number },
): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Request-Id", requestId);

  const existing = headers.get("Server-Timing");
  const metrics = existing
    ? existing
        .split(",")
        .map((metric) => metric.trim())
        .filter((metric) => metric.length > 0 && !/^app(?:;|$)/.test(metric))
    : [];
  metrics.push(`app;dur=${durationMs}`);
  headers.set("Server-Timing", metrics.join(", "));

  const body = response.status === 204 || response.status === 304 ? null : response.body;

  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

export function getRequestLogger(locals: { requestId?: string; logger?: Logger }): Logger {
  if (locals.logger) {
    return locals.logger;
  }

  return createLogger({ requestId: locals.requestId ?? newRequestId() });
}

export async function withOperation<T>(
  logger: Logger,
  options: OperationOptions,
  fn: () => T | Promise<T>,
): Promise<T> {
  const now = options.now ?? (() => performance.now());
  const startedAt = now();

  try {
    const result = await fn();
    const durationMs = elapsedMs(startedAt, now());
    const fields: LogFields = { operation: options.name, durationMs };

    if (options.budgetMs !== undefined && durationMs > options.budgetMs) {
      logger.warn("operation.slow", { ...fields, budgetMs: options.budgetMs });
    } else {
      logger.info("operation.completed", fields);
    }

    return result;
  } catch (error) {
    logger.error("operation.failed", {
      operation: options.name,
      durationMs: elapsedMs(startedAt, now()),
      ...serializeError(error),
    });
    throw error;
  }
}
