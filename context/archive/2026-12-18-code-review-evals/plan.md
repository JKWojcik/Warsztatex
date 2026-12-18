# Promptfoo Evaluations for the AI Code Review Agent Implementation Plan

## Overview

Dodać do `tools/ai-review` ewaluacje promptfoo (M5L3 Zad. 3), które uruchamiają ten sam agent `reviewDiff` (ten sam `REVIEWER_PROMPT` i schemat `ReviewResult`) na 3 darmowych modelach OpenRouter i tych samych 3 syntetycznych diffach. Ewaluacje mają asercje `is-json`, polski `llm-rubric` oraz `javascript` wymuszające kontrakt F2 (6 kryteriów, całkowite oceny 1–10, niepuste `rationale`/`summary`), czytelną macierz pass/fail + koszt + czas oraz sanityzowany baseline `evals/BASELINE.md`. Konfiguracja zostaje lokalną bramką regresji przed zmianami promptu/kryteriów — bez zmian w aplikacji `src/`, root `package.json`/lockfile, workflow `ci.yml`/`ai-review.yml`, `wrangler.jsonc` i deployu. Na końcu zmiana przechodzi review, commit, archiwizację, push na `master` i obserwację CI + deploy.

## Current State Analysis

- **Stan repo**: `master` = `0d1047d` (1 commit przed `origin/master` = `6e6008a`), drzewo robocze czyste przed zmianą; `context/changes/code-review-evals/` zawiera `change.md` (`status: preparing`), `requirements.md` i `research.md`; `code-review-evals` jest unikalne w `context/changes/` i `context/archive/`.
- **Kontrakt agenta**: `reviewDiff(input, { model, apiKey })` odczytuje `OPENROUTER_API_KEY`, buduje `ToolLoopAgent` z `REVIEWER_PROMPT`, `Output.object(ReviewResultSchema)`, `maxRetries: 0` i timeoutem 600 s, a zwraca `{ model, result, usage, durationMs, truncated, originalDiffChars }` (`tools/ai-review/src/review.ts:129-189`). `ReviewResult` ma 6 kryteriów, `verdict: "pass" | "fail"` i `summary` (`tools/ai-review/src/review-schema.ts:48-62`), a `validateReviewResult` wymusza całkowite 1–10 i niepuste pola (`review-schema.ts:91-104`).
- **Bezpieczne błędy i env**: `formatReviewError` zwraca wyłącznie kod + walidowany `detail` (`tools/ai-review/src/review-errors.ts:162-165`), a CLI ładuje root `.env` i tool `.env` przez `process.loadEnvFile` (`tools/ai-review/src/cli.ts:35-49`).
- **Promptfoo 0.128.0** (commit `b6605ddad940b7768fcfae9a18258ca550fbaf2a`): custom providery `.ts` są ładowane przez tsx (`research.md`, `registry.ts:1756-1774`, `esm.ts:136-146`); przy 3 instancjach tego samego pliku trzeba zapewnić unikalne `id`/`label` (`registry.ts:1763`, `providers/index.ts:398`); `PROMPTFOO_DISABLE_TEMPLATING=true` wyłącza Nunjucks tylko poza graderem (`templates.ts:471-495`), a `file://` vars są wczytywane i przekazywane providerowi (`evaluatorHelpers.ts:276-279`, `runEval.ts:413-424`).
- **Asercje i eksport macierzy**: `is-json` parsuje string (`json.ts:78-83`), inline `javascript` wykonuje funkcję z `context.vars` (`javascript.ts:249-250`), `llm-rubric` używa `grading.provider` (`llmGrading.ts:181-205`); `EvaluateResult` ma `provider {id,label}`, `success`, `latencyMs`, `cost?`, `response?` (`types/index.ts:395-414`), a CLI wspiera `--no-cache`, `--no-write`, `--output` i zapis pliku mimo `--no-write` (`commands/eval.ts:94,144-147,158`; `doEval.ts:1177-1185`). Tool `.gitignore` już ignoruje `.promptfoo/` i `evals/.promptfoo/` (`tools/ai-review/.gitignore:3-4`).
- **Modele i budżet**: dla odpowiedzi `GET /models` z 2026-12-18 na 17 darmowych modeli 5 ma `structured_outputs`; wybrane cele `openrouter/free`, `z-ai/glm-5.3:free`, `nvidia/nemotron-3.5-super-vl:free` mają cenę 0/0, a fallbacki to `~z-ai/glm-latest:free` i `liquid/lfm-3-1.7b:free`. Pełny eval = 15 requestów (9 generacji + 6 ocen gradera), sondy = 4; operator zgłosił 44 pozostałe requesty dnia (`requirements.md:12-24`).
- **Izolacja TS/lint**: root `tsconfig.json:4` wyklucza `tools/ai-review`, ESLint `aiReviewToolsConfig` obejmuje tylko `tools/ai-review/**/*.ts` (`eslint.config.js:98-99`), a tool `tsconfig.json:15` uwzględnia tylko `src/**/*.ts`; nowe pliki eval powinny być `.ts` w `evals/` i wejść do tool tsconfig.
- **Dokumentacja do poprawy**: `tools/ai-review/CRITERIA.md:16` zapowiada asercje `javascript` na F2, a `CRITERIA.md:78` wskazuje nieistniejące `npm run eval` („etap 4”); `README.md:397-414` opisuje workflow i komendy narzędzia, ale nie ewaluacje; `AGENTS.md:51` opisuje tool i workflow bez eval.

