# Quality-Gates Wiring & Cookbook — Plan Brief

> Full plan: `context/changes/testing-quality-gates-wiring/plan.md`
> Research: `context/changes/testing-quality-gates-wiring/research.md`

## What & Why

Phase 4 zamyka rollout testów: wszystkie istniejące bramki są już w CI poza Playwright E2E, `AGENTS.md` nie wskazuje `test-plan.md`, a cookbook ma otwarte `TBD`, brakującą notę Phase 2 i nieaktualne fragmenty. Plan wiąże E2E w CI/lokalny loop bez live providerów AI/STT, dodaje punkt wejścia i lokalny skrót weryfikacji oraz domyka dokument testów.

## Starting Point

- `.github/workflows/ci.yml` ma joby `ci`, `smoke` i `deploy`; `smoke` już startuje lokalny Supabase, resetuje bazę, buduje i uruchamia preview na 4321 oraz `smoke` + `test:http` (`ci.yml:47-73`), ale nie ma Playwrighta ani instalacji Chromium.
- `playwright.config.ts:33-42` sam buduje i podnosi preview, a w CI `reuseExistingServer` jest `false` (`:37`); konflikt z istniejącym preview wymaga flagi reuse.
- `tests/e2e/auth.setup.ts:6-10` wymaga konta z `E2E_USERNAME`/`E2E_PASSWORD`; `supabase/config.toml:209` ma wyłączone potwierdzanie e-maila, a `POST /api/auth/signup` daje aktywne konto (`src/pages/api/auth/signup.ts:32,39`); specy wymagają tylko zalogowanego konta i stubują AI/STT.
- `AGENTS.md` nie wspomina `test-plan.md` ani Playwrighta; `README.md` nie ma E2E/`test:http`, a `README.md:23,166,310` i `AGENTS.md:31` deklarują działający pre-commit, choć brak `prepare`/`core.hooksPath`.
- `test-plan.md` ma `TBD` w §6.1 (`:137`), brak noty Phase 2 w §6.6 (`:173-174`), nieaktualny wiersz API mocking w §4 (`:96`), statusy `required after §3 Phase 1/2/3` w §5 (`:120-122`), błędny sourcing w §7 (`:181-182`) i daty w §8 (`:186-188`).

## Desired End State

Job `smoke` instaluje Chromium, tworzy konto E2E z sekretów GitHub `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup` i uruchamia `npm run test:e2e` na tym samym preview (`E2E_REUSE_SERVER=1`), bez live Gemini/Groq i bez duplikowania Supabase/build. Lokalnie działają `npm run test:e2e` i szybki `npm run verify`; `AGENTS.md` wskazuje `@context/foundation/test-plan.md`, a `README.md` i `test-plan.md` są spójne z rzeczywistością i bez `TBD`.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| -------- | ------ | ---------------- | ------ |
| CI layout for E2E | Extend existing `smoke` job, reuse running preview via `E2E_REUSE_SERVER=1` | Avoids duplicating `supabase start`/build/preview and makes `deploy` (needs `ci`+`smoke`) depend on E2E automatically | Plan |
| E2E credentials in CI | GitHub repo secrets `E2E_USERNAME`/`E2E_PASSWORD`; account created each run via `POST /api/auth/signup` after `db reset` | Keeps credentials out of the workflow, matches `.env` names, and reuses the proven smoke pattern | Plan |
| Local verification shortcut | `AGENTS.md` pointer + `npm run test:e2e` + `npm run verify`; no husky/agent hook changes | Smallest predictable scope, no git-hook side effects, and avoids the Codex-vs-Kilo harness ambiguity | Plan |
| README scope | Update README (scripts, E2E section, smoke job, secrets, honest husky wording) | README is the main developer entry point and currently omits/falsifies E2E, `test:http` and hooks | Plan |
| test-plan corrections | Include §4/§6.3/§7 corrections alongside §5/§6/§8; keep §7 exclusions | Removes known contradictions without changing the negative-space policy | Plan |
| §5 update approach | In-place status update per `change.md:18` (no `--refresh`) | Explicit change intent overrides the schema's freeze note; §3 Status/Change folder stay untouched | Research / Plan |
| §6.1 reference tests | `gemini.test.ts`, `groq.test.ts`, `observability.test.ts`, `log-capture.ts`, `logging-static.test.ts`, `guardrails.test.ts` | Existing Phase 2 tests cover provider error mapping, PII-safe logs and static guardrails | Research |
| Phase 2 note in §6.6 | Add 2–3 sentence note from archived plan/research/manual evaluation | Closes the missing rollout note with grounded facts (narrative limit, 28 s threshold, logger bounds, guardrail allowlist) | Research |

