# AI Code Review CI/CD Workflow Implementation Plan

## Overview

Dodać do Warsztatexu niezależny workflow GitHub Actions `.github/workflows/ai-review.yml`, który dla pull requestów do `master` (oraz ręcznie przez `workflow_dispatch`) uruchamia istniejące narzędzie `tools/ai-review` na diffie PR-a, publikuje bezpieczny log z metrykami, uploaduje pełny wynik jako artefakt `ai-review-result` i dodaje komentarz z review do PR. Przy okazji utwardzamy ścieżkę błędów CLI (bez surowych komunikatów providera w logach) i uzupełniamy minimalną dokumentację w `README.md`/`AGENTS.md`.

## Current State Analysis

- **Istniejące CI**: `.github/workflows/ci.yml` to jedyny workflow w repo; ma joby `ci`, `smoke`, `deploy` na `push`/`pull_request` do `master`, a `deploy` ma `needs: [ci, smoke]` i warunek pushu na `refs/heads/master` (`.github/workflows/ci.yml:3-7`, `:10`, `:38`, `:120-126`). Konwencja repo: `actions/checkout@v4`, `actions/setup-node@v4`, `node-version: 26`, `cache: npm` (`.github/workflows/ci.yml:13-17`, `:41-45`, `:131-135`; `.nvmrc:1` = `26.13.0`).
- **Narzędzie**: `tools/ai-review` jest niezależnym pakietem ESM z własnym `package.json`/lockfile v3, Node `>=22`, skryptami `review` (`tsx src/cli.ts`), `test` (`tsx --test src/render-comment.test.ts`) i `typecheck` (`tsc --noEmit`) (`tools/ai-review/package.json:2-14`; `tools/ai-review/package-lock.json:4`).
- **Kontrakt CLI**: `--diff-file <path>` (lub stdin), `--title`, `--body`, `--model`, `--json-out`, `--comment-out`, `--help`; fallback env `PR_TITLE`/`PR_BODY`/`OPENROUTER_MODEL`/`MAX_DIFF_CHARS`; wymagany `OPENROUTER_API_KEY`; `--json-out` zapisuje `{ criteria, verdict, summary }` i wycisza stdout; metryki bezpieczeństwa idą na stderr (`tools/ai-review/src/cli.ts:18-28`, `:116-144`; `tools/ai-review/src/review.ts:111-124`). Werdykt `fail` kończy CLI kodem `0` (`tools/ai-review/src/cli.ts:140-151`), a komentarz jest tylko plikiem z `--comment-out` (`tools/ai-review/src/cli.ts:129-138`).
- **Luka błędów**: `cli.ts` łapie wyjątek i wypisuje surowy `error.message` z redakcją wyłącznie dokładnego `OPENROUTER_API_KEY` (`tools/ai-review/src/cli.ts:102-106`, `:147-151`); provider/Zod/błąd plikowy może zawierać treści spoza dozwolonych metadanych.
- **Izolacja**: root `tsconfig.json:4` wyklucza `tools/ai-review`; `eslint.config.js:97-113` ma blok bez type-checkingu dla `tools/ai-review/**/*.ts`; `.prettierignore:5-6` ignoruje lockfile narzędzia; root `npm run verify` nie uruchamia testów/typechecku narzędzia (`package.json:18`; `vitest.config.ts:13`).
- **Lokalne bramki**: `.husky/pre-commit:1-2` uruchamia `lint-staged` i `test:staged`, `.husky/pre-push:1` uruchamia `npm run verify`; `lint-staged` nie obejmuje `.yml` (`package.json:69-76`).
- **Dokumentacja**: `README.md:363-373` i `AGENTS.md:50-53` opisują tylko `ci.yml` i nie wymieniają `ai-review.yml` ani `OPENROUTER_API_KEY`.
- **Stan wejściowy**: zmiany baseline z M5L2 (`tools/ai-review/`, root `tsconfig.json`/`eslint.config.js`/`.prettierignore`) są w drzewie roboczym na commicie `bf666eb` i zostaną częścią implementacji tego change.

## Desired End State

