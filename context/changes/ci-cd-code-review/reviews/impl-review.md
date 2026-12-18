<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: AI Code Review CI/CD Workflow Implementation Plan

- **Plan**: `context/changes/ci-cd-code-review/plan.md`
- **Scope**: Phases 1–3 of 4 (completed phases; Phase 4 pending manual evidence)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 6 observations
- **Success criteria (phases 1–3)**: Automated gates PASS (tool tests 16/16, tool typecheck, root lint, Prettier YAML + README/AGENTS); manual items 2.3 and 3.2 marked `[x]` with matching workflow/docs evidence in the diff.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Findings

### F1 — AI SDK default retries contradict the 1-call free-tier budget

- **Severity**: WARNING
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/review.ts:148-158`
- **Detail**: `ToolLoopAgent` does not set `maxRetries`; AI SDK 7 defaults to 2 retries, so retryable provider failures (429, 5xx, network) can cause up to 3 OpenRouter calls per run. `README.md:406` promises 1 call per PR without retries and the free-tier budget is 50 requests/day; `review-errors.ts:146-149` handling `AI_RetryError` confirms the retry path exists.
- **Fix**: Set `maxRetries: 0` on `ToolLoopAgent`/`generate` (verify the exact AI SDK 7 property) so one CLI run makes at most one provider request; keep the error classification as defense.
- **Decision**: FIXED — added `maxRetries: 0` to `ToolLoopAgent` in `tools/ai-review/src/review.ts`.

### F2 — Zod schema does not encode integer 1–10 or non-empty constraints

- **Severity**: WARNING
- **Impact**: MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/review-schema.ts:4-8`, `tools/ai-review/src/review-schema.ts:55-59`
- **Detail**: `ReviewCriterion.score` is plain `z.number()` and `rationale`/`summary` are plain `z.string()`. The JSON schema sent via `Output.object` therefore allows fractional/out-of-range scores and empty strings; `validateReviewResult` rejects them only after the provider call, producing `validation_error` and no comment/artifact. `CRITERIA.md:8-9,15` documents the integer 1–10 and non-empty contract. Lesson M5L2 recommends plain `z.number()` for cross-provider structured-output compatibility.
- **Fix A**: Add `.int().min(1).max(10)` to `score` and `.trim().min(1)` to `rationale`/`summary`, keep `validateReviewResult` as defense-in-depth.
  - Strength: Enforces the contract in the structured-output schema before a provider call returns invalid data.
  - Tradeoff: Some OpenRouter free models may reject or ignore `integer`/`minimum`/`maximum` schema keywords; needs verification across the 3 promptfoo models.
  - Confidence: MED — AI SDK maps zod constraints to JSON schema, but free-model schema support was not tested here.
  - Blind spot: No live test of constrained schema on the chosen free models.
- **Fix B (Recommended)**: Keep plain `z.number()`/`z.string()` and post-call validation; document the rule and add model-output assertions in `code-review-evals` promptfoo tests.
  - Strength: Stays aligned with the M5L2 compatibility guidance.
  - Tradeoff: Invalid model output still fails after consuming a call and yields no comment/artifact.
  - Confidence: HIGH — current behavior is implemented and covered by `validateReviewResult` tests.
  - Blind spot: None significant.
- **Decision**: FIXED via Fix B — kept plain zod schema (runtime validation remains); documented the rule in `tools/ai-review/CRITERIA.md`; integer/range `javascript` assertions to be added in `code-review-evals` promptfoo tests.

### F3 — PR-controlled tool runs with secret and checkout-persisted write token

- **Severity**: WARNING
- **Impact**: MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: `.github/workflows/ai-review.yml:27-37`, `.github/workflows/ai-review.yml:44-50`
- **Detail**: `actions/checkout` leaves `persist-credentials: true` by default, storing the token in git config while `npm ci` and `npm run review` execute PR-controlled code with `OPENROUTER_API_KEY` and `pull-requests: write`. The same-repo trust boundary is an accepted MVP risk (`plan-brief.md:55`), and fork PRs fail closed because the secret is empty.
- **Fix**: Add `persist-credentials: false` to the checkout step (public repo fetch still works; no git push is needed) and keep the review advisory. Base-branch execution of the trusted tool remains a larger follow-up outside this plan's approved trust model.
  - Strength: Removes the persisted token from `.git/config` before PR-controlled install/run steps.
  - Tradeoff: None significant for this read-only checkout/fetch flow.
  - Confidence: HIGH — workflow uses `git fetch`/`git diff` only and never pushes.
  - Blind spot: Does not remove the accepted same-repo PR code execution risk with `OPENROUTER_API_KEY`.
- **Decision**: FIXED — added `persist-credentials: false` to the checkout step; same-repo trust boundary remains accepted MVP risk.

### F4 — No per-request timeout inside the CLI

