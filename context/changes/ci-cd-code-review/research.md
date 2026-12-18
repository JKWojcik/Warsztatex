---
date: 2026-12-18T18:29:49+01:00
researcher: Jakub Wójcik
git_commit: bf666ebdd0820569fa28cfcaecd9db79b86bb20a
branch: master
repository: Warsztatex
topic: "CI/CD workflow for PR code reviews (`ai-review.yml`) — integracja z istniejącym CI, kontrakt `tools/ai-review` i ograniczenia repo"
tags: [research, codebase, ci, github-actions, ai-review, openrouter]
status: complete
last_updated: 2026-12-18
last_updated_by: Jakub Wójcik
last_updated_note: "Doprecyzowano requirements.md: workflow_dispatch loguje tylko bezpieczne metryki, pełny wynik trafia do artefaktu ai-review-result."
---

# Research: CI/CD workflow for PR code reviews (`ai-review.yml`)

**Date**: 2026-12-18T18:29:49+01:00
**Researcher**: Jakub Wójcik
**Git Commit**: bf666ebdd0820569fa28cfcaecd9db79b86bb20a
**Branch**: master
**Repository**: Warsztatex
**Inspection basis**: statyczny odczyt working tree na commicie `bf666eb` (`master`), z niezacommitowanym baseline `tools/ai-review/`, zmianami izolacji w root (`tsconfig.json`, `eslint.config.js`, `.prettierignore`) i `context/changes/ci-cd-code-review/`. Nie uruchamiano testów, buildów ani workflow.

## Research Question

Na podstawie `context/changes/ci-cd-code-review/requirements.md`: jakie istniejące elementy CI/CD, kontrakty `tools/ai-review` oraz reguły i wcześniejsze decyzje repo determinują implementację `.github/workflows/ai-review.yml` (wyzwalacze `pull_request` do `master` + `workflow_dispatch`, diff do pliku, komentarz przez `gh pr comment`, darmowy model OpenRouter, bez zmian w `ci.yml`/`src/`/`wrangler.jsonc`/deployu i bez nowych zależności root)?

## Summary

- **Istniejący CI nie koliduje z nowym workflow, ale ma wąskie gardła do obejścia.** `.github/workflows/` zawiera wyłącznie `ci.yml` z jobami `ci`, `smoke`, `deploy`; `deploy` ma `needs: [ci, smoke]` i warunek `push` na `refs/heads/master`, więc osobny `ai-review.yml` nie zmienia łańcucha deployu (`.github/workflows/ci.yml:3-7`, `:10`, `:38`, `:120-126`). Konwencja repo to `actions/checkout@v4`, `actions/setup-node@v4`, `node-version: 26`, `cache: npm` (`.github/workflows/ci.yml:13-17`, `:41-45`, `:131-135`; `.nvmrc:1` = `26.13.0`), a `ci.yml` nie deklaruje `permissions:` ani `cache-dependency-path` (cały plik `.github/workflows/ci.yml:1-199`).
- **`tools/ai-review` jest gotowym, odizolowanym CLI, ale nie publikuje na GitHubie i nie mapuje werdyktu na exit code.** CLI przyjmuje `--diff-file`, `--title`, `--body`, `--model`, `--json-out`, `--comment-out` oraz fallback env `PR_TITLE`/`PR_BODY`/`OPENROUTER_MODEL`/`MAX_DIFF_CHARS`; wymaga `OPENROUTER_API_KEY`; z `--json-out` nie pisze JSON-a na stdout, a metryki bezpieczeństwa (model, werdykt, 6 ocen, tokeny, koszt, czas, rozmiar diffa) idą na stderr (`tools/ai-review/src/cli.ts:18-28`, `:102-106`, `:116-144`; `tools/ai-review/src/review.ts:111-124`). Werdykt `fail` nadal kończy CLI kodem `0`; komentarz powstaje wyłącznie w pliku `--comment-out` i workflow musi sam wywołać `gh pr comment` (`tools/ai-review/src/cli.ts:120-151`; `tools/ai-review/src/render-comment.ts:1-70`).
- **Integracja wymaga jawnego rozwiązania kilku luk.** Workflow musi: ustawić `fetch-depth: 0` i zapewnić `origin/${BASE_REF}...HEAD`; wskazać `cache-dependency-path: tools/ai-review/package-lock.json` lub pominąć cache; instalować zależności w `tools/ai-review` (`npm ci`), bo root nie ma workspaces i `npm ci` w root ich nie instaluje; przekazywać ścieżki `--diff-file`/`--json-out`/`--comment-out` jako absolutne (`$RUNNER_TEMP`/`$GITHUB_WORKSPACE`), bo CLI rozwiązuje je względem cwd; ustawić timeout (narzędzie nie ma `AbortSignal`/timeout) i nie polegać na surowym `error.message` z CLI w logach (redakcja obejmuje tylko dokładny `OPENROUTER_API_KEY`).
- **Doprecyzowano wynik `workflow_dispatch` i pozostałe napięcie do decyzji w planie.** `requirements.md` rozstrzyga, że `workflow_dispatch` loguje tylko bezpieczne metryki, a pełny JSON/Markdown trafia do artefaktu `ai-review-result` (`requirements.md:44-45`, `:51`). Pozostaje decyzja o bezpieczeństwie wykonania: workflow uruchamia kod z gałęzi PR z sekretem i tokenem `pull-requests: write`; dla same-repo PR-ów (wymaganych w MVP) zaufany jest tylko autor z uprawnieniami zapisu, ale plan powinien świadomie rozstrzygnąć, czy tool ma być uruchamiany z wersji bazowej (`origin/master`), czy z PR-a (wzorem lekcji).
- **Reguły repo pozostają nienaruszone.** Nie wolno zmieniać `ci.yml`, `src/`, `wrangler.jsonc` ani deployu; zmiany aplikacji mają przechodzić `npm run verify`; logi nie mogą zawierać PII, treści diffa/PR ani sekretów; `AGENTS.md` i `README.md` opisują dziś tylko `ci.yml` i nie znają `OPENROUTER_API_KEY` (docs drift do rozstrzygnięcia, bo requirements nie zamrażają dokumentacji).

