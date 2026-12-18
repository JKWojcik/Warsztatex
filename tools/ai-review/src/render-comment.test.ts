import assert from "node:assert/strict";
import test from "node:test";
import { MAX_COMMENT_CHARS, renderReviewComment } from "./render-comment";
import { validateReviewResult, type ReviewResult } from "./review-schema";

const sampleResult: ReviewResult = {
  criteria: {
    implementationCorrectness: {
      score: 3,
      rationale: "Brak null-check po createClient().",
    },
    idiomaticity: {
      score: 4,
      rationale: "Kod używa aliasu @/lib/supabase, ale omija request Logger.",
    },
    complexity: {
      score: 7,
      rationale: "Diff jest mały i skupiony.",
    },
    testRiskCoverage: {
      score: 2,
      rationale: "Brak testów dla odczytu PII i mutacji telefonu.",
    },
    documentation: {
      score: 2,
      rationale: "Brak opisu kontraktu błędów i logowanie pełnego rekordu.",
    },
    securitySafety: {
      score: 3,
      rationale: "console.log wypisuje PII klienta.",
    },
  },
  verdict: "fail",
  summary: "**Werdykt: fail**\n\nUsunąć PII z logów i dodać null-check.",
};

test("renderReviewComment renders verdict, criteria table, rationale and summary", () => {
  const comment = renderReviewComment(sampleResult, {
    model: "z-ai/glm-5.3:free",
    usage: { inputTokens: 100, outputTokens: 200, totalTokens: 300, costUsd: 0 },
    durationMs: 1234,
  });

  assert.match(comment, /## AI Code Review — FAIL/);
  assert.match(comment, /\*\*Werdykt:\*\* FAIL/);
  assert.match(comment, /\| Poprawność implementacji \| 3\/10 \|/);
  assert.match(comment, /\| Bezpieczeństwo, RLS i PII \| 3\/10 \|/);
  assert.match(comment, /- \*\*Poprawność implementacji \(3\/10\):\*\* Brak null-check po createClient\(\)\./);
  assert.match(comment, /### Podsumowanie\n\n\*\*Werdykt: fail\*\*/);
  assert.match(comment, /_Model: `z-ai\/glm-5\.3:free` · Tokeny: 100\+200 · Koszt: \$0\.000000 · Czas: 1\.2 s_/);
});

test("renderReviewComment normalizes multiline rationales", () => {
  const result = structuredClone(sampleResult);
  result.criteria.complexity.rationale = "Linia 1\n\nLinia 2";
  const comment = renderReviewComment(result);
  assert.match(comment, /- \*\*Prostota i czytelność \(7\/10\):\*\* Linia 1 Linia 2/);
});

test("renderReviewComment caps oversized comments and preserves header and footer", () => {
  const huge = structuredClone(sampleResult);
  huge.summary = "X".repeat(MAX_COMMENT_CHARS + 5000);
  const comment = renderReviewComment(huge, {
    model: "z-ai/glm-5.3:free",
    usage: { inputTokens: 100, outputTokens: 200, totalTokens: 300, costUsd: 0 },
    durationMs: 1234,
  });
  assert.ok(comment.length <= MAX_COMMENT_CHARS);
  assert.match(comment, /## AI Code Review — FAIL/);
  assert.match(comment, /Komentarz obcięty do limitu GitHuba/);
  assert.match(comment, /_Model: `z-ai\/glm-5\.3:free` · Tokeny: 100\+200 · Koszt: \$0\.000000 · Czas: 1\.2 s_/);
});

test("validateReviewResult rejects out-of-range and fractional scores", () => {
  const tooHigh = structuredClone(sampleResult);
  tooHigh.criteria.securitySafety.score = 11;
  assert.throws(() => validateReviewResult(tooHigh), /Invalid score for securitySafety/);

  const fractional = structuredClone(sampleResult);
  fractional.criteria.securitySafety.score = 2.5;
  assert.throws(() => validateReviewResult(fractional), /Invalid score for securitySafety/);
});

test("validateReviewResult rejects empty rationale and summary", () => {
  const emptyRationale = structuredClone(sampleResult);
  emptyRationale.criteria.complexity.rationale = "   ";
  assert.throws(() => validateReviewResult(emptyRationale), /Missing rationale for complexity/);

  const emptySummary = structuredClone(sampleResult);
  emptySummary.summary = "";
  assert.throws(() => validateReviewResult(emptySummary), /Missing review summary/);
});

test("validateReviewResult returns the valid result", () => {
  assert.equal(validateReviewResult(sampleResult), sampleResult);
});
