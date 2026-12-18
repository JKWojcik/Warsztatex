<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Quality-Gates Wiring & Cookbook Implementation Plan

- **Plan**: context/changes/testing-quality-gates-wiring/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 6 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — `curl -F` interprets special secret values and exposes the password in argv

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:84
- **Detail**: `-F "email=$E2E_USERNAME"` and `-F "password=$E2E_PASSWORD"` use curl form semantics: a value starting with `@` or `<` reads a local runner file, and `;` separates form parameters. Double quoting prevents shell injection but not curl's own parsing. The password is also visible in process arguments to sibling processes in the same step (e.g. `preview`). Bounded in practice because the account is ephemeral in the local Supabase stack, but the secret contract only says "min. 6 characters" so arbitrary values are possible.
- **Fix**: Replace `-F` with `--form-string "email=$E2E_USERNAME" --form-string "password=$E2E_PASSWORD"` (optionally feed fields on stdin to keep the password out of argv).
- **Decision**: FIXED — replaced `-F` with `--form-string` in `.github/workflows/ci.yml:84`

### F2 — Stale README line reference in test-plan §7 after README edit

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:182
- **Detail**: §7 cites `README.md:317` for the ≥9/10 STT threshold. After Phase 3 added the E2E section and script rows in `README.md`, line 317 is the E2E paragraph; the checklist item with ≥9/10 is now `README.md:326` (`### Ręczna ewaluacja AI i polskiego STT` starts at 321). Phase 2 was accurate at the time, but the final cross-reference is wrong.
- **Fix**: Point to `README.md:326` or, to avoid future line drift, reference the heading `README.md` → `### Ręczna ewaluacja AI i polskiego STT`.
- **Decision**: FIXED — §7 now references the README section heading instead of line 317

### F3 — §3 Phase 4 status changed to `change opened` and is stale vs completed plan

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: context/foundation/test-plan.md:73
- **Detail**: `What We're NOT Doing` left §1–§3 and the §3 Phase 4 row to the orchestrator/archive, yet `git diff 2ba4107..HEAD` includes the row changed from `not started | —` to `change opened | context/changes/testing-quality-gates-wiring/` (pre-existing planning edit staged into commit `e7d7a84` with explicit user approval). With Progress 12/12 `[x]` and `change.md status: implemented`, the fixed status vocabulary (`test-plan.md:84`) implies `complete`. No code defect — lifecycle bookkeeping drift.
- **Fix**: Keep §3 delegated to the orchestrator and update the row to `complete` plus the archive path during `/10x-archive` (or reconcile the row explicitly now if preferred).
- **Decision**: FIXED — §3 Phase 4 row status set to `complete` (folder path preserved for archive)

### F4 — New curl calls lack connection and total timeouts

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:75-76,84
- **Detail**: The readiness re-check and signup curl have no `--connect-timeout`/`--max-time`. A hung local server can stall the step until the job timeout. Existing deploy wait code has a similar pattern; this is not a regression but new code repeats it.
- **Fix**: Add `--connect-timeout 5 --max-time 10` to the readiness checks and signup curl.
- **Decision**: FIXED — added `--connect-timeout 5 --max-time 10` to preview readiness and signup curl

### F5 — E2E secret validation runs after Supabase start/build/preview

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: .github/workflows/ci.yml:80-83 (pattern: deploy `Validate deploy secrets`, .github/workflows/ci.yml:124-136)
- **Detail**: Missing `E2E_USERNAME`/`E2E_PASSWORD` aborts only after `npm ci`, Chromium installation, `supabase start`, `db reset`, build, preview startup and up to 60 s of waiting. The deploy job validates its six secrets in an early dedicated step using `test -n`; also `-z` accepts whitespace-only values.
- **Fix**: Add an early `Validate E2E secrets` step with step-level `env` and `test -n` checks after `npm ci`, mirroring deploy; keep or drop the runtime guard as defense-in-depth.
- **Decision**: FIXED — added early `Validate E2E secrets` step after `npm ci` (runtime guard kept)

### F6 — Always-uploaded traces and step-wide secret env widen exposure

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:68-74,95-103
- **Detail**: `test-results/` traces (`trace: "on-first-retry"`) may contain auth-setup network/cookies/form actions; upload runs `if: always()` with default artifact retention. `E2E_USERNAME`/`E2E_PASSWORD` are also exported to every process in the smoke step (`preview`, `smoke`, `test:http`, `test:e2e`). Risk is bounded: local ephemeral account, `playwright/.auth/user.json` is not uploaded, and app code does not read `E2E_*`.
- **Fix**: Set `retention-days: 7`, consider uploading `test-results/` only on failure, and keep `E2E_*` secrets one-off credentials not reused elsewhere.
- **Decision**: FIXED — added `retention-days: 7` to the Playwright artifact upload

### F7 — Fork PRs always fail the smoke job without E2E secrets

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:3-7,80-83
- **Detail**: `pull_request` from forks receives empty secrets, so the step intentionally fails closed (`exit 1`). This is secure, but external PRs can never pass `smoke` even though `smoke`/`test:http` need no E2E secrets. Current repo is single-owner, so this matters only if forks are expected.
- **Fix**: Either document that `smoke` requires same-repo PRs/secrets, or make account creation and E2E conditional on non-empty secrets while keeping `smoke` and `test:http`.
- **Decision**: FIXED — documented same-repo PR requirement for `smoke` in README and AGENTS

### F8 — Chromium browser download is not cached in CI

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml:47-48
- **Detail**: `npx playwright install --with-deps chromium` downloads Chromium on every run; no cache is configured. It is the main added CI cost; there is no duplicate build/preview and no duplicated Supabase start.
- **Fix**: If `smoke` becomes slow, add `actions/cache` for `~/.cache/ms-playwright` keyed on the `@playwright/test` lockfile version (apt packages still install each run).
- **Decision**: FIXED — added `actions/cache@v4` for `~/.cache/ms-playwright` before Chromium install

### F9 — §4 `checked: 2026-12-17` rows disagree with §8 date `2026-12-18`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:99,103-106,188
- **Detail**: Phase 2 contract only updated the header and §8 dates. §8 now says AI-native tool references were last verified 2026-12-18 while the chrome-devtools/Stack grounding rows in §4 still carry `checked: 2026-12-17`. Internal consistency nit.
- **Fix**: Update the `checked:` dates in §4 to 2026-12-18 or keep §8 at the date of the last actual check.
- **Decision**: FIXED — updated all five §4 `checked:` dates to 2026-12-18
