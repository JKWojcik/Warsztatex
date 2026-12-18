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

## Live-run fix (PR #3, run 50375995071)

- GitHub Actions prints step `env:` values in job logs; `PR_TITLE`/`PR_BODY` in the review step leaked the PR description into the log. Replaced env passing with `--title-file`/`--body-file`: workflow extracts title/body from `$GITHUB_EVENT_PATH` via `jq` into `$RUNNER_TEMP` files, CLI reads them (env fallback remains for local use).
- The first live run ended with `[ai-review] ERROR: code=rate_limited` from the free model before artifact/comment; retry after the metadata fix.
- Diagnosis: key is valid/free tier (2/50 used), but `z-ai/glm-5.3:free` and `google/gemma-4-31b-it:free` were temporarily rate-limited upstream on 2026-12-18; `openrouter/free` returned valid structured output locally (73.5 s, verdict fail). Default model switched to `openrouter/free` (override via `--model`/`OPENROUTER_MODEL`); README, requirements, plan, plan-brief and CLI help updated. Empty `OPENROUTER_MODEL` no longer overrides the default.
- Third live run (50378204570) on `openrouter/free` hit the 240 s CLI timeout (`code=timeout`) because the test PR diff is large (60k of 179k chars after truncation); timeout raised to 600 s (still under the 15 min job timeout) and the run was retried.
- Fourth live run (50382733141) succeeded: job `review` green (1m17s), safe metrics log (`openrouter/free`, verdict pass, scores 9/9/8/7/9/9, tokens 19301+2845, cost $0.000000, durationMs 59514, truncated=true), artifact `ai-review-result` with `review.json` + `comment.md`, PR #3 comment posted by github-actions. Logs contain no PR title/body markers or secrets.

## Pending follow-ups

- F2: add `javascript` assertions for integer scores 1–10 and non-empty rationale/summary in `code-review-evals` promptfoo tests.
- F8 (skipped): accepted residual prompt-injection risk (advisory review, `tools: {}`, no secret in prompt, fork PRs fail closed); revisit only if the verdict becomes a merge gate.
- F9: add unit tests for pure helpers (`truncateDiff`, `buildReviewPrompt`, `extractOpenRouterCost`, CLI argument/IO paths); current tests cover renderer and error classification.
- F3 (future hardening): consider running the review tool from a trusted base-branch copy instead of PR code; current same-repo trust boundary is documented as accepted MVP risk.