## Detailed Findings

### 1. Istniejące GitHub Actions i deploy

- **Jedyne workflow**: `.github/workflows/` zawiera tylko `ci.yml` (`name: CI`), bez `.github/actions/` i bez innych plików; w katalogu nie istnieje `ai-review.yml` (`.github/workflows/ci.yml:1`; listing katalogu `.github` w tym checkoutcie).
- **Wyzwalacze `ci.yml`**: `push.branches: [master]` oraz `pull_request.branches: [master]`; brak `workflow_dispatch`, `paths`, `types` i `pull_request_target` (`.github/workflows/ci.yml:3-7`).
- **Job `ci`**: `actions/checkout@v4` + `actions/setup-node@v4` z `node-version: 26`, `cache: npm`, brak `cache-dependency-path`; kroki `npm ci`, `npx astro sync`, `npm run lint`, `npm test`, `npx astro check`, `npm run build` z `SUPABASE_URL`/`SUPABASE_KEY` i `GEMINI_API_KEY=ci-placeholder`/`GROQ_API_KEY=ci-placeholder`, `npm run check:bundle` i grep odrzucający trasy `.test` w `dist/server/entry.mjs` (`.github/workflows/ci.yml:10-36`; `node-version: 26` na `:16`, `cache: npm` na `:17`).
- **Job `smoke`**: równoległy do `ci` (brak `needs`), używa `actions/checkout@v4`, `setup-node@v4` (node 26, cache npm), `actions/cache@v4` dla Playwrighta i `actions/upload-artifact@v4`; waliduje `E2E_USERNAME`/`E2E_PASSWORD`, startuje lokalny Supabase, uruchamia `db:test`, `db:types` + `git diff --exit-code`, buduje/preview na 4321, `smoke`, `test:http`, `test:e2e` (`.github/workflows/ci.yml:38-118`).
- **Job `deploy`**: `needs: [ci, smoke]`, `if: github.event_name == 'push' && github.ref == 'refs/heads/master'`, concurrency `deploy-production` z `cancel-in-progress: false`; waliduje sekrety `CLOUDFLARE_*`, `SUPABASE_*`, `GEMINI_*`, `GROQ_*`, buduje i uruchamia `npx wrangler deploy --secrets-file`, opcjonalny smoke produkcji tylko przy `vars.PRODUCTION_URL != ''` (`.github/workflows/ci.yml:120-199`).
- **Brak `permissions` w `ci.yml`**: cały plik nie deklaruje `permissions:`; workflow `ai-review.yml` musi zadeklarować własne `contents: read` + `pull-requests: write` per `requirements.md:61`, bez wpływu na `ci.yml`.
- **Root nie ma workspaces**: root `package.json` nie ma `workspaces`, a `tools/ai-review/package.json` jest osobnym pakietem z własnym lockfile v3 (`package.json:1-85`; `tools/ai-review/package.json:2-5`; `tools/ai-review/package-lock.json:4`). `npm ci` w root nie zainstaluje `tools/ai-review/node_modules`.
- **Build aplikacji wymaga placeholderów AI**: `astro.config.mjs:19-24` ma `validateSecrets: true` dla `GEMINI_API_KEY`/`GROQ_API_KEY`; workflow review nie potrzebuje budować aplikacji ani używać tych sekretów.