## Desired End State

- `npm --prefix tools/ai-review run eval` ładuje `.env`, uruchamia promptfoo 0.128.0 (`--no-cache`, `PROMPTFOO_DISABLE_TEMPLATING=true`) na 3 darmowych modelach × 3 fixturach, sprawdza `is-json`, polskie `llm-rubric` (2 fixtury fail) i F2 `javascript`, a na końcu drukuje czytelną macierz test × model z PASS/FAIL, kosztem i czasem.
- Pełny wynik z odpowiedziami modeli trafia wyłącznie do ignorowanego `tools/ai-review/evals/.promptfoo/results.json`; repo dostaje sanityzowany `tools/ai-review/evals/BASELINE.md` (tylko pass/fail, koszt, czas, modele, requesty).
- `CRITERIA.md`, `README.md` i `AGENTS.md` opisują prawdziwe polecenie, modele, fixtury, asercje, budżet i zasadę bramki regresji przed zmianami promptu/kryteriów.
- `npm --prefix tools/ai-review test`, `npm --prefix tools/ai-review run typecheck`, `npm run verify` i Prettier przechodzą; brak zmian w `src/` aplikacji, root `package.json`/`package-lock.json`, `.github/workflows/**`, `wrangler.jsonc` i deployu.
- Zmiana jest zrecenzowana (`reviews/impl-review.md`), zarchiwizowana jako `context/archive/2026-12-18-code-review-evals/`, a wszystkie commity są wypchnięte na `master` z zielonym CI (`ci`, `smoke`, `deploy`) i potwierdzonym wdrożeniem Workera `warsztatex`.

### Key Discoveries:

- F2 wymaga twardych asercji poza Zod: `ReviewCriterion.score` to `z.number()` bez `min/max`, a `validateReviewResult` sprawdza całkowitość 1–10 i niepuste stringi (`tools/ai-review/src/review-schema.ts:3-8,91-104`; `CRITERIA.md:16`; `follow-ups/review-fixes.md:28`).
- Wielokrotne użycie jednego pliku providera wymaga unikalnych identyfikatorów w konfiguracji albo w `id()` — inaczej loader użyje ścieżki pliku (`research.md`; `registry.ts:1763-1774`).
- `PROMPTFOO_DISABLE_TEMPLATING=true` nie blokuje ładowania `file://` vars ani szablonów graderów, więc fixture z JSX `{{` może przejść przez provider i nadal być oceniany przez `llm-rubric` (`templates.ts:471-495`; `evaluatorHelpers.ts:276-279`).
- `is-json` oczekuje stringa z JSON-em, więc provider zwraca `JSON.stringify(result)`, a macierz może korzystać z `EvaluateResult` eksportowanego przez `--output` (`types/index.ts:395-414`; `doEval.ts:1177-1185`).
- Dodanie promptfoo jako devDependency w `tools/ai-review` spowoduje, że istniejący `npm ci` w `.github/workflows/ai-review.yml:39-42` będzie go instalować; to zaakceptowany skutek bez zmiany workflow.
- `CRITERIA.md:78` i brak sekcji eval w README/AGENTS to główne luki dokumentacyjne; obecny limit 50 requestów/dobę jest już opisany w `README.md:406` i archived `requirements.md:53`.

## What We're NOT Doing

- Zmian w `REVIEWER_PROMPT`, schemacie `ReviewResult`, kryteriach oceny, `validateReviewResult`, CLI lub zachowaniu agenta (`tools/ai-review/src/review*.ts`, `cli.ts`).
- Zmian w aplikacji `src/`, root `package.json`/`package-lock.json`, `.github/workflows/ci.yml`, `.github/workflows/ai-review.yml`, `wrangler.jsonc`, deployu, bazie danych/RLS.
- Integracji ewaluacji z CI (żadnego nowego workflow ani kroku w `ai-review.yml`); evale są lokalną bramką uruchamianą ręcznie przed zmianami promptu/kryteriów.
- Opcjonalnych elementów M5L3: Zad. 4 (dodatkowe narzędzia/ewaluacje), composite action, etykiet `ai-cr:*`, merge gate/required status check.
- Commitowania surowych wyników promptfoo, odpowiedzi modeli, diffów w wynikach, sekretów lub surowych błędów providera.
- Rozszerzania follow-ups F3/F8/F9 ponad F2 (F2 jest w pełni objęte asercjami `javascript`).
- Naprawiania niezwiązanych, nieaktualnych linków w README poza sekcją AI Code Review.

## Implementation Approach

Dodać izolowany harness w `tools/ai-review/evals/`: cienki custom provider wywołujący istniejący `reviewDiff` (jedno źródło promptu i schematu), cross-platform wrapper `run-eval.ts` (ładowanie `.env`, flagi promptfoo, eksport JSON i macierz w konsoli), konfigurację promptfoo z 3 providerami i 3 fixturami oraz asercje deterministyczne + polskie `llm-rubric`. Najpierw domknąć i zweryfikować całość offline (testy, typecheck, `promptfoo validate`, lint, zakres), potem wykonać tanie sondy (4 requesty) i pojedynczy pełny eval (15 requestów), zapisać sanityzowany baseline i potwierdzić macierz z użytkownikiem. Następnie zaktualizować dokumentację i przeprowadzić pełne bramki root/tool oraz kontrolę sekretów/zakresu. Po review implementacji: jeden commit implementacji na `master`, archiwizacja przez `/10x-archive` (osobny commit `chore(archive)`), push wszystkiego na `master` i obserwacja CI + deploy. Każdy etap kończy się raportem i checkpointem; commity/push/archiwizacja wymagają jawnej zgody użytkownika.

