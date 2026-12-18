export const REVIEW_ERROR_CODES = [
  "config_error",
  "invalid_input",
  "timeout",
  "rate_limited",
  "unavailable",
  "invalid_response",
  "validation_error",
  "io_error",
  "unknown",
] as const;

export type ReviewErrorCode = (typeof REVIEW_ERROR_CODES)[number];

export const REVIEW_ERROR_DETAILS = [
  "missing_api_key",
  "missing_diff",
  "empty_diff",
  "invalid_arguments",
  "file_read_failed",
  "file_write_failed",
  "invalid_result",
] as const;

export type ReviewErrorDetail = (typeof REVIEW_ERROR_DETAILS)[number];

const REVIEW_ERROR_DETAIL_SET: ReadonlySet<string> = new Set<string>(REVIEW_ERROR_DETAILS);

export class ReviewError extends Error {
  readonly code: ReviewErrorCode;
  readonly detail?: ReviewErrorDetail;

  constructor(code: ReviewErrorCode, detail?: ReviewErrorDetail) {
    super(detail ? `${code} (${detail})` : code);
    this.name = "ReviewError";
    this.code = code;
    this.detail = detail;
  }
}

const TIMEOUT_ERROR_NAMES: ReadonlySet<string> = new Set(["AbortError", "TimeoutError"]);
const TIMEOUT_ERROR_CODES: ReadonlySet<string> = new Set([
  "ETIMEDOUT",
  "ESOCKETTIMEDOUT",
  "ABORT_ERR",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);
const VALIDATION_ERROR_NAMES: ReadonlySet<string> = new Set(["ZodError", "AI_TypeValidationError"]);
const INVALID_RESPONSE_ERROR_NAMES: ReadonlySet<string> = new Set([
  "AI_JSONParseError",
  "AI_NoObjectGeneratedError",
  "AI_NoOutputGeneratedError",
  "AI_NoContentGeneratedError",
  "AI_EmptyResponseBodyError",
  "AI_InvalidResponseDataError",
]);
const CONFIG_ERROR_NAMES: ReadonlySet<string> = new Set([
  "AI_LoadAPIKeyError",
  "AI_LoadSettingError",
  "AI_NoSuchModelError",
]);
const INVALID_INPUT_ERROR_NAMES: ReadonlySet<string> = new Set(["AI_InvalidArgumentError", "AI_InvalidPromptError"]);
const NETWORK_ERROR_CODES: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "UND_ERR_SOCKET",
  "UND_ERR_CLOSED",
  "UND_ERR_DESTROYED",
]);
const IO_ERROR_CODES: ReadonlySet<string> = new Set([
  "EACCES",
  "EAGAIN",
  "EBADF",
  "EBUSY",
  "EDQUOT",
  "EEXIST",
  "EFBIG",
  "EINVAL",
  "EIO",
  "EISDIR",
  "ELOOP",
  "EMFILE",
  "ENAMETOOLONG",
  "ENFILE",
  "ENOENT",
  "ENOMEM",
  "ENOSPC",
  "ENOTDIR",
  "ENOTEMPTY",
  "EPERM",
  "EROFS",
  "ESPIPE",
  "EXDEV",
]);

function readField(error: unknown, field: string): unknown {
  if (typeof error !== "object" || error === null) return undefined;
  return (error as Record<string, unknown>)[field];
}

function readStringField(error: unknown, field: string): string | undefined {
  const value = readField(error, field);
  return typeof value === "string" ? value : undefined;
}

function readNumberField(error: unknown, field: string): number | undefined {
  const value = readField(error, field);
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function classifyStatusCode(statusCode: number): ReviewErrorCode | undefined {
  if (statusCode === 429) return "rate_limited";
  if (statusCode === 401 || statusCode === 402 || statusCode === 403 || statusCode === 404) return "config_error";
  if (statusCode === 408) return "timeout";
  if (statusCode === 400 || statusCode === 422) return "invalid_input";
  if (statusCode >= 500 && statusCode <= 599) return "unavailable";
  return undefined;
}

export function classifyReviewError(error: unknown): ReviewErrorCode {
  if (error instanceof ReviewError) return error.code;

  const name = readStringField(error, "name");
  const code = readStringField(error, "code");
  const statusCode = readNumberField(error, "statusCode");

  if (statusCode !== undefined) {
    const byStatus = classifyStatusCode(statusCode);
    if (byStatus) return byStatus;
  }

  const hasTimeoutName = name !== undefined && TIMEOUT_ERROR_NAMES.has(name);
  const hasTimeoutCode = code !== undefined && TIMEOUT_ERROR_CODES.has(code);
  if (hasTimeoutName || hasTimeoutCode) return "timeout";
  if (name !== undefined && VALIDATION_ERROR_NAMES.has(name)) return "validation_error";
  if (name !== undefined && INVALID_RESPONSE_ERROR_NAMES.has(name)) return "invalid_response";
  if (name !== undefined && INVALID_INPUT_ERROR_NAMES.has(name)) return "invalid_input";
  if (name !== undefined && CONFIG_ERROR_NAMES.has(name)) return "config_error";
  if (name === "AI_RetryError") {
    const lastErrorCode = classifyReviewError(readField(error, "lastError"));
    return lastErrorCode === "unknown" ? "unavailable" : lastErrorCode;
  }
  if (name === "AI_APICallError") return "unavailable";
  if (code !== undefined && NETWORK_ERROR_CODES.has(code)) return "unavailable";
  if (code !== undefined && IO_ERROR_CODES.has(code)) return "io_error";

  return "unknown";
}

function isReviewErrorDetail(value: unknown): value is ReviewErrorDetail {
  return typeof value === "string" && REVIEW_ERROR_DETAIL_SET.has(value);
}

export function formatReviewError(error: unknown): string {
  const code = classifyReviewError(error);
  const detail = error instanceof ReviewError && isReviewErrorDetail(error.detail) ? error.detail : undefined;
  return detail ? `code=${code} detail=${detail}` : `code=${code}`;
}
