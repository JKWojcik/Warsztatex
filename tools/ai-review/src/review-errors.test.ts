import assert from "node:assert/strict";
import test from "node:test";
import { ReviewError, classifyReviewError, formatReviewError } from "./review-errors";

function errorWith(fields: Record<string, unknown>): Error {
  return Object.assign(new Error("raw provider message with MARKER"), fields);
}

test("classifyReviewError maps 429 to rate_limited", () => {
  assert.equal(classifyReviewError(errorWith({ name: "AI_APICallError", statusCode: 429 })), "rate_limited");
  assert.equal(classifyReviewError({ statusCode: 429 }), "rate_limited");
});

test("classifyReviewError maps 401/403 to config_error", () => {
  assert.equal(classifyReviewError(errorWith({ statusCode: 401 })), "config_error");
  assert.equal(classifyReviewError(errorWith({ statusCode: 403 })), "config_error");
});

test("classifyReviewError maps 5xx and network failures to unavailable", () => {
  assert.equal(classifyReviewError(errorWith({ statusCode: 500 })), "unavailable");
  assert.equal(classifyReviewError(errorWith({ statusCode: 503 })), "unavailable");
  assert.equal(classifyReviewError(errorWith({ code: "ECONNREFUSED" })), "unavailable");
  assert.equal(classifyReviewError(errorWith({ name: "AI_APICallError" })), "unavailable");
});

test("classifyReviewError maps timeouts to timeout", () => {
  assert.equal(classifyReviewError(errorWith({ name: "AbortError" })), "timeout");
  assert.equal(classifyReviewError(errorWith({ name: "TimeoutError" })), "timeout");
  assert.equal(classifyReviewError(errorWith({ code: "ETIMEDOUT" })), "timeout");
  assert.equal(classifyReviewError(errorWith({ statusCode: 408 })), "timeout");
});

test("classifyReviewError maps validation errors to validation_error", () => {
  assert.equal(classifyReviewError(errorWith({ name: "ZodError" })), "validation_error");
  assert.equal(classifyReviewError(errorWith({ name: "AI_TypeValidationError" })), "validation_error");
  assert.equal(classifyReviewError(new ReviewError("validation_error", "invalid_result")), "validation_error");
});

test("classifyReviewError maps missing output to invalid_response and 402/404 to config_error", () => {
  assert.equal(classifyReviewError(errorWith({ name: "AI_NoOutputGeneratedError" })), "invalid_response");
  assert.equal(classifyReviewError(errorWith({ statusCode: 402 })), "config_error");
  assert.equal(classifyReviewError(errorWith({ statusCode: 404 })), "config_error");
});

test("classifyReviewError maps IO errors to io_error", () => {
  assert.equal(classifyReviewError(errorWith({ code: "ENOENT" })), "io_error");
  assert.equal(classifyReviewError(errorWith({ code: "EACCES" })), "io_error");
});

test("classifyReviewError unwraps AI SDK retry errors using their last error", () => {
  const retryError = errorWith({
    name: "AI_RetryError",
    lastError: errorWith({ name: "AI_APICallError", statusCode: 429 }),
  });
  assert.equal(classifyReviewError(retryError), "rate_limited");
});

test("classifyReviewError falls back to unknown", () => {
  assert.equal(classifyReviewError(new Error("boom")), "unknown");
  assert.equal(classifyReviewError("boom"), "unknown");
  assert.equal(classifyReviewError(null), "unknown");
  assert.equal(classifyReviewError({ statusCode: 418 }), "unknown");
});

test("ReviewError exposes its closed code and optional detail", () => {
  const error = new ReviewError("config_error", "missing_api_key");
  assert.equal(error.code, "config_error");
  assert.equal(error.detail, "missing_api_key");
  assert.equal(classifyReviewError(error), "config_error");
  assert.equal(formatReviewError(error), "code=config_error detail=missing_api_key");
  assert.equal(formatReviewError(new ReviewError("timeout")), "code=timeout");
});

test("formatReviewError never leaks raw error messages, stacks, codes or keys", () => {
  const marker = "RAW_MARKER_DO_NOT_LEAK";
  const apiKey = "sk-or-v1-secret-key-value";
  const error = new Error(`provider response leaked ${marker} using ${apiKey}`);
  error.name = "AI_APICallError";
  Object.assign(error, { statusCode: 429, code: "RAW_CODE_DO_NOT_LEAK" });
  const formatted = formatReviewError(error);
  assert.equal(formatted, "code=rate_limited");
  assert.equal(formatted.includes(marker), false);
  assert.equal(formatted.includes(apiKey), false);
  assert.equal(formatted.includes("RAW_CODE_DO_NOT_LEAK"), false);
});

test("formatReviewError ignores details outside the closed set", () => {
  const error = new ReviewError("config_error", "missing_api_key");
  Object.defineProperty(error, "detail", { value: "RAW_DETAIL_MARKER" });
  const formatted = formatReviewError(error);
  assert.equal(formatted, "code=config_error");
  assert.equal(formatted.includes("RAW_DETAIL_MARKER"), false);
});