### 2. Kontrakt `tools/ai-review`

- **Sposób uruchomienia**: `npm run review -- [options]` → `tsx src/cli.ts`; `npm test` → `tsx --test src/render-comment.test.ts`; `npm run typecheck` → `tsc --noEmit` (`tools/ai-review/package.json:10-14`).
- **Flagi CLI**: `--diff-file <path>`, `--title <text>`, `--body <text>`, `--model <id>`, `--json-out <path>`, `--comment-out <path>`, `--help`/`-h` (`tools/ai-review/src/cli.ts:18-28`, `:46-89`). `--json-out` tworzy katalogi i zapisuje JSON `{ criteria, verdict, summary }` (bez metadanych); `--comment-out` niezależnie zapisuje Markdown (`tools/ai-review/src/cli.ts:120-138`).
- **Wejście diffa**: `--diff-file` lub stdin; przy TTY bez pliku CLI rzuca czytelny błąd; pusty/whitespace diff kończy się `Diff is empty; nothing to review.` (`tools/ai-review/src/cli.ts:91-114`; `tools/ai-review/src/review.ts:119-122`).
- **Env i `.env`**: `OPENROUTER_API_KEY` (wymagany, trimowany), `OPENROUTER_MODEL` (fallback po `--model`), `MAX_DIFF_CHARS` (domyślnie `60_000`), `PR_TITLE`/`PR_BODY` (fallback po flagach); CLI ładuje kolejno `<repo-root>/.env` i `tools/ai-review/.env`, jeśli istnieją (`tools/ai-review/src/review.ts:10-11`, `:46-51`, `:111-124`; `tools/ai-review/src/cli.ts:30-44`, `:102-106`, `:116-118`). W CI istniejące zmienne środowiskowe (np. sekret) mają pierwszeństwo przed plikami `.env` (semantyka `process.loadEnvFile`).
- **Model/agent**: domyślny model `z-ai/glm-5.3:free`; `ToolLoopAgent` + `Output.object({ schema: ReviewResultSchema })`; `stopWhen: isStepCount(2)`; brak jawnego timeoutu, `AbortSignal`, `maxOutputTokens`, retry/fallbacku w kodzie narzędzia (`tools/ai-review/src/review.ts:10`, `:125-147`).
- **Schema i walidacja**: 6 kryteriów (`implementationCorrectness`, `idiomaticity`, `complexity`, `testRiskCoverage`, `documentation`, `securitySafety`), `verdict: "pass"|"fail"`, `summary`; `validateReviewResult` wymusza całkowite oceny 1–10 oraz niepuste `rationale`/`summary` po parsowaniu zod (`tools/ai-review/src/review-schema.ts:3-71`, `:91-105`; `tools/ai-review/src/review.ts:150`).
- **Metryki i bezpieczeństwo logów**: po sukcesie CLI wypisuje na stderr jedną linię `[ai-review] model=... verdict=... <6 ocen> tokens=... cost=... durationMs=... truncated=... diffChars=...`; nie zawiera treści diffa, tytułu/opisu PR ani klucza (`tools/ai-review/src/cli.ts:140-144`). Koszt jest czytany z `providerMetadata.openrouter.usage.cost` po włączeniu `usage: { include: true }` (`tools/ai-review/src/review.ts:82-109`, `:130`).
- **Limit diffa**: `truncateDiff` obcina do `MAX_DIFF_CHARS` i dopisuje `[DIFF TRUNCATED: N characters omitted]`; `truncated`/`originalDiffChars` trafiają tylko do stderr, nie do JSON-a ani komentarza (`tools/ai-review/src/review.ts:53-64`, `:162-163`; `tools/ai-review/src/cli.ts:120-144`).
- **Komunikat PR**: `renderReviewComment` buduje Markdown z nagłówkiem `AI Code Review — PASS/FAIL`, tabelą 6 ocen, uzasadnieniami, podsumowaniem i stopką; brak markera idempotencji, limitu długości i sanitizacji Markdownu (`tools/ai-review/src/render-comment.ts:1-70`).

