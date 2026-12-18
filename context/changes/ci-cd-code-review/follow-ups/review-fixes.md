# Review follow-ups — ci-cd-code-review

Review report: `context/changes/ci-cd-code-review/reviews/impl-review.md`
Triage date: 2026-12-18

## Applied in triage (uncommitted at review time)

- F1 — `maxRetries: 0` on `ToolLoopAgent` so one CLI run makes at most one provider request.
- F2 — kept plain `z.number()`/`z.string()` + `validateReviewResult`; rule documented in `tools/ai-review/CRITERIA.md`.
- F3 — `persist-credentials: false` added to checkout step.
- F4 — `timeout: 240_000` added to `reviewer.generate`.
- F5 — workflow-level `concurrency` with cancel-in-progress keyed by PR number / run id.
- F6 — `MAX_COMMENT_CHARS = 60_000` cap with truncation marker and test.
- F7 — `AI_NoOutputGeneratedError` + 402/404 classification, `response.output` getter wrapped, tests.
- F9 — workflow step `Validate review tool` (`npm test` + `npm run typecheck`) before running the agent.
- F10 — README/AGENTS wording aligned (truncated flag, root lint vs tests/typecheck, workflow validation step).

## Pending follow-ups

- F2: add `javascript` assertions for integer scores 1–10 and non-empty rationale/summary in `code-review-evals` promptfoo tests.
- F8 (skipped): accepted residual prompt-injection risk (advisory review, `tools: {}`, no secret in prompt, fork PRs fail closed); revisit only if the verdict becomes a merge gate.
- F9: add unit tests for pure helpers (`truncateDiff`, `buildReviewPrompt`, `extractOpenRouterCost`, CLI argument/IO paths); current tests cover renderer and error classification.
- F3 (future hardening): consider running the review tool from a trusted base-branch copy instead of PR code; current same-repo trust boundary is documented as accepted MVP risk.