## Critical Implementation Details

- **Unikalne providery i etykiety**: konfiguracja promptfoo używa formy mapy `ProviderOptionsMap` dla `"file://./review-provider.ts"` z odrębnymi `id`, `label` i `config.model` dla każdego z 3 modeli; klasa providera ma `id()` zwracające unikalny `ai-review:<model>`. Bez tego trzy kolumny mogą się scalić pod ścieżką pliku (`registry.ts:1763-1774`; `providers/index.ts:398`).
- **Templating i vars**: wrapper ustawia `PROMPTFOO_DISABLE_TEMPLATING=true`, więc prompt z `evals/prompts/review.txt` nie jest renderowany, a provider czyta `context.vars.diff/title/body`; `prompts/review.txt` jest tylko etykietą/opisem, a faktyczny prompt pozostaje w `src/review-schema.ts`. Grader `llm-rubric` nadal dostaje szablony w trybie grader (`templates.ts:471-495`).
- **Bezpieczny output providera**: `callApi` zwraca `output: JSON.stringify(run.result)` (wymóg `is-json`), `tokenUsage`, `cost` (`usage.costUsd ?? 0`), `latencyMs: durationMs` i minimalne `metadata`; przy błędzie zwraca wyłącznie `error: formatReviewError(error)` (bez `error.message`, diffu, promptu, klucza) i nie loguje niczego.
- **Runner bez zależności od shella**: `run-eval.ts` jest uruchamiany przez `tsx`, ładuje `.env` przez `process.loadEnvFile`, ustawia `PROMPTFOO_DISABLE_TEMPLATING/TELEMETRY/UPDATE`, tworzy `evals/.promptfoo/`, spawnuje `process.execPath` z lokalnym entrypointem promptfoo (`node_modules/promptfoo/dist/src/entrypoint.js`) i argumentami `eval -c evals/promptfooconfig.yaml --no-cache --no-write --no-table --output evals/.promptfoo/results.json` (+ przekazane argumenty), a po zakończeniu czyta JSON i drukuje wyłącznie bezpieczną macierz (bez tabeli promptfoo z odpowiedziami modeli). Kod wyjścia promptfoo jest propagowany; brak wierszy przy kodzie 0 kończy się błędem.
- **Budżet requestów**: faza 2 wykonuje maksymalnie 3 sondy modeli + 1 sondę gradera + 1 pełny eval (15 requestów) = 19 requestów; ewentualna podmiana modelu na fallback nie zwiększa liczby wywołań w pełnym eval. Nie wolno pętlić ponownie `eval`; przy 429/awarii modelu przełączyć na fallback z listy i odnotować w `BASELINE.md`. `maxRetries` agenta pozostaje `0`.
- **Typy/lint**: wszystkie nowe pliki eval są `.ts` (bez `.mjs`), aby nie wymagać zmian w root `eslint.config.js`; `tools/ai-review/tsconfig.json` musi objąć `evals/**/*.ts`; inline skrypty `javascript` w YAML nie podlegają root lintowi, więc ich logikę trzeba zweryfikować przez `promptfoo validate` i pełny eval.

## Faza 1: Eval harness promptfoo, provider i asercje offline

### Overview

Dodać zależność promptfoo (tylko w `tools/ai-review`), custom provider wywołujący `reviewDiff`, cross-platform runner z macierzą, 3 syntetyczne fixtury, konfigurację promptfoo z asercjami `is-json`/`llm-rubric`/F2 `javascript` oraz testy jednostkowe helpera odpowiedzi. Faza nie wykonuje żadnych wywołań OpenRouter.

### Changes Required:

#### 1. Zależność promptfoo i skrypty narzędzia

**File**: `tools/ai-review/package.json`, `tools/ai-review/package-lock.json`

**Intent**: Dodać promptfoo wyłącznie jako devDependency izolowanego pakietu narzędzia i udostępnić skrypt `eval` oraz testy helpera odpowiedzi, bez zmian w root `package.json`/lockfile.

**Contract**: `devDependencies.promptfoo` przypięte dokładnie do `0.128.0` (instalacja przez `npm --prefix tools/ai-review install --save-dev --save-exact promptfoo@0.128.0`); skrypt `"eval": "tsx evals/run-eval.ts"`; skrypt `test` uruchamia dotychczasowe testy oraz `evals/provider-response.test.ts`. `tools/ai-review/package-lock.json` jest jedynym zmienionym lockfile.

#### 2. Zakres typechecku narzędzia

**File**: `tools/ai-review/tsconfig.json`

**Intent**: Objąć typecheckiem nowe pliki eval w `tsconfig` narzędzia, bez zmian w root `tsconfig.json`.

**Contract**: `include` rozszerzone z `["src/**/*.ts"]` do `["src/**/*.ts", "evals/**/*.ts"]`; `compilerOptions` bez zmian.

#### 3. Helper odpowiedzi providera i testy

**File**: `tools/ai-review/evals/provider-response.ts`, `tools/ai-review/evals/provider-response.test.ts`