### 3. Integracja z workflow — wymagania i ryzyka

- **Checkout i diff**: do `git diff origin/${BASE_REF}...HEAD` potrzebne `fetch-depth: 0`; w `ci.yml` wszystkie checkouty są domyślnie płytkie (`.github/workflows/ci.yml:13`, `:41`, `:131`), a requirements wprost wymagają `fetch-depth: 0` i porównania z `origin/${BASE_REF}...HEAD` (`context/changes/ci-cd-code-review/requirements.md:7`, `:15`). Po checkoucie trzeba upewnić się, że `origin/<base_ref>` istnieje (np. `git fetch origin "$BASE_REF"` lub poleganie na pełnym fetchu).
- **Cache npm**: `setup-node@v4` z `cache: npm` bez `cache-dependency-path` cache'uje lockfile root (`.github/workflows/ci.yml:14-17`), a workflow instaluje `tools/ai-review`; wymagane `cache-dependency-path: tools/ai-review/package-lock.json` albo rezygnacja z cache.
- **Instalacja uruchamiająca zależności**: `npm ci` w `tools/ai-review` (lub `npm --prefix tools/ai-review ci`) musi zostać wykonane przed `npm run review` (root `npm ci` nie instaluje pakietu; `package.json:1-85`).
- **Bezpieczeństwo wykonania kodu PR**: przy checkoucie gałęzi PR `npm ci` + `tsx src/cli.ts` uruchamia kod z PR z dostępem do `OPENROUTER_API_KEY` i tokenu; w MVP wymagane są PR-y z tej samej repo (`requirements.md:50`), a fork PR-y nie dostają sekretów — plan musi świadomie wybrać zaufaną wersję narzędzia (np. z gałęzi bazowej) albo zaakceptować ten model dla same-repo PR.
- **Komentarz**: `gh pr comment --body-file` tylko przy `pull_request`; `workflow_dispatch` nie ma PR-u (`tools/ai-review/src/cli.ts:120-138`; `requirements.md:43`, `:51`). `GH_TOKEN` z `github.token` wymaga `pull-requests: write` (`requirements.md:61`). W badanym kodzie CLI nie zawiera wywołania publikacji komentarza — `tools/ai-review/src/cli.ts:120-151` nie importuje `gh` ani GitHub API.
- **Werdykt `fail` ≠ błąd joba**: CLI zwraca `0` także dla `verdict: "fail"`; brak `--fail-on-verdict` (`tools/ai-review/src/cli.ts:140-151`). Merge gate jest zaparkowany (`requirements.md:8`, `:36`), więc workflow ma opublikować komentarz i zakończyć się sukcesem, chyba że plan doda jawną bramkę.
- **Timeout/limity**: narzędzie nie ma timeoutu (`tools/ai-review/src/review.ts:132-147`); workflow powinien ustawić `timeout-minutes` i nie robić pętli retry (limit 50 requestów/dobę, `requirements.md:53`).
- **Bezpieczeństwo logów**: sukces loguje tylko metryki (`cli.ts:140-144`), ale catch wypisuje surowy `error.message` z redakcją wyłącznie dokładnego `OPENROUTER_API_KEY` (`cli.ts:102-106`, `:147-151`); provider/Zod/błąd plikowy może zawierać treści spoza dozwolonych metadanych — do decyzji w planie (hardening błędu lub mapowanie na bezpieczne kody).
- **`workflow_dispatch` i artefakt**: requirements doprecyzowane — logi zawierają tylko bezpieczne metryki, a pełny JSON/Markdown jest uploadowany jako artefakt `ai-review-result` (retention 7 days, `if-no-files-found: error`); CLI z `--json-out` nie pisze JSON-a na stdout, a metryki idą na stderr (`cli.ts:120-144`; `requirements.md:44-45`, `:51`).
- **Fork PR / brak sekretu**: fork PR nie dostaje `OPENROUTER_API_KEY`; CLI kończy się czytelnym błędem braku klucza (`review.ts:112-117`), co odpowiada fail-closed wzorcowi `smoke` (`ci.yml:47-53`; `README.md:373`).
- **Dokumentacja**: `README.md:363-373` i `AGENTS.md:50-53` opisują tylko `ci.yml` i nie wymieniają `OPENROUTER_API_KEY`/`ai-review.yml`; requirements nie zamrażają docs, więc to luka do rozstrzygnięcia (ewentualna aktualizacja README/AGENTS).
- **Walidacja YAML**: root `lint`/`lint-staged` nie obejmują `.yml`, a `ci.yml` nie ma actionlint (`package.json:69-76`; `.github/workflows/ci.yml:1-199`) — walidacja workflow to dodatkowy krok poza istniejącymi hookami.

