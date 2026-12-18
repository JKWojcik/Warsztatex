<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Promptfoo Evaluations for the AI Code Review Agent

- **Plan**: context/changes/code-review-evals/plan.md
- **Scope**: Full plan (phases 1–3 of 3)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-18
- **Verdict**: APPROVED
- **Findings**: 1 critical (fixed), 2 observations (fixed), 0 open

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — Promptfoo default table printed model answers and fixture metadata

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tools/ai-review/evals/run-eval.ts:98-123
- **Detail**: Spawning promptfoo with inherited stdio and the default table printed every provider's truncated review JSON and resolved `file://` fixture paths to stdout, contradicting the requirement that the console shows only the safe pass/fail + cost + time matrix and that model answers stay in the ignored results JSON.
- **Fix**: Add `--no-table` to the promptfoo argument list and verify stdout contains only the token/provider summary and the wrapper matrix; full eval re-run completed 9/9 PASS with no model outputs in stdout.
- **Decision**: FIXED

### F2 — Runner accepted exit 0 with missing or empty results JSON

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tools/ai-review/evals/run-eval.ts:88-96,158-168
- **Detail**: `readMatrix` returned `null` for a missing results file and `main` still returned promptfoo's exit code 0; a zero-test run could silently pass. `rmSync` also deleted a previous results file even when only `--help` was requested.
- **Fix**: `readMatrix` returns `{ rowCount, text }`; `main` fails with exit 1 when promptfoo exits 0 with a missing file or zero rows; directory creation/removal is skipped for `--help`.
- **Decision**: FIXED

### F3 — Tool Node engine range admitted versions rejected by promptfoo

- **Severity**: ⚠️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: tools/ai-review/package.json:7-9
- **Detail**: `engines.node` was `>=22`, while promptfoo 0.128.0 requires `^22.22.2 || ^24.15.0 || >=26`; Node 22.10/23/25 would install but fail at eval startup.
- **Fix**: Align `engines.node` in `tools/ai-review/package.json` and the root package entry in `tools/ai-review/package-lock.json` with promptfoo's supported range.
- **Decision**: FIXED

## Success Criteria Evidence

- Phases 1–3 Progress: 17/17 items checked; 1:1 mapping to plan Success Criteria verified.
- `npm --prefix tools/ai-review test`: 21/21 pass.
- `npm --prefix tools/ai-review run typecheck`: clean.
- `npm run verify`: 628 tests pass, `astro check` 0 errors (1 existing hint in `tests/e2e/support/voice.ts`).
- `npm --prefix tools/ai-review run eval`: 9/9 PASS, 0 failed, 0 errors, cost `$0.00`, duration 3 min 45 s; console printed only provider summary + safe matrix (`--no-table`); results JSON ignored.
- Prettier check on all changed files: clean. Scope/secret audit: 21 staged files, 0 forbidden paths, 0 key occurrences, 0 tracked `.promptfoo` files.
- Manual gates 1.6, 2.5, 3.6 verified by the implementer with offline assertion checks, matrix review and documentation consistency review (authorized by the operator).
- Model/grader substitutions and fixture refinements are documented in `requirements.md`, `plan.md`, `plan-brief.md`, `BASELINE.md` and `research.md`.