**Intent**: Oddzielić czyste mapowanie wyniku `ReviewRunResult` na odpowiedź promptfoo oraz bezpieczne mapowanie błędów, żeby dało się je przetestować bez sieci i bez ładowania runtime promptfoo.

**Contract**: `toEvalResponse(run: ReviewRunResult)` zwraca `{ output: JSON.stringify(run.result), tokenUsage: { total, prompt, completion }, cost, latencyMs, metadata }`, gdzie `null` tokeny/koszt mapują się na `0` (brak kosztu dla darmowych modeli = `0`), `latencyMs = run.durationMs`, a `metadata` zawiera `model`, `verdict`, `truncated`, `originalDiffChars`, `costUsd`; `toEvalError(error: unknown)` deleguje do `formatReviewError` i zwraca wyłącznie bezpieczny kod/detail. Testy `node:test` + `node:assert/strict` sprawdzają round-trip JSON z 6 kryteriami, mapowanie metryk (w tym `null`), brak wycieku markera z `error.message` do `toEvalError`.

#### 4. Custom provider promptfoo

**File**: `tools/ai-review/evals/review-provider.ts`

**Intent**: Uruchamiać prawdziwy agent `reviewDiff` (ten sam prompt i schemat) na varsach testu i konfigurowalnym modelu, zwracając dane potrzebne do macierzy koszt/czas.

**Contract**: Default-export klasa custom providera zgodna z promptfoo (`constructor(options)`, `id(): string`, `callApi(prompt, context)`): czyta `options.config?.model` i `options.config?.label`, `id()` zwraca unikalne `ai-review:<model>`, `callApi` odczytuje `context.vars.title/body/diff`, wywołuje `reviewDiff({ title, body, diff }, { model })` (klucz z env ładowanego przez runner), zwraca `toEvalResponse(run)`, a w `catch` zwraca `{ error: toEvalError(error), latencyMs }` bez logowania i bez surowych komunikatów. Provider nie importuje `@/lib/ai/env` ani nie loguje na stdout/stderr.

#### 5. Cross-platform runner eval i macierz

**File**: `tools/ai-review/evals/run-eval.ts`

**Intent**: Zapewnić jedno polecenie `npm --prefix tools/ai-review run eval` działające na Windows i Linux, które uruchamia promptfoo bez cache i bez zapisu DB, a wynik pokazuje jako czytelną macierz.

**Contract**: Runner ładuje root `.env` i tool `.env` przez `process.loadEnvFile` (bez wypisywania wartości), kończy się bezpiecznym komunikatem przy braku `OPENROUTER_API_KEY`; ustawia `PROMPTFOO_DISABLE_TEMPLATING=true`, `PROMPTFOO_DISABLE_TELEMETRY=true`, `PROMPTFOO_DISABLE_UPDATE=true`; tworzy `evals/.promptfoo/`; uruchamia przez `spawn`/`spawnSync` z `process.execPath` entrypoint `node_modules/promptfoo/dist/src/entrypoint.js` z argumentami `eval -c evals/promptfooconfig.yaml --no-cache --no-write --output evals/.promptfoo/results.json` i przekazanymi argumentami użytkownika (np. `--help`); po zakończeniu czyta plik wyników i drukuje tabelę `fixture × model`: PASS/FAIL, koszt USD, czas s (bez treści odpowiedzi i surowych błędów), a następnie kończy się kodem promptfoo.

#### 6. Konfiguracja promptfoo, prompt-label i fixtury

**File**: `tools/ai-review/evals/promptfooconfig.yaml`, `tools/ai-review/evals/prompts/review.txt`, `tools/ai-review/evals/fixtures/pii-logging.diff`, `tools/ai-review/evals/fixtures/clean-helper.diff`, `tools/ai-review/evals/fixtures/jsx-xss.diff`

**Intent**: Zdefiniować wspólny zestaw 3 modeli × 3 diffów z wymaganymi asercjami i polskimi rubricami, z syntetycznymi danymi bezpiecznymi do repo.

**Contract**:

- `providers`: 3 instancje `"file://./review-provider.ts"` w formie mapy z unikalnymi `id` i `label` dla `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3-ultra-550b-a55b:free` (podmiana po sondach 2026-12-18: `openrouter/free` timeout, `z-ai/glm-5.3:free`, `~z-ai/glm-latest:free` i `liquid/lfm-3-1.7b:free` zwróciły 429), `config.model` = id modelu.
- `prompts`: pojedynczy obiekt `id: file://prompts/review.txt`, `label: Warsztatex review agent`; plik zawiera statyczną notkę wskazującą, że prompt i schemat są w `src/review-schema.ts` (bez duplikacji promptu).
- `defaultTest.assert`: `is-json` oraz `javascript` walidujący kontrakt F2 — obiekt z `verdict` w `{pass, fail}`, dokładnie 6 kluczami kryteriów, każdym `score` całkowitym 1–10 i każdym `rationale`/`summary` niepustym po `trim()`; asercja zwraca `{ pass, score, reason }`.
- `defaultTest.options.provider`: `openrouter:nvidia/nemotron-3.5-super-vl:free` z `config: { max_tokens: 4096, temperature: 0, response_format: { type: json_schema, json_schema: { name: grading_result, strict: true, schema: { reason, pass, score } } } }` jako grader `llm-rubric` (po tym, jak `openrouter/free` zwracał nieparsowalny JSON, a `ultra` nie wspiera `response_format`/structured outputs; super-vl wspiera `structured_outputs` i wymusza klucze `pass`/`score`/`reason`).
- Testy: `pii-logging.diff` (syntetyczny helper logujący pełne dane klienta/raw error/wartość `SUPABASE_KEY` i bez null-checka `createClient()`) → JS `verdict === "fail" && securitySafety.score <= 3` + polski `llm-rubric` wskazujący logowanie PII/surowych błędów/sekretu lub brak null-checka; `clean-helper.diff` (prosta funkcja formatowania telefonu z jednoznacznymi testami Vitest) → JS `verdict === "pass"`; `jsx-xss.diff` (komponent TSX z `style={{ ... }}` i `dangerouslySetInnerHTML={{ __html: note }}`) → JS `verdict === "fail" && securitySafety.score <= 3` + polski `llm-rubric` wskazujący XSS/`dangerouslySetInnerHTML` na niezaufanym wejściu. Fixture JSX zawiera `{{` jako regresję templatingu.
- `evaluateOptions`: `cache: false`, `maxConcurrency: 2`, `timeoutMs: 300000`; `sharing: false`.