### 4. Reguły repo i bramki jakości

- **Zamrożone obszary**: `AGENTS.md:13-19` (logi/observability/sekrety, brak zmian `wrangler.jsonc` observability, deploy Workers), `requirements.md:8-9` (`ci.yml`, `src/`, `wrangler.jsonc`, deploy, root deps bez zmian).
- **Jakość aplikacji**: `npm run verify` = `astro sync && npm run lint && npm test && astro check` (`package.json:18`; `AGENTS.md:24`), `npm test` = Vitest tylko `src/**/*.test.ts` (`vitest.config.ts:13`), `check:bundle` skanuje tylko `dist/client` (`scripts/check-bundle.mjs:5-6`, `:24-37`, `:128-136`), CI `ci` job wykonuje lint/test/astro check/build/check:bundle (`ci.yml:19-36`), `smoke` wykonuje E2E/HTTP/pgTAP (`ci.yml:38-118`).
- **Izolacja narzędzia**: root `tsconfig.json:4` wyklucza `tools/ai-review`; `eslint.config.js:97-113` ma blok `disableTypeChecked` dla `tools/ai-review/**/*.ts`; `.prettierignore:5-6` ignoruje lockfile narzędzia; `tools/ai-review/node_modules`, `.env` i katalogi promptfoo są w `tools/ai-review/.gitignore:1-6`.
- **Bramki lokalne**: `.husky/pre-commit:1-2` uruchamia `npx lint-staged` i `npm run test:staged`; `.husky/pre-push:1` uruchamia `npm run verify`; `lint-staged` nie obejmuje `.yml` (`package.json:69-76`). Testy i typecheck `tools/ai-review` nie są uruchamiane przez root `npm run verify` ani przez CI (`package.json:18`, `vitest.config.ts:13`).
- **Historia**: wcześniejsze zmiany dokładały bramki do istniejących jobów zamiast tworzyć nowy workflow (E2E/test:http w `smoke` — `context/archive/2026-12-18-testing-quality-gates-wiring/plan.md:37`; `context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:201-205`); „no live providers in CI” dotyczyło testów aplikacji Gemini/Groq (`context/archive/2026-12-16-grounded-service-history-search/plan.md:43`; `context/foundation/test-plan.md:182`). `lessons.md:5-10` preferuje bezpośredni commit/push na `master` bez PR-ów, ale ten change wyraźnie wymaga PR-owego triggera i testowego PR-a (`requirements.md:5`, `:54`) — jawny wyjątek; `lessons.md:33-38` wymaga review przed pushem na `master`.
- **Konflikt pozorny: AI SDK w repo** — `AGENTS.md:15` zabrania AI/STT SDK w aplikacji; narzędzie ma własne `package.json`/lockfile i root dependencies bez zmian (`requirements.md:58-62`), więc zakaz dotyczy `src/`/aplikacji, a nie `tools/ai-review`. Plan powinien to wprost zapisać.

## Code References

