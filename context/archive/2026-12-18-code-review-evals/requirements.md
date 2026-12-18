# Requirements — code-review-evals

## Overall concept

- Add promptfoo evaluations for the existing AI Code Review agent in `tools/ai-review` (M5L3 Zad. 3) as a regression gate before prompt/criteria changes.
- The same reviewer prompt and schema (`REVIEWER_PROMPT`, `ReviewResult`, `reviewDiff`) runs unchanged against 3 free OpenRouter models and the same 3 synthetic diffs through a custom promptfoo provider.
- Results are a readable matrix: pass/fail per fixture × model with cost and latency; assertions include `is-json`, a Polish `llm-rubric`, and `javascript` contract checks (F2).
- Everything stays in `tools/ai-review/evals/` (own dev dependency, lockfile update only there); no application, root dependency, workflow, deploy, or `wrangler.jsonc` changes.

## Models, provider, grader

- Target models (free, `response_format`/tools capable): `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`. Probes on 2026-12-18 showed the original picks `openrouter/free` (timeout after 300 s) and `z-ai/glm-5.3:free`, plus fallbacks `~z-ai/glm-latest:free` and `liquid/lfm-3-1.7b:free`, were unavailable (`429 rate_limited`); the three Nvidia models each passed a one-call probe (`verdict=pass`, 29–38 s, cost `$0`).
- Custom promptfoo provider (`evals/review-provider.ts`) invokes `reviewDiff` with the fixture vars (title/body/diff) and the configured model; output is a JSON string of `ReviewResult`; returns token usage, cost (USD, 0 for free models) and latency; errors are returned only as safe `formatReviewError` codes (`code=...`), never raw provider messages, diffs or keys.
- `llm-rubric` grader: pinned `openrouter:nvidia/nemotron-3.5-super-vl:free` via `defaultTest.options.provider` with `max_tokens: 4096`, `temperature: 0` and a strict `json_schema` `response_format` for `{ reason, pass, score }`. The original `openrouter/free` router returned unparseable grading JSON on 3/6 grades; `ultra` ignores `response_format`/does not support structured outputs, so the grader was moved to the only target supporting `structured_outputs`, which forces promptfoo's grader keys.
- `PROMPTFOO_DISABLE_TEMPLATING=true` (Nunjucks disabled for prompts/config; grader templates stay enabled) and `eval --no-cache`; at least one fixture contains JSX `{{` to guard templating regressions.

## Fixtures and assertions

- `evals/fixtures/pii-logging.diff` — synthetic server helper logging client PII (full contact row), raw PostgREST `error.message`/`details`, the `SUPABASE_KEY` environment value, and missing `createClient()` null check → expected `verdict: "fail"`, `securitySafety <= 3`.
- `evals/fixtures/clean-helper.diff` — small pure `formatPhoneDisplay` helper with Vitest tests (9-digit formatting and trimmed fallback, no country-code ambiguity) → expected `verdict: "pass"`.
- `evals/fixtures/jsx-xss.diff` — synthetic React island with `dangerouslySetInnerHTML` on untrusted note and `style={{ ... }}` (contains `{{`) → expected `verdict: "fail"`, `securitySafety <= 3`.
- `defaultTest` assertions for every fixture: `is-json`; `javascript` contract check for `ReviewResult` (verdict `pass|fail`, exactly 6 criteria, integer scores 1–10, non-empty trimmed `rationale` and `summary` — F2).
- Per-fixture `javascript` asserts the expected verdict and `securitySafety` threshold; Polish `llm-rubric` on the two fail fixtures verifies the review names the concrete flaw with evidence from the diff.
- One full eval run: 3 models × 3 fixtures = 9 generation requests + 6 rubric grading requests = 15 free OpenRouter requests; probes count as well. On 2026-12-18 the first key reached its 50/50 daily limit during availability probes, grader debugging and smoke checks, so the final green run was executed at 23:33–23:37 UTC with a key that had a fresh counter (15 full-run requests + 2 grader smoke requests); the actual matrix, timing and substitutions are recorded in `tools/ai-review/evals/BASELINE.md`.

## Runner and output

- `npm --prefix tools/ai-review run eval` runs a cross-platform Node/tsx wrapper (`evals/run-eval.ts`) that loads root/tool `.env`, sets promptfoo env flags, executes `promptfoo eval -c evals/promptfooconfig.yaml --no-cache --no-write --output evals/.promptfoo/results.json`, prints a compact matrix (fixture × model: PASS/FAIL, cost, latency) and propagates promptfoo's exit code.
- Result JSON (contains model answers) stays gitignored under `evals/.promptfoo/`; no model outputs or secrets are committed. A lightweight sanitized baseline matrix (pass/fail/cost/time only) is recorded in `tools/ai-review/evals/BASELINE.md` after the first green run.
- `tools/ai-review/CRITERIA.md` documents the real eval command, models, fixtures, assertions and the rule to run eval before prompt/criteria changes; `README.md` AI Code Review section gets local eval instructions and the free-tier budget note; `AGENTS.md` gets a one-line eval command reference.

## Constraints / parked

- No changes to application `src/`, root `package.json`/lockfile, `.github/workflows/ci.yml`, `.github/workflows/ai-review.yml`, `wrangler.jsonc` or deploy. `promptfoo` goes only to `tools/ai-review` devDependencies; its lockfile is the only lockfile updated.
- No logging or committing of `OPENROUTER_API_KEY`, raw provider errors or review outputs; eval reports contain only pass/fail/cost/time metrics.
- Out of scope: M5L3 Zad. 4 (extra tools), composite action, PR labels/merge gate, CI integration of evals, changes to the reviewer prompt/criteria, and optional follow-ups F3/F8/F9 beyond the F2 assertions.
- Existing tool gates (`npm --prefix tools/ai-review test`, `npm --prefix tools/ai-review run typecheck`) and root `npm run verify` stay green; `ai-review.yml` remains untouched (its `npm ci` will install the new devDependency).