- PR do `master` z tej samej repo uruchamia workflow `AI Code Review` z jobem `review`: checkout z pełną historią, instalacja zależności `tools/ai-review`, diff do pliku w `$RUNNER_TEMP`, review przez darmowy router `openrouter/free`, artefakt `ai-review-result` (`review.json` + `comment.md`) i komentarz Markdown pod PR-em.
- `workflow_dispatch` przyjmuje `base_ref` (domyślnie `master`), `pr_title`, `pr_body`; uruchamia review bez komentarza na PR, loguje wyłącznie bezpieczne metryki i uploaduje pełny wynik jako artefakt.
- Błąd CLI/providera nie wypisuje surowych treści providera/promptu/diffa do logów — tylko bezpieczny kod błędu; testy jednostkowe to potwierdzają.
- `README.md` i `AGENTS.md` opisują nowy workflow, sekret `OPENROUTER_API_KEY`, artefakt i lokalne uruchomienie narzędzia.
- `npm run verify`, testy/typecheck `tools/ai-review`, `npm run build` i `npm run check:bundle` przechodzą; pliki `context/changes/ci-cd-code-review/` i evidence są spójne dla weryfikujących.

### Key Discoveries:

- `ci.yml` nie deklaruje `permissions:` ani `cache-dependency-path`; nowy workflow musi zadeklarować `contents: read` + `pull-requests: write` i wskazać cache dla `tools/ai-review/package-lock.json` (`.github/workflows/ci.yml:1-199`; `requirements.md:61`).
- Root nie ma workspaces — `npm ci` w root nie zainstaluje `tools/ai-review`; workflow musi użyć `working-directory: tools/ai-review` (lub `npm --prefix`) (`package.json:1-85`; `tools/ai-review/package.json:10-24`).
- `git diff origin/${BASE_REF}...HEAD` wymaga `fetch-depth: 0` i istniejącego `origin/<base_ref>`; wszystkie checkouty w `ci.yml` są domyślnie płytkie (`.github/workflows/ci.yml:13`, `:41`, `:131`; `requirements.md:7`, `:15`).
- CLI rozwiązuje `--diff-file`/`--json-out`/`--comment-out` względem cwd, a `.env` względem modułu; w workflow trzeba przekazywać absolutne ścieżki `$RUNNER_TEMP` (`tools/ai-review/src/cli.ts:32-35`, `:111`, `:122`, `:130`).
- `gh pr comment` wymaga `GH_TOKEN` i `pull-requests: write`; kod CLI nie publikuje niczego na GitHubie (`requirements.md:43`, `:61`; `tools/ai-review/src/cli.ts:120-151`).
- `workflow_dispatch` pojawia się w UI Actions dopiero, gdy workflow jest na gałęzi domyślnej; testowy PR na same-repo branchu używa triggera `pull_request` (`requirements.md:54`). Merge testowego PR-a wywołałby `deploy` na `master` (`.github/workflows/ci.yml:120-126`).
- `lessons.md:5-10` preferuje bezpośredni commit/push na `master`, ale ten change jest jawnym wyjątkiem (testowy PR i trigger PR); `lessons.md:33-38` nadal wymaga review przed pushem na `master`.
- **Pinning akcji**: lekcja M5L3:171 i :372 każe przypinać akcje do konkretnego commita, nie ruchomego tagu; w `ai-review.yml` `actions/checkout`, `actions/setup-node` i `actions/upload-artifact` (wersje v4) są przypięte do pełnych SHA rozwiązanych 2026-12-18 (11d5960a326750d5838078e36cf38b85af677262, 49933ea5288caeca8642d1e84afbd3f7d6820020, ea165f8d65b6e75b540449e92b4886f43607fa02), z komentarzem `# v4`.

## What We're NOT Doing