## Scope

**In scope:**

- `package.json` scripts `test:e2e`, `verify`
- `playwright.config.ts` `reuseExistingServer` env flag and comment
- `.github/workflows/ci.yml` `smoke` job: Chromium install, E2E account creation from secrets, `npm run test:e2e`, Playwright report artifacts, fail-fast preview readiness
- `AGENTS.md` `test-plan.md` pointer, commands, honest pre-commit/CI descriptions, `E2E_*` secrets
- `README.md` scripts table, E2E section, smoke job description, required secrets, husky/CI corrections
- `context/foundation/test-plan.md` §4, §5, §6.1, §6.3, §6.6, §7 sourcing, §8 and `Last updated`

**Out of scope:**

- Live Gemini/Groq/STT calls, UI visual snapshots, new Playwright specs or app/runtime changes
- Separate CI job/workflow, duplicated Supabase/build steps, changes to `ci`/`deploy` existing steps or Worker runtime secrets
- Husky/pre-commit activation (`prepare`/`core.hooksPath`), agent hooks (`10x-configure-hook`/`agent-hooks.test.*`), `vitest.config.ts` changes
- `--refresh` of test-plan, changes to §1–§3 strategy or §3 Phase 4 status/Change folder, CI YAML/hook scripts inside test-plan
- Editing `context/foundation/test-stack.md` (owned by `/10x-e2e-setup`), new npm dependencies, uploading `playwright/.auth/user.json`

## Architecture / Approach

Stay inside the existing `smoke` job: it already owns local Supabase, `.env`/`.dev.vars`, `db reset`, build and preview. A boolean env flag lets Playwright reuse that preview instead of launching its own build; the job creates an ephemeral account from repository secrets through the existing signup route, then runs Playwright's `setup` + `chromium` projects with the same step env. A later docs phase aligns `AGENTS.md`, `README.md` and `test-plan.md` with the wired reality.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| ----- | ---------------- | -------- |
| 1. E2E CI and local commands | `test:e2e`/`verify` scripts, reuse flag, `smoke` job wiring with Chromium, secrets-backed account, artifacts | Preview readiness/reuse ordering or missing GitHub secrets breaks `smoke` |
| 2. Test-plan closure | §4/§5/§6.1/§6.3/§6.6/§7/§8 updates grounded in Phase 2 archive and new wiring | Inaccurate edge claims or aspirational gates in the strategy document |
| 3. Agent rules, README and final verification | `AGENTS.md` pointer/commands, README sync, local + remote CI + rule-pointer checks | Docs drift from real workflow/scripts/secrets; rule pointer not discoverable |

**Prerequisites:** Repo secrets `E2E_USERNAME` (valid e-mail) and `E2E_PASSWORD` (≥6 chars) configured in GitHub for CI verification; local Docker/WSL Supabase and Chromium for optional local E2E verification; no schema or app changes required.
**Estimated effort:** ~1–2 sessions across 3 phases.

## Open Risks & Assumptions

- CI cannot pass the E2E part until `E2E_USERNAME`/`E2E_PASSWORD` repository secrets are added; the step will fail early with a clear message if they are empty.
- `reuseExistingServer` relies on the preview being reachable before Playwright starts; the existing readiness loop must be made fail-fast to avoid a second build/port conflict.
- GitHub runner download of Chromium via `npx playwright install --with-deps chromium` was verified statically against Playwright 1.66 CLI, not empirically in CI; the first Actions run is the definitive check.
- In-place `§4`/`§5` edits have a schema-level conflict with “strategy frozen / `--refresh`”, accepted explicitly by `change.md:18`; §3 status remains managed by the test-plan orchestrator/archive lifecycle.

## Success Criteria (Summary)

- CI job `smoke` is green with Playwright E2E running on the existing preview and a Playwright report artifact, without live AI/STT providers.
- `npm run test:e2e` and `npm run verify` work locally; `AGENTS.md` points to `context/foundation/test-plan.md` and the rule-pointer smoke test routes there.
- `test-plan.md` has no `TBD`/stale gate statuses, keeps both §7 exclusions, and README/AGENTS/CI/scripts describe the same reality.