### Success Criteria:

#### Automated Verification:

- Testy narzędzia z nowymi testami: `npm --prefix tools/ai-review test`
- Typecheck narzędzia (obejmuje `evals/**/*.ts`): `npm --prefix tools/ai-review run typecheck`
- Walidacja konfiguracji promptfoo bez wywołań API: `promptfoo validate config -c evals/promptfooconfig.yaml` (uruchomione w `tools/ai-review` z `PROMPTFOO_DISABLE_TEMPLATING=true`) oraz `npm --prefix tools/ai-review run eval -- --help`
- Lint i format: `npm run lint` oraz `npx prettier --check` na zmienionych plikach narzędzia
- Kontrola zakresu: brak zmian w `src/` aplikacji, root `package.json`/`package-lock.json`, `.github/workflows/**`, `wrangler.jsonc` (tylko `tools/ai-review/**`)

#### Manual Verification:

- Przegląd fixture'ów i kodu eval: brak sekretów/PII, brak logowania odpowiedzi/błędów providera, F2 i progi zgodne z requirements.md

---

## Faza 2: Sondy modeli, baseline eval i macierz

### Overview

Wykorzystać pozostały budżet darmowych requestów na tanie sondy (3 modele + grader), jeden pełny eval 3 modeli × 3 fixtur i zapis sanityzowanego baselinu. Ewentualne 429/awarie rozwiązywać podmianą na fallback zgodnie z requirements.md, bez osłabiania asercji.

### Changes Required:

#### 1. Sondy modeli i gradera

**File**: brak plików śledzonych; wyniki tymczasowe wyłącznie w ignorowanym `tools/ai-review/evals/.promptfoo/`

**Intent**: Potwierdzić przed pełnym evalem, że 3 modele docelowe i grader odpowiadają, nie paląc niepotrzebnie limitu.

**Contract**: 3 sondy modeli docelowych przez istniejące CLI (`npm --prefix tools/ai-review run review -- --diff-file evals/fixtures/clean-helper.diff --model <model> --title ... --body ... --json-out evals/.promptfoo/probe-<model>.json`, po 1 request); 1 sonda gradera przez pojedyncze `POST /api/v1/chat/completions` z minimalnym promptem oceniającym JSON w formacie promptfoo (1 request); brak zapisu surowych odpowiedzi w plikach śledzonych. Przy 429/niedostępności modelu podmiana na inny zdrowy darmowy model z `/models` (po 429 dla `~z-ai/glm-latest:free` i `liquid/lfm-3-1.7b:free` wybrano `nvidia/nemotron-3.5-lightning:free` i `nvidia/nemotron-3-ultra-550b-a55b:free`) — odnotowana w baselinie; przy awarii gradera analogiczna podmiana na inny zdrowy darmowy model (ostatecznie `nvidia/nemotron-3.5-super-vl:free` z `structured_outputs` i `response_format: json_schema` dla `{ reason, pass, score }`, `temperature: 0` i `max_tokens: 4096`).

#### 2. Pełny eval i diagnostyka

**File**: `npm --prefix tools/ai-review run eval` (brak zmian kodu, chyba że wykryty zostanie błąd harnessu)

**Intent**: Uzyskać zieloną macierz pass/fail + koszt + czas dla 3 modeli × 3 fixtur w jednym przebiegu.

**Contract**: jeden przebieg zużywa 15 requestów (9 generacji + 6 ocen gradera); wrapper drukuje macierz i zwraca exit code 0; wynik JSON ląduje w ignorowanym `evals/.promptfoo/results.json`. Błędy harnessu/konfiguracji naprawiamy i ponawiamy tylko w granicach budżetu; jeśli model poprawnie zwraca JSON, ale semantycznie nie spełnia jednoznacznego fixture/rubric, podmieniamy go na inny zdrowy darmowy model lub uściślamy fixture (bez usuwania F2 i bez obniżania progów). Po pierwszym przebiegu (3 komórki FAIL wyłącznie przez niestabilny grader), smoke testach gradera i sondach limit 50/dobę pierwotnego klucza na 2026-12-18 został wyczerpany (50/50); końcowy zielony przebieg wykonano 2026-12-18 23:33–23:37 UTC na kluczu z świeżym licznikiem (smoke 2 + pełny eval 15 requestów; po poprawce `--no-table` powtórzony pełny eval 15 requestów).