- Composite action (`action.yml`), etykiety `ai-cr:passed`/`ai-cr:failed`, ponowny review przez etykietę `ai-cr:review`, merge gate / required status check — zaparkowane w `requirements.md:32-39`, opcjonalne w M5L3.
- Promptfoo i ewaluacje modeli — osobna zmiana `code-review-evals` zgodnie z lekcją M5L3 (Zad. 3).
- Zmiany w `.github/workflows/ci.yml`, `src/`, `wrangler.jsonc`, deployu, root `package.json` (zależności ani skrypty).
- Wsparcie PR-ów z forków w MVP — fork PR nie dostaje sekretów i ma zakończyć się fail-closed; testowy PR jest z tej samej repo.
- Idempotencja komentarza (edycja poprzedniego komentarza bota) — każdy przebieg dodaje nowy komentarz przez `gh pr comment`.
- Retry/fallback modelu i wewnętrzny timeout w CLI — workflow ma `timeout-minutes`, a limit free-tier to 1 wywołanie na PR.
- Weryfikacja `workflow_dispatch` klikiem w UI przed merge na `master` (trigger jest w YAML; test przed merge używa `pull_request`).

## Implementation Approach

Najpierw utwardzamy ścieżkę błędów w `tools/ai-review`, żeby workflow od pierwszego uruchomienia spełniał zasadę logów tylko z bezpiecznymi metadanymi. Następnie dodajemy jeden samodzielny workflow `.github/workflows/ai-review.yml` wzorowany na konwencjach `ci.yml` (actions v4, Node 26, cache npm), z jawnymi uprawnieniami, timeoutem, artefaktem i komentarzem tylko dla `pull_request`. Potem robimy minimalny update `README.md`/`AGENTS.md`, a na końcu pełną weryfikację (root gates, build/bundle, Prettier) oraz testowy PR z tej samej repo, z którego zbieramy 3 zrzuty 10xChampion. Wybrany model zaufania: narzędzie uruchamiane z gałęzi PR (same-repo PR-y od autorów z prawem zapisu; fork PR-y nie dostają sekretów); ryzyko jest akceptowane świadomie i opisane w plan briefie.

## Critical Implementation Details

- **Diff w PR vs dispatch**: `actions/checkout` (pinned v4 w workflow) na `pull_request` checkoutuje merge ref, więc `git diff "origin/${BASE_REF}...HEAD"` daje zmiany PR; trzeba upewnić się, że `origin/$BASE_REF` istnieje (np. `git fetch origin "$BASE_REF"`), a `BASE_REF` pochodzi z `github.base_ref || inputs.base_ref || 'master'`. Wynik zapisywać w `$RUNNER_TEMP/pr.diff`.
- **Bezpieczne przekazanie danych PR**: tytuł i opis PR przekazywać wyłącznie przez step `env` (`PR_TITLE`, `PR_BODY`) i fallback CLI; nigdy nie interpolować `${{ github.event.pull_request.* }}` bezpośrednio w `run` i nie przekazywać opisu jako argumentu CLI. Komentarz publikować przez `gh pr comment --body-file`.
- **Brak wycieku w logach**: CLI z `--json-out` nie pisze JSON-a na stdout, a metryki idą na stderr; workflow nie może robić `cat`/`echo` na diffie, `review.json`, `comment.md` ani na `PR_TITLE`/`PR_BODY`. Artefakt `ai-review-result` jest jedynym miejscem na pełny wynik.
- **Hardening błędów**: zamienić surowy `error.message` w catch CLI na bezpieczny, zamknięty kod błędu (np. `config_error`, `invalid_input`, `timeout`, `rate_limited`, `unavailable`, `invalid_response`, `validation_error`, `io_error`, `unknown`); `ReviewError` z kodem i opcjonalnym stałym `detail` może opuszczać CLI, ale surowy komunikat providera/Zod/OS nie. Testy muszą sprawdzać, że marker w `error.message` nie pojawia się w sformatowanym błędzie.
- **Trust boundary / `workflow_dispatch`**: same-repo PR-y mają sekret; fork PR-y kończą się `config_error` (fail-closed). `workflow_dispatch` jest widoczny w Actions po merge pliku na `master`; testowy PR zostaje zamknięty bez merge, żeby nie uruchomić `deploy`.

## Faza 1: Hardening błędów CLI + testy

### Overview

Zapewnić, że błędy CLI/providera/validacji nie wypisują surowych treści (providera, promptu, diffa, odpowiedzi) do stderr/logów, a są mapowane na bezpieczne kody; pokryć mapowanie i formatowanie testami.