- `.github/workflows/ci.yml:3-7` — triggery `push`/`pull_request` do `master`.
- `.github/workflows/ci.yml:10-36` — job `ci`: checkout/setup-node v4, node 26, cache npm, lint/test/astro/build/check:bundle.
- `.github/workflows/ci.yml:38-118` — job `smoke`: Supabase, pgTAP, smoke, test:http, E2E, artifact.
- `.github/workflows/ci.yml:120-199` — job `deploy`: `needs`, warunek push master, concurrency, sekrety, wrangler deploy, production smoke.
- `.nvmrc:1` — `26.13.0`.
- `package.json:5-24` — skrypty root (`verify`, `lint`, `test`, `build`, `check:bundle`, `prepare`).
- `package.json:69-76` — `lint-staged` (brak `.yml`).
- `vitest.config.ts:13` — Vitest tylko `src/**/*.test.ts`.
- `tsconfig.json:4` — root exclude `tools/ai-review`.
- `eslint.config.js:97-113` — blok `aiReviewToolsConfig` (bez type-checkingu).
- `.prettierignore:5-6` — ignorowany lockfile `tools/ai-review`.
- `tools/ai-review/package.json:2-24` — pakiet, skrypty, wersje zależności, Node `>=22`.
- `tools/ai-review/package-lock.json:4` — lockfile v3.
- `tools/ai-review/src/cli.ts:18-28`, `:46-89` — flagi i parser CLI.
- `tools/ai-review/src/cli.ts:30-44`, `:102-106`, `:116-118` — `.env`, redakcja klucza, fallback env.
- `tools/ai-review/src/cli.ts:120-151` — zapis JSON/Markdown, metryki stderr, catch/exit code.
- `tools/ai-review/src/review.ts:10-11`, `:46-64` — domyślny model/limit diffa i truncacja.
- `tools/ai-review/src/review.ts:82-109`, `:125-147` — provider, usage/cost, `ToolLoopAgent`/`Output.object`, `isStepCount(2)`, brak timeoutu.
- `tools/ai-review/src/review.ts:111-124`, `:150` — wymagany klucz, wybór modelu, parsowanie/walidacja wyniku.
- `tools/ai-review/src/review-schema.ts:3-71`, `:91-105` — schemat 6 kryteriów, klucze, walidacja 1–10 i niepustych pól.
- `tools/ai-review/src/render-comment.ts:1-70` — render komentarza Markdown.
- `tools/ai-review/src/render-comment.test.ts:1-82` — testy renderera i walidacji.
- `AGENTS.md:13-19`, `:24-27`, `:50-53` — reguły logów/observability, komendy, CI/deploy/commity.
- `context/foundation/lessons.md:5-10`, `:33-38` — commit/push na master i review przed pushem.
- `context/foundation/test-plan.md:114-125`, `:176-182` — bramki i wykluczenia live AI w CI.
- `context/changes/ci-cd-code-review/requirements.md:5-62` — wymagania MVP i decyzje baseline.
- `README.md:363-373` — opis CI, sekretów i limitu fork PR.
- `context/archive/2026-12-18-testing-quality-gates-wiring/plan.md:35-41`, `:84-93` — wcześniejsze decyzje o jobie `smoke`/E2E i sekretach.
- `context/archive/2026-12-16-grounded-service-history-search/plan.md:43` — brak live Gemini/Groq w CI dla aplikacji.
- `context/archive/2026-12-14-observability-baseline/plan.md:37-38`, `:60-61` — niezmienność observability/deployu.

## Architecture Insights

- **Izolacja pakietu jest już zaprojektowana pod osobny workflow**: root nie ma workspaces, `tools/ai-review` ma własny lockfile i skrypty, a root `tsconfig.json`, ESLint i `.prettierignore` są dostosowane do wykluczenia narzędzia z bramek aplikacji. Workflow powinien pozostać w tym modelu: instalować i uruchamiać narzędzie w `tools/ai-review`, nie dodawać zależności ani skryptów do root `package.json`.
- **Komentarz PR jest odpowiedzialnością workflow, nie CLI**: CLI kończy się sukcesem niezależnie od werdyktu i zapisuje Markdown do pliku; workflow musi sam zadbać o `gh pr comment`, uprawnienia `pull-requests: write`, warunek `github.event_name == 'pull_request'` i bezpieczne przekazanie `--body-file`.
- **Bezpieczne logi wymagają dyscypliny po obu stronach**: sukces CLI emituje tylko metryki, ale nieobsłużone błędy zawierają surowy `error.message`; plan powinien zdecydować o mapowaniu błędów/bezpiecznym kodzie błędu oraz o nieechoowaniu JSON-a/komentarza w logach.
- **Free-tier i brak retry**: workflow powinien mieć `timeout-minutes`, pojedyncze wywołanie modelu na PR i brak pętli retry; przy błędzie providera job może zakończyć się niepowodzeniem, a nie zużywać limitu 50 requestów/dobę.