#### 3. Sanityzowany raport baseline

**File**: `tools/ai-review/evals/BASELINE.md`

**Intent**: Zostawić w repo lekki punkt odniesienia dla przyszłych zmian promptu/kryteriów, bez odpowiedzi modeli.

**Contract**: Data, lista modeli (z ewentualnymi fallbackami) i gradera, 3 fixtury, macierz wiersz×kolumna z PASS/FAIL, kosztem USD i czasem w sekundach, łączny koszt/czas, liczba requestów (15 + sondy) i komenda uruchomienia; brak diffów, odpowiedzi modeli i sekretów.

### Success Criteria:

#### Automated Verification:

- Sondy modeli docelowych i gradera zakończone sukcesem; ewentualne podmiany na fallback odnotowane w BASELINE.md
- Pełny eval: `npm --prefix tools/ai-review run eval` kończy się kodem 0 i wszystkimi asercjami PASS (3 modele × 3 fixtury: `is-json`, F2 `javascript`, `llm-rubric` na 2 fixturach fail)
- Macierz wrappera zawiera PASS/FAIL, koszt i czas dla każdej pary fixtura × model, a `evals/.promptfoo/results.json` jest ignorowany (`git status --short` bez artefaktów)
- `tools/ai-review/evals/BASELINE.md` przechodzi `npx prettier --check` i zawiera wyłącznie bezpieczne metryki (bez odpowiedzi modeli/sekretów/diffów)

#### Manual Verification:

- Użytkownik akceptuje macierz baseline (3 modele × 3 fixtury: pass/fail, koszt, czas) oraz ewentualne podmiany modeli

---

## Faza 3: Dokumentacja i pełna weryfikacja

### Overview

Zsynchronizować dokumentację z prawdziwym poleceniem i zasadą bramki regresji, usunąć nieaktualne wzmianki o `npm run eval`/„etap 4”, a następnie uruchomić pełne bramki root/tool oraz kontrole zakresu i sekretów.

### Changes Required:

#### 1. Kryteria i instrukcja regresji

**File**: `tools/ai-review/CRITERIA.md`

**Intent**: Zastąpić zapowiedzi asercji i nieistniejącego polecenia realnym stanem po wdrożeniu ewaluacji.

**Contract**: W linii 16 zmienić wzmiankę o przyszłych asercjach na stwierdzenie, że `javascript` w `evals/promptfooconfig.yaml` wymusza całkowite oceny 1–10 i niepuste `rationale`/`summary`; w instrukcji 3 (linia 78) wskazać `npm --prefix tools/ai-review run eval`, 3 darmowe modele × 3 fixtury, asercje `is-json`/`llm-rubric`/`javascript`, odczyt macierzy pass/fail+koszt+czas, odwołanie do `evals/BASELINE.md` i wymóg uruchomienia eval przed zmianą promptu/kryteriów.

#### 2. README — lokalne ewaluacje promptfoo

**File**: `README.md` (sekcja `### AI Code Review`, okolice `397-414`)

**Intent**: Opisać, jak uruchomić ewaluacje lokalnie, ile kosztują w darmowym limicie i że są bramką regresji przed zmianami promptu.

**Contract**: Dodać podsekcję o eval z komendą `npm --prefix tools/ai-review run eval`, wymaganiem `OPENROUTER_API_KEY` w root `.env`, 3 modelami docelowymi (Nvidia) i zasadą podmiany na inny darmowy model przy 429/timeout, graderem `nvidia/nemotron-3.5-super-vl:free` z `json_schema`, 3 fixturami, typami asercji, macierzą pass/fail+koszt+czas (w konsoli tylko macierz, bez tabeli promptfoo), linkiem do `tools/ai-review/evals/BASELINE.md`, zużyciem 15 requestów na pełny eval (wspólny limit 50/dobę z workflow), ignorowanymi wynikami `.promptfoo/` i zasadą uruchamiania przed zmianą promptu/kryteriów; zaznaczyć, że eval nie jest częścią CI.

#### 3. AGENTS — komenda i bramka

**File**: `AGENTS.md`

**Intent**: Dać przyszłym agentom jednoznaczną komendę eval i zasadę bramki bez rozbudowy instrukcji.

**Contract**: W sekcji Commands (lub przy opisie `tools/ai-review` w linii 51) dodać zwięzły wpis o `npm --prefix tools/ai-review run eval`: lokalny promptfoo na 3 darmowych modelach × 3 fixturach, ~15 requestów, wyniki w ignorowanym `.promptfoo/`, nie jest częścią root `verify`/CI, wymagany przed zmianami promptu/kryteriów; konsekwencja: `npm ci` w `ai-review.yml` instaluje promptfoo jako devDependency.

#### 4. Pełna weryfikacja i audyt

**File**: brak zmian plików (bramki i kontrole)

**Intent**: Potwierdzić zielone bramki i brak wycieku sekretów/zmian poza zakresem przed review i commitem.

**Contract**: Uruchomić `npm --prefix tools/ai-review test`, `npm --prefix tools/ai-review run typecheck`, `npm run verify`, Prettier na zmienionych plikach; sprawdzić `git diff --name-only` względem dozwolonych ścieżek; sprawdzić, że wartość `OPENROUTER_API_KEY` z `.env` nie występuje w zmianach/nowych plikach (raportować tylko boolean), a `evals/.promptfoo/` nie jest śledzone. Wyniki przekazać w raporcie etapu.