### Changes Required:

#### 1. Moduł bezpiecznych błędów

**File**: `tools/ai-review/src/review-errors.ts`

**Intent**: Wprowadzić zamknięty typ kodów błędów oraz klasyfikację/formatowanie błędów bez ujawniania `error.message` z zewnętrznych bibliotek.

**Contract**: Wyeksportować `ReviewErrorCode` (wartości: `config_error`, `invalid_input`, `timeout`, `rate_limited`, `unavailable`, `invalid_response`, `validation_error`, `io_error`, `unknown`), klasę `ReviewError` (z `code` i opcjonalnym stałym `detail`) oraz funkcje `classifyReviewError(error: unknown): ReviewErrorCode` i `formatReviewError(error: unknown): string`. `formatReviewError` zwraca bezpieczną linię zawierającą wyłącznie kod (i ewentualny stały `detail` z zamkniętego zbioru) — nigdy `error.message`, stack ani treści z obiektu błędu. Klasyfikacja może używać wyłącznie pól strukturalnych (`name`, `statusCode`, `code`), np. 429 → `rate_limited`, 401/403 → `config_error`, 5xx/network → `unavailable`, `AbortError`/`TimeoutError`/`ETIMEDOUT` → `timeout`, błąd walidacji → `validation_error`, błąd pliku/IO → `io_error`, pozostałe → `unknown`.

#### 2. Podpięcie hardeningu w agencie i CLI

**File**: `tools/ai-review/src/review.ts`, `tools/ai-review/src/cli.ts`

**Intent**: Zamienić rzucane surowe błędy (brak klucza, błąd providera, błąd parsowania/walidacji) na `ReviewError` i wypisywać w CLI wyłącznie bezpieczny komunikat błędu.

**Contract**: `reviewDiff` rzuca `ReviewError("config_error", "missing_api_key")` dla braku klucza; wywołanie `reviewer.generate` jest opakowane w klasyfikację błędów providera; parsowanie/walidacja wyniku rzuca `validation_error`. W `cli.ts` top-level catch wypisuje `[ai-review] ERROR ...` z `formatReviewError` i ustawia exit code 1; błędy argumentów/pliku/diffa są mapowane na `invalid_input`/`io_error`; `--help` i dotychczasowe komunikaty sukcesu (metryki na stderr) się nie zmieniają. `redactSecrets` nie jest już potrzebne do wyświetlania surowych komunikatów.

#### 3. Testy i skrypt testów

**File**: `tools/ai-review/src/review-errors.test.ts`, `tools/ai-review/package.json`

**Intent**: Pokryć klasyfikację i brak wycieku surowych treści oraz uruchamiać nowe testy razem z istniejącymi.

**Contract**: Nowy plik testów używa `node:test`/`node:assert/strict`; zawiera przypadki dla co najmniej 429, 5xx, timeout, validation, IO i fallbacku oraz test, że `formatReviewError` na błędzie z markerem w `message` nie zawiera markera ani klucza. Skrypt `test` w `tools/ai-review/package.json` uruchamia oba pliki testów jawnie: `src/render-comment.test.ts` i `src/review-errors.test.ts`.

### Success Criteria:

#### Automated Verification:

- Testy narzędzia: `npm --prefix tools/ai-review test`
- Typecheck narzędzia: `npm --prefix tools/ai-review run typecheck`
- Root lint: `npm run lint`

---

## Faza 2: Workflow `.github/workflows/ai-review.yml`

### Overview

Dodać samodzielny workflow `AI Code Review` realizujący trigger `pull_request` do `master` + `workflow_dispatch`, uruchamiający `tools/ai-review`, zapisujący artefakt i publikujący komentarz na PR.

### Changes Required:

#### 1. Plik workflow

**File**: `.github/workflows/ai-review.yml`

**Intent**: Uruchomić review na PR-ach do `master` i ręcznie, z bezpiecznymi logami, artefaktem i komentarzem tylko dla zdarzenia PR.