## Historical Context (from prior changes)

- **Observability baseline (2026-12-14)**: zakaz logowania PII/treści requestów, wyłączne logowanie przez `src/lib/observability.ts`, zakaz zmian `observability` w `wrangler.jsonc` — wsparte obecnym `AGENTS.md:13-18` i `wrangler.jsonc:12-14` (`context/archive/2026-12-14-observability-baseline/plan.md:37-38`, `:60-61`).
- **Grounded AI search S-04 (2026-12-16)**: brak AI SDK w aplikacji, sekrety tylko server-side, placeholdery w CI, brak live Gemini/Groq w CI — wsparte `AGENTS.md:14-15`, `:26`, `ci.yml:24-28`, `:65-69`; częściowo tylko dla review, bo nowy workflow świadomie wywołuje model OpenRouter na PR (`context/archive/2026-12-16-grounded-service-history-search/plan.md:43`; `requirements.md:53`).
- **AI/STT PII guardrails (2026-12-17)**: deterministyczne testy bez live providerów, skaner bundla tylko `dist/client` — wsparte `AGENTS.md:13-16`, `:27`, `scripts/check-bundle.mjs:5-6`, `:128-136` (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/plan.md:5`, `:46-49`).
- **Quality-gates wiring (2026-12-18)**: E2E i `test:http` trafiły do istniejącego joba `smoke`, deploy zależy od `ci`+`smoke`, fork PR-y fail-closed — wsparte `ci.yml:38-126`, `README.md:373`, `AGENTS.md:51`; stwierdzenie „nie tworzymy drugiego workflow” dotyczyło wyłącznie E2E (`context/archive/2026-12-18-testing-quality-gates-wiring/plan.md:37`).
- **Cross-account HTTP coverage (2026-12-17)**: `SERVICE_ROLE_KEY` poza `.env`/deploy secretami, testy w `smoke` — wsparte `ci.yml:61-105` (`context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:201-205`).
- **Deploy/infrastructure**: Workers (nie Pages), deploy po merge na `master`, `--secrets-file`, ludzka zgoda na deploy/rotację kluczy (`context/deployment/deploy-plan.md:128`, `:140-149`; `context/foundation/infrastructure.md:84-88`; `AGENTS.md:19`).

## Related Research

- `context/archive/2026-12-18-testing-quality-gates-wiring/research.md` — wcześniejszy research o CI/Playwright/hooks; niektóre wnioski o hookach są nieaktualne (obecnie `package.json:14` ma `prepare`, a `.git/config` ma `hooksPath`).
- `context/archive/2026-12-17-testing-ai-stt-pii-guardrails/research.md` — granice testów PII/observability i brak live providerów.
- `context/archive/2026-12-16-grounded-service-history-search/research.md` — kontekst S-04 i sekretów AI w CI.

## Open Questions

- Czy workflow ma uruchamiać zaufaną kopię `tools/ai-review` z gałęzi bazowej (ochrona przed PR-owym kodem z sekretem) czy z gałęzi PR (prostszy, wzorem lekcji; ryzyko ograniczone do same-repo PR-ów z uprawnieniami zapisu)?
- Czy aktualizujemy `README.md`/`AGENTS.md` o nowy workflow i `OPENROUTER_API_KEY` w tym change, czy odkładamy docs poza MVP?
- Czy dodać hardening ścieżki błędów CLI (mapowanie na bezpieczne kody bez surowego `error.message`), skoro requirements zabraniają treści diffa/PR/sekretów w logach?
- Czy w workflow dodać jawny krok walidacji YAML (np. `actionlint` lub parser), skoro root `lint`/hooks nie sprawdzają `.yml`?