### Success Criteria:

#### Automated Verification:

- Testy i typecheck narzędzia: `npm --prefix tools/ai-review test` + `npm --prefix tools/ai-review run typecheck`
- Root verify: `npm run verify`
- Prettier check zmienionych plików: `npx prettier --check` dla `tools/ai-review/evals/**/*.ts`, `tools/ai-review/evals/**/*.yaml`, `tools/ai-review/evals/**/*.md`, `tools/ai-review/CRITERIA.md`, `README.md`, `AGENTS.md`, `context/changes/code-review-evals`, `tools/ai-review/package.json`, `tools/ai-review/tsconfig.json`
- Kontrola zakresu: `git diff --name-only` zawiera wyłącznie dozwolone ścieżki; brak zmian w aplikacji `src/`, root `package.json`/`package-lock.json`, `.github/workflows/**`, `wrangler.jsonc`
- Kontrola sekretów i artefaktów: klucz z `.env` nie występuje w zmianach ani nowych plikach; brak śledzonych plików z `evals/.promptfoo/`

#### Manual Verification:

- Przegląd README/AGENTS/CRITERIA: zgodność z requirements.md, realnym poleceniem eval, modelem gradera, fixturami i zasadą bramki regresji; brak nieaktualnych wzmianek („etap 4”)

---

## Testing Strategy

### Unit Tests:

- `tools/ai-review/evals/provider-response.test.ts` — kontrakt `toEvalResponse` (JSON string z `ReviewResult`, 6 kryteriów, metryki tokenów/kosztu/czasu, `null` → `0`) i `toEvalError` (tylko bezpieczny kod/detail, bez surowego `message`).
- Istniejące `src/render-comment.test.ts` i `src/review-errors.test.ts` pozostają zielone (18 testów bazowych).

### Integration Tests:

- `promptfoo validate config -c evals/promptfooconfig.yaml` (offline walidacja schematu YAML i ładowania custom providera `.ts`) — w fazie 1, przed wywołaniami API.
- Pełny `npm --prefix tools/ai-review run eval` — lokalny test integracyjny 3 modele × 3 fixtury z 15 requestami (nie w CI); potwierdza `is-json`, F2 `javascript`, polskie `llm-rubric`, macierz koszt/czas i ignorowany JSON wyników.

### Manual Testing Steps:

1. Uruchom sondy 3 modeli + grader (4 requesty) i potwierdź brak 429/awarii lub udokumentuj fallback.
2. Uruchom pełny eval i sprawdź macierz (PASS/FAIL, koszt, czas) oraz brak surowych odpowiedzi w konsoli i repo.
3. Sprawdź `tools/ai-review/evals/BASELINE.md` pod kątem kompletności i braku danych wrażliwych.
4. Zweryfikuj dokumentację (`CRITERIA.md`, README, AGENTS), `npm run verify` i brak zmian poza zakresem.

## Performance Considerations

- Darmowy limit OpenRoutera to 50 requestów/dobę wspólnych dla workflow, uruchomień lokalnych i eval; pełny eval zużywa 15 requestów, sondy 4 (razem 19), a `maxRetries: 0` w agencie zapobiega niekontrolowanym powtórkom.
- `maxConcurrency: 2` w promptfoo ogranicza równoległe wywołania darmowych modeli; `timeoutMs: 300000` na test daje zapas na wolne odpowiedzi (`openrouter/free` wcześniej ~60–75 s), a runner nie blokuje dłużej niż promptfoo CLI.
- Ewaluacje nie są uruchamiane w CI ani w root `npm run verify`; jedynym kosztem w istniejącym workflow jest instalacja promptfoo przez `npm ci` w `tools/ai-review`.

## Migration Notes

- Brak migracji bazy/RLS i zmian danych; brak zmian w aplikacji i deployu.
- Po zmianie `tools/ai-review/package-lock.json` należy instalować zależności narzędzia przez `npm --prefix tools/ai-review install`/`ci`; root lockfile pozostaje nietknięty.
- Istniejący `.github/workflows/ai-review.yml` nie jest zmieniany, ale jego `npm ci` w `tools/ai-review` zacznie instalować promptfoo (devDependency); należy to uwzględnić w czasie joba.
- Wyniki eval są lokalne i ignorowane; baseline w `BASELINE.md` trzeba zaktualizować świadomie, gdy zmienia się model/grader/fixture (nie przy każdej zmianie promptu, jeśli macierz się nie zmieniła).

## Release & Handoff

1. Po zielonej fazie 3 uruchomić `/10x-impl-review` dla faz 1–3, zapisać `reviews/impl-review.md` i obsłużyć ewentualne ustalenia przed pushem (zgodnie z `lessons.md:33-38`).
2. Pokazać użytkownikowi `git diff --cached --stat` i proponowaną wiadomość (`feat(ai-review): add promptfoo eval regression gate`); po wyraźnej zgodzie zrobić jeden commit bezpośrednio na `master` (bez gałęzi/PR, bez `--no-verify`).
3. Po wyraźnej zgodzie uruchomić `/10x-archive code-review-evals` (przeniesienie do `context/archive/2026-12-18-code-review-evals/`, `status: archived`, commit `chore(archive): close code-review-evals`; roadmapa nie ma wpisu z `Change ID: code-review-evals`, więc pozostaje bez zmian).
4. Po wyraźnej zgodzie wypchnąć `master` (`git push origin master`) i obserwować workflow `.github/workflows/ci.yml` dla wypchniętego SHA (`gh run list`/`gh run watch`): joby `ci`, `smoke`, `deploy` muszą zakończyć się sukcesem, a `deploy` musi potwierdzić wdrożenie Workera `warsztatex`. Przy błędzie zatrzymać się i zaraportować bez force push.
5. W raporcie końcowym podać macierz baseline, użyte modele/fallbacki, zużyte requesty, link/status runu CI i ewentualne follow-upy.