**Contract**: Workflow o `name: AI Code Review`; triggery: `pull_request.branches: [master]` oraz `workflow_dispatch.inputs: base_ref` (string, default `master`), `pr_title` (string, required false), `pr_body` (string, required false); uprawnienia `contents: read`, `pull-requests: write`; job `review` na `ubuntu-latest` z `timeout-minutes: 15`. Kroki:

1. `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (`# v4`) z `fetch-depth: 0`.
2. `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020` (`# v4`) z `node-version: 26`, `cache: npm`, `cache-dependency-path: tools/ai-review/package-lock.json`.
3. `npm ci` w `working-directory: tools/ai-review`.
4. Obliczenie diffa z `BASE_REF: ${{ github.base_ref || inputs.base_ref || 'master' }}`: zapewnić `origin/$BASE_REF` (np. `git fetch origin "$BASE_REF"`), zapisać `git diff "origin/$BASE_REF...HEAD"` do `$RUNNER_TEMP/pr.diff`.
5. Uruchomienie CLI w `working-directory: tools/ai-review` z env `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}`, `PR_TITLE: ${{ github.event.pull_request.title || inputs.pr_title || '' }}`, `PR_BODY: ${{ github.event.pull_request.body || inputs.pr_body || '' }}` i komendą `npm run review -- --diff-file "$RUNNER_TEMP/pr.diff" --json-out "$RUNNER_TEMP/review.json" --comment-out "$RUNNER_TEMP/comment.md"`.
6. `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (`# v4`) z `name: ai-review-result`, `path` obejmującym `${{ runner.temp }}/review.json` i `${{ runner.temp }}/comment.md`, `retention-days: 7`, `if-no-files-found: error`.
7. Komentarz: krok `if: github.event_name == 'pull_request'` z `GH_TOKEN: ${{ github.token }}`, `PR_NUMBER: ${{ github.event.pull_request.number }}`, `run: gh pr comment "$PR_NUMBER" --body-file "$RUNNER_TEMP/comment.md"`.

Workflow nie może logować treści diffa, `review.json`, `comment.md`, `PR_TITLE`/`PR_BODY`; nie modyfikuje `ci.yml` ani root `package.json`; `workflow_dispatch` nie publikuje komentarza.

### Success Criteria:

#### Automated Verification:

- Walidacja YAML: `npx prettier --check .github/workflows/ai-review.yml`
- Root lint po dodaniu workflow: `npm run lint`

#### Manual Verification:

- Przegląd workflow: triggery, uprawnienia, timeout, env, `--body-file`, brak logowania diffa/JSON/komentarza

---

## Faza 3: Minimalne docs

### Overview

Uzupełnić `README.md` i `AGENTS.md` o nowy workflow, sekret, artefakt i lokalne uruchomienie, tak aby weryfikujący i przyszli agenci mieli spójny obraz repo.

### Changes Required:

#### 1. README — sekcja AI Code Review

**File**: `README.md`

**Intent**: Opisać workflow AI Code Review, wymagany sekret, artefakt, ograniczenia free-tier i lokalne komendy narzędzia.

**Contract**: Nowa zwięzła sekcja w części CI/deployment: nazwa `.github/workflows/ai-review.yml`, triggery `pull_request` do `master` i `workflow_dispatch` (inputs), wymagany sekret GitHub `OPENROUTER_API_KEY`, artefakt `ai-review-result`, komentarz na PR, limit 50 wywołań/dobę i 1 wywołanie na PR, lokalne komendy `npm --prefix tools/ai-review install`, `npm --prefix tools/ai-review test`, `npm --prefix tools/ai-review run typecheck`, `npm --prefix tools/ai-review run review -- --diff-file tools/ai-review/fixtures/sample.diff`, odnośniki do `tools/ai-review/CRITERIA.md` i `context/changes/ci-cd-code-review/`.

#### 2. AGENTS — wzmianka o workflow i sekrecie

**File**: `AGENTS.md`

**Intent**: Zaktualizować reguły CI/sekrętów o nowy workflow i uzgodnioną granicę izolacji narzędzia.

