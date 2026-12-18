# Quality-Gates Wiring & Cookbook Implementation Plan

## Overview

Zamknąć rollout Phase 4 z `context/foundation/test-plan.md`: wpiąć istniejący zestaw Playwright E2E w CI (job `smoke`) i lokalny loop bez live providerów AI/STT, dodać wskaźnik do `test-plan.md` oraz lokalny skrót weryfikacji w regułach agenta, zaktualizować README i domknąć `test-plan.md` (§4–§8) bez zmiany polityki §7.

## Current State Analysis

- **CI**: `.github/workflows/ci.yml` ma joby `ci` (`:10-36`), `smoke` (`:38-75`) i `deploy` (`:77-156`); wszystkie istniejące bramki są wpięte (lint, Vitest, `astro check`, build, `check:bundle`, pgTAP, świeżość typów, `smoke`, `test:http`), ale w całym pliku nie ma kroku Playwright, instalacji przeglądarki ani zmiennych `E2E_*`.
- **Playwright**: `playwright.config.ts:13-42` ma projekty `setup` + `chromium` i `webServer` `npm run build && npm run preview -- --port ${PORT}` z `reuseExistingServer: !process.env.CI` (`:37`). W CI `reuseExistingServer` jest `false`, a job `smoke` już buduje (`:64`) i uruchamia preview na 4321 w tym samym kroku co smoke i `test:http` (`:65-73`).
- **Konto E2E**: `tests/e2e/auth.setup.ts:6-10` wymaga istniejącego konta z `E2E_USERNAME`/`E2E_PASSWORD`; `supabase/config.toml:209` ma `enable_confirmations = false`, a `POST /api/auth/signup` zwraca sesję i `302 /` (`src/pages/api/auth/signup.ts:32,39`); `scripts/smoke.mjs:267-270` pokazuje sprawdzony wzorzec tworzenia konta przez HTTP. Specy E2E (5 plików `tests/e2e/*.spec.ts`) wchodzą tylko na `/`, stubują `**/api/ai/transcribe` i `**/api/ai/ask` (`tests/e2e/support/voice.ts:145-173`) i nie wymagają danych w DB (`tests/e2e/seed.spec.ts:63`).
- **Skrypty npm**: `package.json:5-20` nie ma skryptu E2E ani zbiorczego skryptu weryfikacji; `@playwright/test` jest w `devDependencies` (`package.json:46`). Husky/lint-staged jest skonfigurowany (`package.json:54-55,65-72`, `.husky/pre-commit:1`), ale bez `prepare` i `core.hooksPath` hook jest nieaktywny w tym checkoucie.
- **Reguły i dokumentacja**: `AGENTS.md` nie wspomina `test-plan.md` ani Playwrighta, a odwołania do dokumentów są w `:3` (`@README.md`, `@context/foundation/prd.md`) i `:49` (`@.github/workflows/ci.yml`). `README.md:23,166,310` deklarują działający pre-commit, `:145-159` nie ma `test:e2e`/`test:http`, a `:361` opisuje job `smoke` bez `test:http` i E2E.
- **Test-plan**: jedyny `TBD` to §6.1 `Reference test` (`test-plan.md:137`); §6.6 ma noty Phase 1 i Phase 3 bez Phase 2 (`:173-174`); §4 ma nieaktualny wiersz API mocking (`:96`) i zapowiedź CI w wierszu e2e (`:97`); §5 trzyma statusy `required after §3 Phase 1/2/3` (`:120-122`), wiersz hooka/rule-pointer (`:124`) i warunkowość produkcyjnego smoke (`:125`); §7 ma niepotwierdzony „Phase 2 interview Q5” i błędny anchor `plan.md:619` (`:181-182`); §8 daty są w `:186-188`, nagłówek `:9`.

## Desired End State