- **Severity**: WARNING
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/review.ts:160-165`
- **Detail**: `reviewer.generate` has no timeout/abort signal; only the 15-minute job timeout bounds execution. A stalled provider connection burns up to 15 minutes and ends as a runner cancellation instead of the classified `timeout` path (`review-errors.ts:41-49`, `:139-141`).
- **Fix**: Pass the AI SDK timeout option or `AbortSignal.timeout(...)` sized below the job timeout (e.g. 240 s) to `reviewer.generate`; `classifyReviewError` already maps `AbortError`/`TimeoutError` to `timeout`.
- **Decision**: FIXED — added `timeout` to `reviewer.generate`; initially 240 s, raised to 600 s after the live full-PR run hit the 240 s abort on `openrouter/free` (see `follow-ups/review-fixes.md`).

### F5 — No concurrency group for repeated PR pushes

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `.github/workflows/ai-review.yml:22-25`
- **Detail**: Without `concurrency`, multiple pushes to one PR can start parallel/queued review runs, each spending free-tier quota and potentially posting duplicate/stale comments.
- **Fix**: Add `concurrency: { group: ai-review-${{ github.event.pull_request.number || github.run_id }}, cancel-in-progress: true }`.
- **Decision**: FIXED — added workflow-level `concurrency` with cancel-in-progress keyed by PR number (dispatch keyed by run id).

### F6 — PR comment size is unbounded

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/render-comment.ts:53`, `tools/ai-review/src/render-comment.ts:65-68`, `.github/workflows/ai-review.yml:65`
- **Detail**: GitHub rejects PR comments over 65,536 characters. Long model summaries/rationales make `gh pr comment --body-file` fail after the artifact has been uploaded, so the result is preserved but no PR comment is posted.
- **Fix**: Cap/truncate rendered comment to a safe limit with an explicit truncation marker before writing `comment.md`.
- **Decision**: FIXED — added `MAX_COMMENT_CHARS = 60_000` cap with truncation marker and test in `render-comment.test.ts`.

### F7 — Error classification gaps around output access and status codes

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/review-errors.ts:51-57`, `tools/ai-review/src/review-errors.ts:118-125`, `tools/ai-review/src/review.ts:167`
- **Detail**: `response.output` is read outside `runProviderCall`; an `AI_NoOutputGeneratedError` thrown by the getter is absent from `INVALID_RESPONSE_ERROR_NAMES` and reports `code=unknown`. Status 404/402 fall through to `AI_APICallError` → `unavailable` instead of `config_error`.
- **Fix**: Add `AI_NoOutputGeneratedError` to invalid-response handling, wrap output access in the classifier, and map 402/404 to `config_error` (or document intentional `unavailable` behavior).
- **Decision**: FIXED — added `AI_NoOutputGeneratedError` + 402/404 mapping, wrapped `response.output` getter access in classification, added tests.

### F8 — Prompt-injection boundaries are not escaped

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/src/review.ts:67-81`, `tools/ai-review/src/review-schema.ts:75-89`, `tools/ai-review/src/render-comment.ts:53`
- **Detail**: Untrusted PR title/body/diff are interpolated into plain `<pr_title>`/`<pr_description>`/`<diff>` tags with no escaping; model output is posted as raw Markdown. Impact is bounded: the review is advisory, `tools: {}`, the API key is not in the prompt, and fork PRs do not receive the secret.
- **Fix**: Escape/collapse delimiter tokens or use an unambiguous boundary for untrusted sections; keep the verdict advisory and never use it as a merge gate without hardening.
- **Decision**: SKIPPED — accepted residual risk; review stays advisory (`tools: {}`, no secret in prompt, fork PRs fail closed).

### F9 — Review tool tests and typecheck are not run in CI

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `tools/ai-review/package.json:12`, `.github/workflows/ai-review.yml:35-50`, `AGENTS.md:51`
- **Detail**: Root `ci.yml` is intentionally untouched, and `ai-review.yml` only runs `npm ci` and `npm run review`; the isolated package's tests/typecheck run only manually or in local gates. Pure helpers (`truncateDiff`, `buildReviewPrompt`, `extractOpenRouterCost`, CLI argument/IO paths) have no unit tests.
- **Fix**: Add a lightweight `npm --prefix tools/ai-review test` / `run typecheck` step before the review step (or a separate job) and cover pure helpers in follow-up tests.
- **Decision**: FIXED — added `Validate review tool` step (`npm test` + `npm run typecheck`) in `.github/workflows/ai-review.yml`; pure-helper coverage remains a follow-up.

### F10 — Minor docs wording and lint-isolation mismatch

- **Severity**: OBSERVATION
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: `tools/ai-review/src/cli.ts:151-153`, `README.md:404`, `README.md:408`, `AGENTS.md:51`
- **Detail**: The metrics line also reports `truncated` beyond the fields listed in README; root `npm run lint` does lint/format `tools/ai-review/**/*.ts` (non-typechecked via `eslint.config.js:97-113`) even though README/AGENTS say root `verify` does not run the tool (tests/typecheck indeed are not run).
- **Fix**: Align README/AGENTS wording (clarify root lint covers syntax/Prettier while tests/typecheck require `npm --prefix tools/ai-review ...`) and mention `truncated` or drop it from the docs list.
- **Decision**: FIXED — aligned README.md and AGENTS.md wording (truncated flag, root lint vs tests/typecheck, workflow validation step).