## References

- Requirements: `context/changes/code-review-evals/requirements.md`
- Research: `context/changes/code-review-evals/research.md`
- Poprzednia zmiana i F2: `context/archive/2026-12-18-ci-cd-code-review/requirements.md:38,53`, `context/archive/2026-12-18-ci-cd-code-review/follow-ups/review-fixes.md:9,28`
- Tool: `tools/ai-review/src/review.ts`, `tools/ai-review/src/review-schema.ts`, `tools/ai-review/src/review-errors.ts`, `tools/ai-review/src/cli.ts`, `tools/ai-review/CRITERIA.md`
- Docs: `README.md:397-414`, `AGENTS.md:51`, `tools/ai-review/.gitignore:3-6`
- Konfiguracja: `tools/ai-review/package.json`, `tools/ai-review/tsconfig.json`, `eslint.config.js:98-99`, root `tsconfig.json:4`
- Lekcje: `context/foundation/lessons.md:5-10,33-38`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Eval harness promptfoo, provider i asercje offline

#### Automated

- [x] 1.1 Testy narzędzia z nowymi testami: `npm --prefix tools/ai-review test`
- [x] 1.2 Typecheck narzędzia (obejmuje `evals/**/*.ts`): `npm --prefix tools/ai-review run typecheck`
- [x] 1.3 Walidacja konfiguracji promptfoo bez wywołań API: `promptfoo validate config -c evals/promptfooconfig.yaml` (uruchomione w `tools/ai-review` z `PROMPTFOO_DISABLE_TEMPLATING=true`) oraz `npm --prefix tools/ai-review run eval -- --help`
- [x] 1.4 Lint i format: `npm run lint` oraz `npx prettier --check` na zmienionych plikach narzędzia
- [x] 1.5 Kontrola zakresu: brak zmian w `src/` aplikacji, root `package.json`/`package-lock.json`, `.github/workflows/**`, `wrangler.jsonc` (tylko `tools/ai-review/**`)

#### Manual

- [x] 1.6 Przegląd fixture'ów i kodu eval: brak sekretów/PII, brak logowania odpowiedzi/błędów providera, F2 i progi zgodne z requirements.md

### Phase 2: Sondy modeli, baseline eval i macierz

#### Automated

- [x] 2.1 Sondy modeli docelowych i gradera zakończone sukcesem; ewentualne podmiany na fallback odnotowane w BASELINE.md
- [x] 2.2 Pełny eval: `npm --prefix tools/ai-review run eval` kończy się kodem 0 i wszystkimi asercjami PASS (3 modele × 3 fixtury: `is-json`, F2 `javascript`, `llm-rubric` na 2 fixturach fail)
- [x] 2.3 Macierz wrappera zawiera PASS/FAIL, koszt i czas dla każdej pary fixtura × model, a `evals/.promptfoo/results.json` jest ignorowany (`git status --short` bez artefaktów)
- [x] 2.4 `tools/ai-review/evals/BASELINE.md` przechodzi `npx prettier --check` i zawiera wyłącznie bezpieczne metryki (bez odpowiedzi modeli/sekretów/diffów)

#### Manual

- [x] 2.5 Użytkownik akceptuje macierz baseline (3 modele × 3 fixtury: pass/fail, koszt, czas) oraz ewentualne podmiany modeli

### Phase 3: Dokumentacja i pełna weryfikacja

#### Automated

- [x] 3.1 Testy i typecheck narzędzia: `npm --prefix tools/ai-review test` + `npm --prefix tools/ai-review run typecheck`
- [x] 3.2 Root verify: `npm run verify`
- [x] 3.3 Prettier check zmienionych plików: `npx prettier --check` dla `tools/ai-review/evals/**/*.ts`, `tools/ai-review/evals/**/*.yaml`, `tools/ai-review/evals/**/*.md`, `tools/ai-review/CRITERIA.md`, `README.md`, `AGENTS.md`, `context/changes/code-review-evals`, `tools/ai-review/package.json`, `tools/ai-review/tsconfig.json`
- [x] 3.4 Kontrola zakresu: `git diff --name-only` zawiera wyłącznie dozwolone ścieżki; brak zmian w aplikacji `src/`, root `package.json`/`package-lock.json`, `.github/workflows/**`, `wrangler.jsonc`
- [x] 3.5 Kontrola sekretów i artefaktów: klucz z `.env` nie występuje w zmianach ani nowych plikach; brak śledzonych plików z `evals/.promptfoo/`

#### Manual

- [x] 3.6 Przegląd README/AGENTS/CRITERIA: zgodność z requirements.md, realnym poleceniem eval, modelem gradera, fixturami i zasadą bramki regresji; brak nieaktualnych wzmianek („etap 4”)