- `npm run test:e2e` działa lokalnie i w CI; job `smoke` instaluje Chromium, tworzy konto E2E z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup`, wykonuje `npm run test:e2e` na istniejącym preview (`E2E_REUSE_SERVER=1`) bez duplikowania `supabase start`/build/preview i bez live providerów AI/STT, a `deploy` nadal zależy od `ci`+`smoke`.
- `npm run verify` uruchamia szybkie lokalne bramki w kolejności CI (`astro sync`, `lint`, `test`, `astro check`) bez Dockera; `AGENTS.md` wskazuje `@context/foundation/test-plan.md` i opisuje komendy/CI/hook zgodnie z rzeczywistością.
- `README.md` dokumentuje `test:e2e`, `test:http`, `verify`, sekcję E2E, job `smoke` z E2E oraz wymagane sekrety i realny stan hooka.
- `context/foundation/test-plan.md` nie ma `TBD`, ma notę Phase 2 w §6.6, zaktualizowane §4/§5/§6.3/§7/§8 i daty, zachowuje oba wykluczenia §7 i nie zmienia §3 Status/Change folder.

### Key Discoveries:

- Playwright 1.66 pomija `webServer.command`, gdy `reuseExistingServer` jest `true` i URL odpowiada HTTP; `webServer.env` nie działa na reused serwerze (`node_modules/playwright/lib/runner/index.js:898-903,934-940`). Minimalna zmiana to `reuseExistingServer: !process.env.CI || process.env.E2E_REUSE_SERVER === "1"` i start Playwrighta w tym samym `run` co preview.
- `webServer` top-level startuje przed `globalSetup` i projektami testowymi (`node_modules/playwright/types/test.d.ts:1072-1076`), więc konto E2E musi istnieć, zanim wykona się projekt `setup` (`auth.setup.ts`).
- Obecna pętla gotowości preview (`ci.yml:70`) nie przerywa kroku przy porażce; przed Playwrightem trzeba ją zamienić na fail-fast, aby reuse nie przeszedł w drugi build/preview na porcie 4321.
- Konto E2E w CI może być tworzone przez `POST /api/auth/signup` na działającym preview (ten sam wzorzec co `scripts/smoke.mjs:267-270`; hasło musi mieć min. 6 znaków — `supabase/config.toml:175`).
- `npx playwright install --with-deps chromium` jest poprawną komendą dla `@playwright/test@1.66.0`; raport HTML trafia do `playwright-report/`, a wyniki/trace do `test-results/` (`playwright.config.ts:19,22`; `.gitignore:36-37`); `playwright/.auth/user.json` nie może trafić do artefaktów.
- Referencyjne testy §6.1 istnieją: `src/lib/ai/gemini.test.ts:218-308`, `src/lib/groq.test.ts:141-214`, `src/lib/observability.test.ts:143-165,336-356`, `src/test/log-capture.ts:110`, `src/lib/logging-static.test.ts:14-30,323-428`, `src/lib/ai/guardrails.test.ts:9-20,405-476`.
- `test-plan.md` jest w większości zamrożony wg schematu (`test-plan-schema.md:3-6,354-357`), ale `change.md:18` wprost zatwierdza edycję §5 i §8 w miejscu; `test-plan-schema.md:339-343` zabrania w dokumencie YAML CI i skryptów hooków; `context/foundation/test-stack.md:5` jest utrzymywany przez `/10x-e2e-setup` i nie należy go edytować ręcznie.

## What We're NOT Doing

- Nie dodajemy live Gemini/Groq/STT w CI ani w testach; stuby `page.route` w specach E2E zostają bez zmian.
- Nie dodajemy snapshotów UI ani nowych speców Playwright; nie zmieniamy `tests/e2e/**`, `src/**`, tras API ani schematu/RLS/migracji/`database.types.ts`/`supabase/seed.sql`.
- Nie tworzymy osobnego joba `e2e` ani drugiego workflow; nie duplikujemy `supabase start`, `db reset`, build/preview tam, gdzie job `smoke` już je wykonuje.
- Nie zmieniamy jobów `ci` i `deploy` w zakresie istniejących kroków ani zestawu sekretów runtime Workera; `E2E_USERNAME`/`E2E_PASSWORD` dotyczą tylko joba `smoke`.
- Nie włączamy husky/pre-commit (`prepare`/`core.hooksPath`), nie konfigurujemy hooków agenta (`10x-configure-hook`/`agent-hooks.test.*`) i nie zmieniamy `vitest.config.ts`.
- Nie uruchamiamy `/10x-test-plan --refresh`; nie zmieniamy §1–§3 strategii ani wiersza §3 Phase 4 (Status/Change folder zostają do zarządzania przez orkiestratora/archiwizację), nie dodajemy sekcji ani CI YAML/skryptów hooków do `test-plan.md`.
- Nie edytujemy `context/foundation/test-stack.md` (własność `/10x-e2e-setup`), nie uploadujemy `playwright/.auth/user.json` jako artefaktu i nie dodajemy nowych zależności npm.

## Implementation Approach

Rozszerzamy istniejący job `smoke`, bo ma już lokalny Supabase po `db reset`, `.env`/`.dev.vars`, build i preview na 4321; flaga `E2E_REUSE_SERVER=1` w `playwright.config.ts` pozwala Playwrightowi użyć tego preview zamiast budować drugi serwer. Konto E2E jest efemeryczne: sekrety repozytorium dostarczają poświadczenia, a krok CI tworzy aktywne konto przez `/api/auth/signup` po gotowości preview i przed `npm run test:e2e`. Lokalnie dodajemy `test:e2e` i lekki `verify` (bez Dockera), a wskaźnik w `AGENTS.md` kieruje agenta do `test-plan.md`. Na końcu domykamy `test-plan.md` faktami z wdrożonej konfiguracji i archiwum Phase 2, korygując przy okazji nieaktualne wiersze §4/§6.3/§7.

## Critical Implementation Details

- **Kolejność w jobie `smoke`**: krok Playwrighta musi pozostać w tym samym bloku `run`, co start `npm run preview` w tle (obecnie `ci.yml:65-73`), bo tylko wtedy reuse widzi działający serwer. Pętla `curl` przed smoke/test:http/E2E ma kończyć się błędem, gdy preview nie wstanie; dopiero potem wolno utworzyć konto E2E i uruchomić Playwright.
- **Reuse serwera**: ustawiaj `E2E_REUSE_SERVER=1` tylko wtedy, gdy preview już odpowiada; w przeciwnym razie Playwright uruchomi `npm run build && npm run preview` z `playwright.config.ts:35` i skoliduje z portem 4321. `webServer.env` (`ASTRO_PREVIEW_BACKGROUND=1`) nie wpływa na wcześniej uruchomiony preview.
- **Sekrety i kolejność auth**: `E2E_USERNAME`/`E2E_PASSWORD` muszą być przekazane do kroku `smoke` jako env (GitHub Actions nie udostępnia sekretów automatycznie). Krok ma zakończyć się czytelnym błędem przy pustych wartościach, utworzyć konto przez formularzowy `POST /api/auth/signup` (oczekiwany `302` na `/`) po `db reset` i przed startem projektu `setup` Playwrighta.
- **Granice test-planu**: nie dodawaj do `test-plan.md` bloków YAML/CI ani skryptów hooków; w §7 zostają wyłącznie dwa existing exclusions z poprawionymi źródłami; §3 Status i Change folder pozostają nietknięte.

## Phase 1: E2E CI and local commands

### Overview

Dodaje skrypty `test:e2e` i `verify`, flagę reuse w konfiguracji Playwrighta oraz wpięcie E2E w job `smoke` (Chromium, konto z sekretów, testy na istniejącym preview, artefakty raportu).

### Changes Required:

#### 1. npm scripts

**File**: `package.json`

**Intent**: Udostępnić jedną komendę Playwrighta lokalnie i w CI oraz szybki lokalny skrót bramek w kolejności CI.

**Contract**: w `scripts` (`:5-20`) dodać `"test:e2e": "playwright test"` (obok `test`/`test:http`) oraz `"verify": "astro sync && npm run lint && npm test && astro check"` (korzysta z lokalnych binarek Astro/ESLint/Vitest/`@astrojs/check` obecnych w `dependencies`/`devDependencies`; nie wymaga Dockera ani env; nie obejmuje `build`, `check:bundle`, `smoke`, `test:http`, `db:test`, `test:e2e`).

#### 2. Playwright server reuse

**File**: `playwright.config.ts`

**Intent**: Pozwolić CI użyć preview uruchomionego w jobie `smoke` bez drugiego builda ani startu serwera, zachowując lokalne zachowanie.

**Contract**: `reuseExistingServer: !process.env.CI || process.env.E2E_REUSE_SERVER === "1"`; zaktualizować komentarz przy `loadEnvFile` (`:4-6`), aby nie twierdził, że `.env` jest nieobecny w CI (job `smoke` go tworzy), i opisał `E2E_REUSE_SERVER=1` jako wymagające serwera już odpowiadającego pod `baseURL` (`http://localhost:${E2E_PORT ?? 4321}`). Projekty `setup`/`chromium`, `webServer.command`, `timeout`, retries/workers i reporter pozostają bez zmian.

#### 3. CI job `smoke`

**File**: `.github/workflows/ci.yml`

**Intent**: Uruchomić Playwright E2E w istniejącym jobie `smoke` na tym samym lokalnym Supabase i preview, z kontem tworzonym z sekretów GitHub, bez duplikowania kroków obecnych w CI i bez live providerów.

**Contract**:

- Po `npm ci` (`:46`) dodać krok `npx playwright install --with-deps chromium` (projekt `chromium` jest jedynym w `playwright.config.ts:28`).
- W kroku `Run smoke test against production preview` (`:65-73`):
  - dodać `env: E2E_USERNAME: ${{ secrets.E2E_USERNAME }}`, `E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}`, `E2E_REUSE_SERVER: "1"` obok `SMOKE_WRITE_STEPS`;
  - zamienić pętlę gotowości preview (`:70`) na fail-fast: po pętli sprawdzić `curl -sf -o /dev/null http://localhost:4321/` i zakończyć krok błędem, jeśli preview nie odpowiada;
  - po gotowości preview sprawdzić niepustość `E2E_USERNAME`/`E2E_PASSWORD` (czytelny komunikat błędu) i utworzyć konto przez `POST http://localhost:4321/api/auth/signup` z formularzem `email`/`password`; sukces = `302` z `Location: /`, każdy inny wynik przerywa krok (wzorzec `scripts/smoke.mjs:267-270`);
  - po `npm run smoke` i `npm run test:http` uruchomić `npm run test:e2e` w tym samym `run` (preview nadal działa; env kroku daje Playwrightowi `E2E_USERNAME`/`E2E_PASSWORD`/`E2E_REUSE_SERVER`, a `auth.setup.ts` loguje się na utworzone konto).
- Po kroku testów dodać `actions/upload-artifact@v4` z `if: always()` i `if-no-files-found: ignore` dla `playwright-report/` i `test-results/`; nie uploadować `playwright/.auth/user.json`.
- Nie zmieniać jobów `ci` i `deploy`; `deploy` ma już `needs: [ci, smoke]` (`:78`), więc E2E automatycznie bramkuje deploy.

### Success Criteria:

#### Automated Verification:

- `npm run verify` passes (runs `astro sync`, `lint`, `npm test`, `astro check`)
- `npm run build` with placeholder AI keys and `npm run check:bundle` pass
- `package.json` defines `test:e2e` as `playwright test` and `verify` as the fast gate chain (`npm pkg get scripts`)

#### Manual Verification:

- GitHub Actions `smoke` job passes with `E2E_USERNAME`/`E2E_PASSWORD` secrets configured: installs Chromium, creates the E2E account, runs `npm run smoke`, `npm run test:http` and `npm run test:e2e` on the same preview without live Gemini/Groq calls, and uploads `playwright-report`/`test-results`
- Local `npm run test:e2e` passes with local Supabase and `.env` credentials; `E2E_REUSE_SERVER=1 npm run test:e2e` against a running preview skips `webServer` build/preview and does not kill that server

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Test-plan closure

### Overview

Domknąć `context/foundation/test-plan.md` faktami z wdrożonego wiązania i archiwum Phase 2: §4, §5, §6.1, §6.3, §6.6, §7 oraz §8/datę nagłówka.

### Changes Required:

#### 1. §4 Stack rows

**File**: `context/foundation/test-plan.md`

**Intent**: Usunąć nieaktualny wiersz API mocking i opisać faktyczne wpięcie E2E w CI.

**Contract**: w tabeli §4 (`:91-100`) zachować kolumny `Layer | Tool | Version | Notes`; wiersz `API mocking` (`:96`) zastąpić opisem braku MSW i stosowanych granic stubowania (globalny stub `fetch` w testach route, stub query-buildera `src/test/supabase-query-stub.ts`, `src/test/log-capture.ts`, `page.route` w E2E); w wierszu `e2e / browser` (`:97`) usunąć „CI wiring w §3 Phase 4” i opisać stan po Phase 4 (5 plików `tests/e2e/*.spec.ts`, `npm run test:e2e` w jobie `smoke` na istniejącym preview z `E2E_REUSE_SERVER=1`, Chromium instalowany w CI, konto E2E z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup`, bez live providerów). Pozostałych wierszy §4 nie zmieniać.

#### 2. §5 Quality Gates

**Intent**: Zaktualizować statusy i miejsca bramek po ukończeniu faz 1–3 i wpięciu E2E, bez dodawania bramek bez pokrycia.

**Contract**: w tabeli §5 (`:114-125`) zachować kolumny `Gate | Where | Required? | Catches` i zmienić wyłącznie wskazane wiersze:

- `cross-account HTTP integration`: Where `CI smoke job (push + PR)`, Required? `required`.
- `AI/STT deterministic safety + PII checks`: Where `local + CI`, Required? `required`.
- `browser voice-input flow`: Where `local + CI smoke job (push/PR)`, Required? `required`.
- `manual Polish STT checklist (≥9/10)`: Where `manual before release (README + manual-stt-evaluation.md w zarchiwizowanym folderze zmiany)`, Required? `required`.
- wiersz `post-edit hook / rule pointer to test-plan` (`:124`) zamienić na `rule pointer to test-plan + npm run verify`, Where `local (AGENTS.md + npm run verify)`, Required? `recommended`, Catches bez zmian.
- `production deploy smoke`: Where `CD after deploy (when vars.PRODUCTION_URL is set)`, Required? `required (existing)`.
- Wprowadzenia (`:110-112`) i pozostałych wierszy nie zmieniać; nie dodawać bramek bez istniejącego pokrycia w testach/workflow.

#### 3. §6.1 Reference test

**Intent**: Wypełnić jedyny otwarty `TBD` realnymi wzorcami z Phase 2.

**Contract**: w `§6.1` (`:133-138`) zamienić `Reference test: TBD — ...` (`:137`) na listę: `src/lib/ai/gemini.test.ts` i `src/lib/ai/groq.test.ts` (kontrakty żądań, mapowanie błędów providerów na `timeout|rate_limited|unavailable|invalid_response`, brak wycieku treści providera), `src/lib/observability.test.ts` + `src/test/log-capture.ts` (PII-safe logi/granice loggera), `src/lib/logging-static.test.ts` i `src/lib/ai/guardrails.test.ts` (statyczne guardraile). Usunąć sugestię, że `src/lib/ai/search.test.ts` jest wzorcem mapowania błędów/PII (orchestracja z mockami nie pokrywa tych kontraktów). `Location`, `Naming`, `Run locally` bez zmian.

#### 4. §6.3 Browser test instructions

**Intent**: Zsynchronizować instrukcje lokalne/CI i założenie o koncie z rzeczywistym działaniem speców oraz archiwum manualnej oceny.

**Contract**: w `§6.3` (`:147-154`): w `Mocking policy` (`:153`) zmienić odwołanie `manual-stt-evaluation.md w folderze zmiany` na archiwalne (`w zarchiwizowanym folderze zmiany`); w `Run locally` (`:154`) poprawić „konto testowe z danymi” na konto testowe (puste konto wystarcza, specy nie tworzą ani nie wymagają rekordów DB), wskazać `npm run test:e2e` jako komendę lokalną (opcjonalnie `npx playwright install chromium` przy braku przeglądarki, `playwright.config.ts` buduje/uruchamia preview 4321/`E2E_PORT`, wymagane lokalne Supabase + `E2E_USERNAME`/`E2E_PASSWORD` w `.env` + niepuste placeholdery AI), a `Wpięcie w CI: §3 Phase 4` zastąpić opisem faktycznego wpięcia w job `smoke` (Chromium, konto z sekretów przez `POST /api/auth/signup`, `npm run test:e2e` z `E2E_REUSE_SERVER=1` na istniejącym preview, bez live providerów, artefakty `playwright-report`/`test-results`).

#### 5. §6.6 Phase 2 note

**Intent**: Dodać brakującą 2–3 zdaniową notę Phase 2 zgodną ze wzorem Phase 1/3 i faktami z archiwum.

**Contract**: między notą Phase 1 (`:173`) a Phase 3 (`:174`) wstawić jeden bullet `- **Phase 2 (AI/STT deterministic safety & PII guardrails)**: ...` (2–3 zdania po polsku): razem z ważnym cytowaniem narracja modelu nie jest weryfikowana semantycznie (ograniczenie utrwalone testem, ręczna ocena 3/3); 28 s to próg `operation.slow` i podstawa timeoutów (27 s deadline, 25 s timeouty), a nie twardy deadline; logger nie redaguje PII w dowolnych stringach ani `errorMessage`; statyczne guardraile mają allowlistę 13 stron/46 wywołań i wykluczenie `*.test.ts` po review F2. Nie zmieniać istniejących not Phase 1/3.

#### 6. §7 negative space corrections

**Intent**: Zachować politykę §7 (bez snapshotów UI i live providerów), ale usunąć niepotwierdzone źródła i poprawić mylące połączenie progu STT z jakością AI.

**Contract**: w `§7` (`:176-182`) zostać przy dwóch istniejących bulletach i nie dodawać nowych wykluczeń. Usunąć niepotwierdzone odniesienia `Phase 2 interview, Q5` / `Phase 2 interview Q5`; w bulletcie o live Gemini/Groq wskazać źródła decyzji w archiwum (`context/archive/2026-12-16-grounded-service-history-search/plan.md:43`, `context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:45`), a w bulletcie o snapshotach UI — archiwalne wykluczenia (`context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:45`, `context/archive/2026-12-17-testing-polish-voice-input-flow/plan.md:37`). Poprawić zdanie o weryfikacji jakości: ≥9/10 dotyczy ręcznej checklisty polskiego STT (`README.md:317`), a jakość odpowiedzi AI weryfikuje ręczna ocena w archiwum Phase 2 (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:16`, 3/3); zachować zdanie „Re-evaluate if…”.

#### 7. §8 and header dates

**Intent**: Zaktualizować daty świeżości po domknięciu Phase 4.

**Contract**: ustawić `Last updated` (`:9`) i daty w `§8` (`:186-188`) na datę końcowej weryfikacji implementacji (YYYY-MM-DD; jeśli tego samego dnia co plan, `2026-12-18`), po potwierdzeniu że przegląd §1–§5 i weryfikacja `package.json`/stacku są aktualne oraz że narzędzia AI-native wskazane w §4 (chrome-devtools MCP) pozostają dostępne i polityka bez snapshotów/live providerów się nie zmienia. Zachować format 3 linii §8 i listę wyzwalaczy `--refresh` (`:190-195`).

### Success Criteria:

#### Automated Verification:

- `context/foundation/test-plan.md` contains no `TBD` or `required after §3 Phase` strings, §1–§8 headings remain in fixed order, and §7 still has exactly two negative-space bullets
- Every test path/command cited in edited test-plan sections exists, and `test:e2e`/`verify`/`test:http` scripts are present in `package.json`

#### Manual Verification:

- Editorial review confirms §4/§5/§6/§7/§8 match actual workflow/scripts/tests, §7 keeps both exclusions with accurate sources, the Phase 2 note matches archived evidence, and header/§8 dates are current

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Agent rules, README and final verification

### Overview

Dodać wskaźnik i komendy do `AGENTS.md`, zaktualizować `README.md` (skrypty, E2E, CI, sekrety, hook) i przeprowadzić końcową weryfikację lokalną, CI oraz rule-pointer smoke test.

### Changes Required:

#### 1. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Skierować agenta do `test-plan.md` i opisać lokalne/CI bramki bez powielania cookbooka oraz bez nieprawdziwych twierdzeń o hookach.

**Contract**:

- `:3` dodać odwołanie `@context/foundation/test-plan.md` (czytać przed dodawaniem/zmianą testów; cookbook §6, bramki §5) obok `@README.md` i `@context/foundation/prd.md`.
- `## Commands` (`:21-31`): zaktualizować/dodać bullet `npm run verify` (szybki lokalny skrót kolejności `ci`: `astro sync`, `lint`, `test`, `astro check`; bez Dockera/build/check:bundle/e2e; `astro check` nadal nie ma osobnego skryptu npm) oraz bullet `npm run test:e2e` (Playwright E2E z `tests/e2e/*.spec.ts`, stub AI/STT przez `page.route`, wymaga lokalnego Supabase, `E2E_USERNAME`/`E2E_PASSWORD` w `.env`, niepustych placeholderów AI i Chromium przez `npx playwright install chromium`; preview buduje `playwright.config.ts` na 4321/`E2E_PORT`, w CI job `smoke` reużywa preview z `E2E_REUSE_SERVER=1`).
- `:31` zastąpić „pre-commit runs lint-staged” uczciwym opisem: `.husky/pre-commit` definiuje `npx lint-staged`, ale hook nie jest instalowany automatycznie (brak `prepare`/`core.hooksPath`) — użyj `npm run lint:fix`/`npm run format` lub aktywuj hook lokalnie.
- `## CI and git` (`:49-50`): w opisie joba `smoke` dopisać `npm run test:http` i E2E (Chromium, konto z sekretów przez `POST /api/auth/signup`, `npm run test:e2e` z reuse preview, artefakty raportu, bez live providerów); w liście wymaganych sekretów GitHub dodać `E2E_USERNAME`/`E2E_PASSWORD` (używane tylko w `smoke`/E2E, nie w `deploy`).

#### 2. README.md

**Intent**: Udokumentować nowe komendy, E2E, wpięcie CI i wymagane sekrety oraz usunąć nieaktualne twierdzenia o hooku i jobie `smoke`.

**Contract**:

- `:23` zastąpić deklarację działającego „husky + lint-staged” opisem stanu: konfiguracja `lint-staged` w `.husky/pre-commit`, hook wymaga lokalnej aktywacji (brak `prepare`/`core.hooksPath`).
- `## Skrypty npm` (`:145-159`): dodać wiersze `npm run test:http`, `npm run test:e2e` i `npm run verify` z opisem zgodnym z `package.json`.
- `## Testy i weryfikacja`: dodać `### Testy E2E (Playwright)` (między smoke a ręczną ewaluacją, ok. `:311`): `npm run test:e2e`, wymagania lokalne (Docker/Supabase, `.env` z `E2E_USERNAME`/`E2E_PASSWORD` i placeholderami AI, `npx playwright install chromium`), `playwright.config.ts` (`webServer` build+preview 4321/`E2E_PORT`, reuse poza CI lub przy `E2E_REUSE_SERVER=1`), 5 speców stubujących `POST /api/ai/*` przez `page.route`, fake media/`AudioContext`/`page.clock`, bez live providerów i snapshotów UI, puste konto wystarcza, CI w jobie `smoke` z sekretami i artefaktami.
- `:310` („Dodatkowa weryfikacja”): wskazać `npm run verify` jako skrót szybkich bramek i poprawić zdanie o pre-commit zgodnie z realnym brakiem aktywacji.
- `## CI i wdrożenie`: w opisie joba `smoke` (`:361`) dopisać `npm run test:http` oraz E2E (instalacja Chromium, konto z `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup`, `npm run test:e2e` z `E2E_REUSE_SERVER=1`, artefakty `playwright-report`/`test-results`); w liście wymaganych sekretów (`:364`) dodać `E2E_USERNAME`/`E2E_PASSWORD` jako wymagane dla `smoke`/E2E (z ważnym e-mailem i hasłem min. 6 znaków; nie są potrzebne w `deploy`); w komentarzu struktury (`:165`) uwzględnić E2E/`test:http`.

### Success Criteria:

#### Automated Verification:

- `npm run verify` passes after documentation changes, and `npm run build && npm run check:bundle` pass with placeholder AI keys
- `AGENTS.md` references `@context/foundation/test-plan.md` and documents `test:e2e`/`verify`; `README.md` lists `test:e2e`/`test:http`/`verify`, the E2E section, corrected husky/CI statements, and `E2E_USERNAME`/`E2E_PASSWORD` secrets

#### Manual Verification:

- Rule-pointer smoke test: a fresh session asked "Przeczytaj reguły projektu i `context/foundation/test-plan.md`. Co najpierw przetestować dla nowego endpointu `<obszar>` i dlaczego?" routes via `AGENTS.md` to `test-plan.md` and answers from §5/§6 rather than a random file
- GitHub Actions `smoke` job passes on push/PR to `master` with the Playwright report artifact uploaded, `ci` stays green, and `deploy` still depends on `ci`+`smoke`

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful.

---

## Testing Strategy

### Unit Tests:

- Brak nowych testów jednostkowych: plan zmienia wyłącznie konfigurację CI/Playwrighta, skrypty npm i dokumentację; istniejące 25 plików `src/**/*.test.ts` pozostaje bez zmian i jest uruchamiane przez `npm run verify`.

### Integration Tests:

- Istniejące testy integracyjne pozostają bez zmian i są wykonywane w jobie `smoke`: `scripts/smoke.mjs`, `scripts/http-integration.mjs` oraz 5 speców Playwright (`tests/e2e/*.spec.ts`, 9 przypadków) na tym samym preview i lokalnym Supabase.
- Weryfikacja `playwright.config.ts` polega na potwierdzeniu reuse istniejącego preview w CI (brak drugiego builda/preview) oraz na czystym lokalnym uruchomieniu `npm run test:e2e`.

### Manual Testing Steps:

1. Skonfiguruj repozytoryjne sekrety GitHub `E2E_USERNAME` (poprawny e-mail) i `E2E_PASSWORD` (min. 6 znaków) i uruchom workflow na pushu/PR do `master`; potwierdź zielony job `smoke` z instalacją Chromium, utworzeniem konta E2E, `smoke` + `test:http` + `test:e2e` i artefaktem raportu, bez wywołań live providerów.
2. Lokalnie (WSL/Docker) uruchom lokalny Supabase, utwórz/udostępnij konto E2E i umieść `E2E_USERNAME`/`E2E_PASSWORD` w `.env`; uruchom `npm run test:e2e` (webServer buduje i podnosi preview), a następnie powtórz z działającym preview i `E2E_REUSE_SERVER=1`, potwierdzając brak drugiego builda i niezatrzymanie serwera.
3. Wykonaj rule-pointer smoke test z `10x-test-plan/SKILL.md:604` w świeżej sesji i potwierdź, że agent trafia przez `AGENTS.md` do `context/foundation/test-plan.md` i odpowiada na podstawie §5/§6.
4. Przejrzyj `README.md`, `AGENTS.md` i `context/foundation/test-plan.md` pod kątem spójności z `ci.yml`, `package.json` i stanem hooków (brak `TBD`, brak `required after §3 Phase`, §7 bez zmian polityki, daty aktualne).

## Performance Considerations

- E2E w jobie `smoke` wydłuża CI o czas instalacji Chromium (`npx playwright install --with-deps chromium`), startu przeglądarki i 9 przypadków (workers 1, retries 2); reuse istniejącego preview unika drugiego `npm run build` i drugiego serwera.
- `npm run verify` pozostaje szybki (bez Dockera, builda i E2E) i służy jako lokalny skrót przed pełnymi bramkami.
- Brak zmian wydajności aplikacji i brak nowych zależności runtime.

## Migration Notes

- Przed pierwszym zielonym runem `smoke` w GitHub Actions trzeba dodać repozytoryjne sekrety `E2E_USERNAME`/`E2E_PASSWORD` (nie są potrzebne w `deploy`); bez nich krok CI zakończy się czytelnym błędem przed uruchomieniem Playwrighta.
- Lokalnie deweloperzy chcący uruchomić `npm run test:e2e` muszą mieć lokalny Supabase (Docker/WSL), `E2E_USERNAME`/`E2E_PASSWORD` w `.env` (puste konto wystarczy) oraz zainstalowany Chromium (`npx playwright install chromium`).
- Brak migracji bazy ani zmian `src/lib/database.types.ts`; `supabase/seed.sql` pozostaje pusty.
- Edycja `§4`/`§5` w `test-plan.md` w miejscu jest przyjęta zgodnie z `change.md:18`; `§3` Status/Change folder pozostają do orkiestratora/archiwizacji, a `context/foundation/test-stack.md` jest utrzymywany przez `/10x-e2e-setup`.

## References

- Related research: `context/changes/testing-quality-gates-wiring/research.md`
- Change identity: `context/changes/testing-quality-gates-wiring/change.md`
- Test plan: `context/foundation/test-plan.md`
- CI workflow: `.github/workflows/ci.yml`
- Playwright config: `playwright.config.ts`
- E2E auth setup: `tests/e2e/auth.setup.ts`
- Existing account creation pattern: `scripts/smoke.mjs:267-270`
- Test-plan schema: `.agents/skills/10x-test-plan/references/test-plan-schema.md`
- Hook contract (not applied): `.agents/skills/10x-configure-hook/SKILL.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: E2E CI and local commands

#### Automated

- [x] 1.1 `npm run verify` passes (runs `astro sync`, `lint`, `npm test`, `astro check`) — e7d7a84
- [x] 1.2 `npm run build` with placeholder AI keys and `npm run check:bundle` pass — e7d7a84
- [x] 1.3 `package.json` defines `test:e2e` as `playwright test` and `verify` as the fast gate chain (`npm pkg get scripts`) — e7d7a84

#### Manual

- [x] 1.4 GitHub Actions `smoke` job passes with `E2E_USERNAME`/`E2E_PASSWORD` secrets configured: installs Chromium, creates the E2E account, runs `npm run smoke`, `npm run test:http` and `npm run test:e2e` on the same preview without live Gemini/Groq calls, and uploads `playwright-report`/`test-results` — e7d7a84
- [x] 1.5 Local `npm run test:e2e` passes with local Supabase and `.env` credentials; `E2E_REUSE_SERVER=1 npm run test:e2e` against a running preview skips `webServer` build/preview and does not kill that server — e7d7a84

### Phase 2: Test-plan closure

#### Automated

- [x] 2.1 `context/foundation/test-plan.md` contains no `TBD` or `required after §3 Phase` strings, §1–§8 headings remain in fixed order, and §7 still has exactly two negative-space bullets — f2bc54d
- [x] 2.2 Every test path/command cited in edited test-plan sections exists, and `test:e2e`/`verify`/`test:http` scripts are present in `package.json` — f2bc54d

#### Manual

- [x] 2.3 Editorial review confirms §4/§5/§6/§7/§8 match actual workflow/scripts/tests, §7 keeps both exclusions with accurate sources, the Phase 2 note matches archived evidence, and header/§8 dates are current — f2bc54d

### Phase 3: Agent rules, README and final verification

#### Automated

- [x] 3.1 `npm run verify` passes after documentation changes, and `npm run build && npm run check:bundle` pass with placeholder AI keys — 7e390f1
- [x] 3.2 `AGENTS.md` references `@context/foundation/test-plan.md` and documents `test:e2e`/`verify`; `README.md` lists `test:e2e`/`test:http`/`verify`, the E2E section, corrected husky/CI statements, and `E2E_USERNAME`/`E2E_PASSWORD` secrets — 7e390f1

#### Manual

- [x] 3.3 Rule-pointer smoke test: a fresh session asked "Przeczytaj reguły projektu i `context/foundation/test-plan.md`. Co najpierw przetestować dla nowego endpointu `<obszar>` i dlaczego?" routes via `AGENTS.md` to `test-plan.md` and answers from §5/§6 rather than a random file — 7e390f1
- [x] 3.4 GitHub Actions `smoke` job passes on push/PR to `master` with the Playwright report artifact uploaded, `ci` stays green, and `deploy` still depends on `ci`+`smoke` — 7e390f1