**Contract**: W sekcji CI/sekrętów dopisać `ai-review.yml` i `OPENROUTER_API_KEY` do listy workflow/sekretów oraz jedno zdanie, że narzędzie review żyje w izolowanym `tools/ai-review` (własne `package.json`/lockfile; root `npm run verify` go nie uruchamia; testy/typecheck narzędzia uruchamiać przez `npm --prefix tools/ai-review ...`).

### Success Criteria:

#### Automated Verification:

- Prettier check: `npx prettier --check README.md AGENTS.md`

#### Manual Verification:

- Przegląd README/AGENTS pod kątem zgodności z requirements.md i workflow

---

## Faza 4: Weryfikacja końcowa i dowody 10xChampion

### Overview

Domknąć jakość (root bramki, testy/typecheck narzędzia, build/bundle, Prettier), przeprowadzić testowy PR z tej samej repo, zweryfikować logi/artefakt/komentarz i zebrać 3 zrzuty ekranu wymagane do odznaki.

### Changes Required:

#### 1. Dowody 10xChampion (manualne)

**File**: `context/changes/ci-cd-code-review/evidence/01-pipeline-view.png`, `context/changes/ci-cd-code-review/evidence/02-job-logs.png`, `context/changes/ci-cd-code-review/evidence/03-pr-review-comment.png`

**Intent**: Udokumentować działanie pipeline'u na testowym PR zgodnie z kategoriami dowodów 10xChampion.

**Contract**: Trzy zrzuty PNG: (1) widok Actions z workflow `AI Code Review` i widocznym jobem `review`, (2) logi joba `review` z bezpieczną linią metryk/werdyktem (bez sekretów/diffa), (3) komentarz z review pod testowym PR. Zrzuty nie zawierają sekretów ani danych spoza publicznego repo; po zebraniu dowodów testowy PR zostaje zamknięty bez merge.

### Success Criteria:

#### Automated Verification:

- Root verify: `npm run verify`
- Testy i typecheck narzędzia: `npm --prefix tools/ai-review test` + `npm --prefix tools/ai-review run typecheck`
- Build i bundle check: `npm run build` + `npm run check:bundle`
- Prettier check plików zmiany: `npx prettier --check "context/changes/ci-cd-code-review/*.md" .github/workflows/ai-review.yml`

#### Manual Verification:

- Sekret `OPENROUTER_API_KEY` w GitHub Actions Secrets
- Branch i testowy PR (same-repo), zamknięty bez merge po dowodach
- Przebieg workflow: job `review`, logi tylko metryki, artefakt `ai-review-result`, komentarz LLM
- 3 zrzuty ekranu 10xChampion w `context/changes/ci-cd-code-review/evidence/`
- Review implementacji przed pushem na `master` i brak sekretów w diffie/logach/komentarzu

---

## Testing Strategy

### Unit Tests:

- `tools/ai-review/src/review-errors.test.ts`: klasyfikacja 429/5xx/timeout/validation/IO/unknown oraz brak surowego `error.message`/markera w `formatReviewError`.
- `tools/ai-review/src/render-comment.test.ts`: istniejące testy renderera i walidacji pozostają zielone.

### Integration Tests:

- Brak zmian w testach integracyjnych aplikacji; `npm run verify`, `npm run build`, `npm run check:bundle` muszą przejść.
- Workflow YAML walidowany Prettierem; zachowanie na GitHubie sprawdzane manualnie na testowym PR (jedno wywołanie modelu).

### Manual Testing Steps:

1. Dodaj sekret `OPENROUTER_API_KEY` w GitHub Actions Secrets.
2. Utwórz branch i testowy PR do `master` (ta sama repo), bez merge; `workflow_dispatch` jest weryfikowany statycznie w YAML (w UI pojawi się po merge na `master`).
3. Sprawdź, że job `review` się uruchomił, logi zawierają tylko bezpieczne metryki, artefakt `ai-review-result` ma `review.json` i `comment.md`, a pod PR-em jest komentarz z werdyktem/ocenami/podsumowaniem.
4. Zapisz 3 zrzuty ekranu i zamknij testowy PR bez merge (aby nie wywołać deployu).

