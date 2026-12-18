# Requirements — ci-cd-code-review

## Overall concept

- GitHub Actions workflow `.github/workflows/ai-review.yml` runs AI code review on every pull request to `master`, plus `workflow_dispatch` for manual runs.
- The review agent already exists as an isolated package in `tools/ai-review` (Vercel AI SDK 7 + `@openrouter/ai-sdk-provider` + `zod`; CLI `src/cli.ts`, schema `src/review-schema.ts`, comment renderer `src/render-comment.ts`, simulated fixture `fixtures/sample.diff`).
- Workflow job `review` runs on `ubuntu-latest`: checkout with `fetch-depth: 0`, Node 26 (matching `.nvmrc` and `.github/workflows/ci.yml`), installs `tools/ai-review` dependencies, computes `git diff origin/${BASE_REF}...HEAD` into a file, runs the agent with PR title/body/diff, and posts the generated Markdown comment to the PR with `gh pr comment`.
- Composite action and PR labels / merge gate are intentionally out of MVP (parked for later; optional per M5L3).
- Existing `.github/workflows/ci.yml`, `src/`, `wrangler.jsonc`, deploy and root `package.json` dependencies stay untouched.

## Input parameters

- PR title (`github.event.pull_request.title`; `workflow_dispatch` input `pr_title`).
- PR description (`github.event.pull_request.body`; `workflow_dispatch` input `pr_body`).
- Unified `git diff` against the base branch (`BASE_REF` = `github.base_ref` for PR events, input `base_ref` default `master` for dispatch), written to a file and passed via `--diff-file`.
- Model: OpenRouter free router `openrouter/free` by default (override via `--model` or `OPENROUTER_MODEL`; `z-ai/glm-5.3:free` was rate-limited upstream during live validation); secret `OPENROUTER_API_KEY` from GitHub Secrets (same key in local `.env` for local runs; never committed/logged).
- Diff is truncated at `MAX_DIFF_CHARS` (default 60 000) with an explicit truncation marker.

## Code Review Criteria

Each criterion is scored on a 1–10 scale, where 1 is the worst outcome and 10 is the best. Full rubrics live in `tools/ai-review/CRITERIA.md` and `tools/ai-review/src/review-schema.ts`.

- `implementationCorrectness` — Poprawność implementacji: correctness, edge cases, error paths, regressions; `createClient() === null`, auth guards, SSR/Worker behavior.
- `idiomaticity` — Idiomatyczność i spójność ze stackiem: Astro 7 SSR, React 19 islands, Tailwind 4, shadcn/ui new-york, `@/*` alias, existing helpers/patterns.
- `complexity` — Prostota i czytelność: minimal, readable, focused diff, no needless abstraction.
- `testRiskCoverage` — Testy i pokrycie ryzyka: tests proportional to risk (Vitest `src/**/*.test.ts`, pgTAP, E2E where needed), `npm run verify` green.
- `documentation` — Dokumentacja i obserwowalność: `withOperation`, request `Logger`, `X-Request-Id`, `Server-Timing`, no PII/raw provider errors in logs, concise docs of non-obvious decisions.
- `securitySafety` — Bezpieczeństwo, RLS i PII: input validation, server-only secrets, owner-scoped RLS/auth, no PII/secrets in logs, no server-only imports in client components.

Output contract: structured JSON `{ criteria: { six × { score, rationale } }, verdict: "pass" | "fail", summary }`, enforced by zod + AI SDK `Output.object` + `validateReviewResult`; instructions and schema descriptions in English, `rationale` and `summary` in Polish; PR title/body/diff treated as untrusted data.

## Parked for later

- Composite action wrapping the review step.
- PR labels `ai-cr:passed` / `ai-cr:failed`.
- Merge gate / required status check.
- Triggering re-review by adding label `ai-cr:review`.
- Promptfoo model evals — tracked as a separate change `code-review-evals` (per M5L3 task 3).
- Business alignment and architectural fit.

## Expected side-effects

- PR comment with verdict, six scores, per-criterion rationales, summary, and model/token/cost/time footer (only for `pull_request` events).
- Full review JSON (`--json-out`) and Markdown comment (`--comment-out`) uploaded as a workflow artifact named `ai-review-result` (retention 7 days, `if-no-files-found: error`); for `workflow_dispatch` this is the primary way to inspect the full result.
- Job logs show only safe metadata: model, verdict, six scores, token counts, cost, duration, diff size — no diff body, no PR body, no review text, no secrets.
- `npm run verify` in the application stays green; existing `ci.yml` and deploy are unaffected.

## Expected behavior

- `pull_request` to `master`: runs agent on the diff and posts a comment on the PR (same-repository PRs; fork PRs do not receive secrets and are out of scope for MVP/evidence).
- `workflow_dispatch` on a branch: uses inputs `base_ref` (default `master`), `pr_title`, `pr_body`; computes the diff and runs the agent; writes only the safe metrics line to logs; uploads the full review JSON/Markdown as a workflow artifact; does not post a PR comment.
- Empty diff → agent CLI fails fast with a clear error; workflow fails visibly.
- Free-tier budget: 50 OpenRouter free requests per day shared by local runs, evals and workflow runs; keep workflow to 1 request per PR run.
- `workflow_dispatch` button is available in Actions UI once the workflow file is on `master` (after merge); the test PR uses the `pull_request` trigger on a same-repository branch.

## Decisions carried over (from M5L2 baseline)

- SDK: Vercel AI SDK 7 + `@openrouter/ai-sdk-provider@^3` + `zod@^4`; dev `tsx`, `typescript`, `@types/node`.
- Package: `tools/ai-review/` with own `package.json`/lockfile/tsconfig; root `tsconfig.json` excludes it; root `eslint.config.js` has a non-typechecked block for `tools/ai-review/**/*.ts` so root `npm run lint` passes without installing tool deps in the app `ci` job; `.prettierignore` ignores the tool lockfile.
- Actions versions: `node-version: 26` matching `.github/workflows/ci.yml`; actions/checkout@v4, actions/setup-node@v4 and actions/upload-artifact@v4 are pinned to full commit SHAs in `ai-review.yml` per M5L3:171 (not moving tags).
- Workflow permissions: `contents: read`, `pull-requests: write`; `GH_TOKEN: ${{ github.token }}` for `gh pr comment`.
- No new root `package.json` scripts/dependencies; commands run in `tools/ai-review` or via `npm --prefix`.
