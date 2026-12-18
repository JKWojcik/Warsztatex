import assert from "node:assert/strict";
import test from "node:test";
import type { ReviewRunResult } from "../src/review";
import type { ReviewResult } from "../src/review-schema";
import { toEvalError, toEvalResponse } from "./provider-response";

const sampleResult: ReviewResult = {
  criteria: {
    implementationCorrectness: { score: 8, rationale: "Poprawna implementacja z testem jednostkowym." },
    idiomaticity: { score: 9, rationale: "Zgodne z konwencjami repo i typami TypeScript." },
    complexity: { score: 9, rationale: "Prosta, czysta funkcja bez zbędnej abstrakcji." },
    testRiskCoverage: { score: 8, rationale: "Test obejmuje przypadek 9 cyfr i inne długości." },
    documentation: { score: 8, rationale: "Krótki komentarz JSDoc opisuje zachowanie." },
    securitySafety: { score: 10, rationale: "Brak logowania danych i brak operacji na sekretach." },
  },
  verdict: "pass",
  summary: "**Werdykt: pass** — czysta funkcja pomocnicza z testem jednostkowym.",
};

function makeRun(overrides: Partial<ReviewRunResult> = {}): ReviewRunResult {
  return {
    model: "openrouter/free",
    result: sampleResult,
    usage: {
      inputTokens: 1200,
      outputTokens: 340,
      totalTokens: 1540,
      costUsd: 0,
    },
    durationMs: 61234,
    truncated: false,
    originalDiffChars: 1024,
    ...overrides,
  };
}

test("toEvalResponse serializes the review result and forwards metrics", () => {
  const response = toEvalResponse(
    makeRun({ usage: { inputTokens: 1200, outputTokens: 340, totalTokens: 1540, costUsd: 0.00123 } }),
  );
  assert.deepEqual(JSON.parse(response.output), sampleResult);
  assert.deepEqual(response.tokenUsage, { total: 1540, prompt: 1200, completion: 340 });
  assert.equal(response.cost, 0.00123);
  assert.equal(response.latencyMs, 61234);
  assert.deepEqual(response.metadata, {
    model: "openrouter/free",
    verdict: "pass",
    truncated: false,
    originalDiffChars: 1024,
    costUsd: 0.00123,
  });
});

test("toEvalResponse maps null usage metrics to zero while keeping costUsd nullable", () => {
  const response = toEvalResponse(
    makeRun({ usage: { inputTokens: null, outputTokens: null, totalTokens: null, costUsd: null }, truncated: true }),
  );
  assert.deepEqual(response.tokenUsage, { total: 0, prompt: 0, completion: 0 });
  assert.equal(response.cost, 0);
  assert.equal(response.metadata.costUsd, null);
  assert.equal(response.metadata.truncated, true);
});

test("toEvalError returns only safe review error codes and optional latency", () => {
  const marker = "RAW_MARKER_DO_NOT_LEAK";
  const error = Object.assign(new Error(`provider response leaked ${marker}`), {
    name: "AI_APICallError",
    statusCode: 429,
  });
  assert.deepEqual(toEvalError(error), { error: "code=rate_limited" });
  assert.deepEqual(toEvalError(error, 321), { error: "code=rate_limited", latencyMs: 321 });
  assert.equal(JSON.stringify(toEvalError(error)).includes(marker), false);
});