## Performance Considerations

- Darmowy model odpowiedział w ~60–74 s na 907-znakowym diffie; job ma `timeout-minutes: 15`. Podczas testu live `z-ai/glm-5.3:free` był rate-limited upstream, więc domyślnym modelem został darmowy router `openrouter/free` (nadpisywalny przez `--model`/`OPENROUTER_MODEL`).
- Limit free-tier: 50 requestów/dobę; workflow wykonuje 1 wywołanie na przebieg i nie ma pętli retry.
- Artefakt zawiera dwa małe pliki JSON/Markdown z retencją 7 dni.

## Migration Notes

- Brak migracji danych/modelu i brak zmian w aplikacji; nowy workflow jest samodzielny i nie zmienia `ci.yml`/deployu.
- `workflow_dispatch` pojawi się w UI Actions po merge workflow na `master` (wcześniej trigger jest dostępny tylko w definicji YAML); testowy PR używa `pull_request` i nie jest mergowany.
- PR-y z forków nie mają sekretu i kończą się fail-closed; to świadome ograniczenie MVP.

## References

- Requirements: `context/changes/ci-cd-code-review/requirements.md`
- Research: `context/changes/ci-cd-code-review/research.md`
- Tool CLI/agent: `tools/ai-review/src/cli.ts`, `tools/ai-review/src/review.ts`, `tools/ai-review/src/review-schema.ts`, `tools/ai-review/src/render-comment.ts`
- Criteria: `tools/ai-review/CRITERIA.md`
- Existing CI: `.github/workflows/ci.yml`
- Lessons: `context/foundation/lessons.md`
- Free-tier OpenRouter/artefakt: `requirements.md:44-45`, `:51-53`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Hardening błędów CLI + testy

#### Automated

- [x] 1.1 Testy narzędzia: `npm --prefix tools/ai-review test` — afe27e3
- [x] 1.2 Typecheck narzędzia: `npm --prefix tools/ai-review run typecheck` — afe27e3
- [x] 1.3 Root lint: `npm run lint` — afe27e3

### Phase 2: Workflow `.github/workflows/ai-review.yml`

#### Automated

- [x] 2.1 Walidacja YAML: `npx prettier --check .github/workflows/ai-review.yml` — 3fe1769
- [x] 2.2 Root lint po dodaniu workflow: `npm run lint` — 3fe1769

#### Manual

- [x] 2.3 Przegląd workflow: triggery, uprawnienia, timeout, env, `--body-file`, brak logowania diffa/JSON/komentarza — 3fe1769

### Phase 3: Minimalne docs

#### Automated

- [x] 3.1 Prettier check: `npx prettier --check README.md AGENTS.md` — 8a24015

#### Manual

- [x] 3.2 Przegląd README/AGENTS pod kątem zgodności z requirements.md i workflow — 8a24015

### Phase 4: Weryfikacja końcowa i dowody 10xChampion

#### Automated

- [x] 4.1 Root verify: `npm run verify` — 08d8d04
- [x] 4.2 Testy i typecheck narzędzia: `npm --prefix tools/ai-review test` + `npm --prefix tools/ai-review run typecheck` — 08d8d04
- [x] 4.3 Build i bundle check: `npm run build` + `npm run check:bundle` — 08d8d04
- [x] 4.4 Prettier check plików zmiany: `npx prettier --check "context/changes/ci-cd-code-review/*.md" .github/workflows/ai-review.yml` — 08d8d04

#### Manual

- [x] 4.5 Sekret `OPENROUTER_API_KEY` w GitHub Actions Secrets — 08d8d04
- [x] 4.6 Branch i testowy PR (same-repo), zamknięty bez merge po dowodach — 08d8d04
- [x] 4.7 Przebieg workflow: job `review`, logi tylko metryki, artefakt `ai-review-result`, komentarz LLM — 08d8d04
- [x] 4.8 3 zrzuty ekranu 10xChampion w `context/changes/ci-cd-code-review/evidence/` — 08d8d04
- [x] 4.9 Review implementacji przed pushem na `master` i brak sekretów w diffie/logach/komentarzu — 08d8d04
