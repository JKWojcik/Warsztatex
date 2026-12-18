# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-18

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "<the
   team is worried about X, and the failure would surface somewhere in
   <area>>" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents *what
   could fail* and *why we believe it's likely* — drawn from documents,
   interview, and codebase *signal* (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `src/`, `supabase/`, `scripts/` (wykluczone: `context/`, fixtures/archive, `dist/`, `.astro/`, `.wrangler/`, `node_modules/`, lockfile).

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the *evidence that surfaced
this risk* — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

| # | Risk (failure scenario) | Impact | Likelihood | Source (evidence — not anchor) |
|---|---|---|---|---|
| 1 | Konto warsztatu A odczytuje lub zmienia dane klienta/auta/usługi warsztatu B po ręcznym zgadnięciu identyfikatora w adresie (strona lub akcja edycji/usuwania/wyszukiwania) | High | High | interview Q1; `prd.md:41,121`; `archive/2026-12-16-record-removal/plan.md:285-300`; `archive/2026-12-15-client-and-vehicle-records/plan.md:54`; hot-spot dir `src/pages/api/` (13 commitów/30d), `src/pages/vehicles/` (10/30d), `src/pages/clients/` (10/30d) |
| 2 | AI zmyśla usługę lub cytuje rekord spoza danych konta; odpowiedź sugeruje dopasowanie, którego nie ma w bazie | High | Medium | `prd.md:42,56-58`; interview Q4; `archive/2026-12-16-grounded-service-history-search/plan.md:49,58,150`; hot-spot dir `src/lib/ai/` (6 commitów/30d, 33 dotknięcia plików/30d) |
| 3 | Awaria dostawcy AI/STT (timeout, 429, 5xx, nieprawidłowy JSON) daje cichy błąd, przekracza 30 s, gubi pytanie albo ujawnia surową odpowiedź dostawcy | High | Medium | `prd.md:101,44`; constraint `AGENTS.md:14-15`; `archive/2026-12-16-grounded-service-history-search/plan.md:53,60,325`; interview Q4; hot-spot dir `src/lib/ai/` (6/30d) |
| 4 | PII lub sekrety wyciekają do logów, treści błędów albo bundla klienta (e-maile, telefony, numery rejestracyjne, opisy usług, pytania/transkrypcje, surowe błędy dostawców, klucze API) | High | Medium | constraint `AGENTS.md:8-9,13-16`; `archive/2026-12-15-client-and-vehicle-records/plan.md:26,52`; `archive/2026-12-16-grounded-service-history-search/plan.md:60,325`; `archive/2026-12-14-observability-baseline/plan.md:38,61`; hot-spot dir `src/pages/api/` (13/30d), `src/lib/ai/` (6/30d) |
| 5 | Operacja użytkownika kończy się cichym błędem lub pozornym sukcesem: zapis/edycja/usunięcie nie trafia do bazy, błąd walidacji/RLS/braku konfiguracji Supabase nie daje polskiego komunikatu, kod informacyjny lub błędu ginie po przekierowaniu | High | Medium | `prd.md:44`; `roadmap.md:84-90`; `archive/2026-12-16-record-removal/plan.md:26,28,55,58`; `archive/2026-12-14-observability-baseline/plan.md:29`; hot-spot dir `src/pages/api/` (13/30d), `src/pages/clients/` (10/30d) |
| 6 | Edycja lub usunięcie gubi albo błędnie przypisuje historię usług: zmiana właściciela auta, kaskada klient → auto → usługa, nieudana walidacja nadpisująca wpisane wartości | High | Medium | `prd.md:43`; `roadmap.md:152,164`; `archive/2026-12-15-record-correction/plan.md:29,55,56`; `archive/2026-12-16-record-removal/plan.md:285-300`; hot-spot dir `src/pages/vehicles/` (10/30d), `src/pages/clients/` (10/30d) |
| 7 | Polskie pytanie głosowe jest źle rozpoznawane lub przepływ nagrywania zawodzi: transkrypcja nie trafia do pola pytania, auto-stop/VAD nie działa, mikrofon zostaje otwarty, błąd dostawcy STT nie daje komunikatu z ponowieniem | Medium | High | `prd.md:96-97,103`; interview Q4; `archive/2026-12-16-grounded-service-history-search/plan.md:27,62,414,512`; hot-spot dir `src/lib/ai/` (6/30d) |

### Risk Response Guidance

| Risk | What would prove protection | Must challenge | Context `/10x-research` must ground | Likely cheapest layer | Anti-pattern to avoid |
|---|---|---|---|---|---|
| #1 | Konto A przez HTTP nie odczytuje ani nie zmienia rekordu konta B: cudzy identyfikator daje 404 (nie 200/500), brak mutacji wiersza, brak wycieku danych w HTML/JSON; żądanie anonimowe daje przekierowanie/401 | „RLS i testy pgTAP wystarczają, więc trasy HTTP są bezpieczne”; „zalogowany użytkownik jest uprawniony do każdego rekordu”; „500 na cudzy identyfikator jest akceptowalne” | Wejścia stron i akcji dla klienta, auta i usługi; mapowanie zera zmienionych wierszy na 404; konfiguracja sesji dwóch kont; fallback 401 w trasach | integration HTTP z prawdziwym lokalnym Supabase (auth + RLS) | Testowanie wyłącznie pgTAP lub mocka Supabase zwracającego „not found”; jeden użytkownik testowy; brak sprawdzenia mutacji wiersza |
| #2 | Odpowiedź nie przedstawia nieistniejących usług jako faktów; cytowania spoza pobranych w tym żądaniu identyfikatorów są odrzucane; brak ważnych źródeł daje polski komunikat o braku dopasowań i puste źródła | „Wymuszony JSON i instrukcja w promptcie gwarantują grounding”; „odpowiedź 200 z cytowaniami oznacza, że cytowania są prawdziwe”; „mock dostawcy dowodzi jakości odpowiedzi” | Ścieżka pobrania danych przez RLS, limit kontekstu i prefiltr, walidacja cytowań wobec identyfikatorów z tego samego żądania, budowa kart źródeł, komunikat braku dopasowań | unit/integration z deterministycznym stubem modelu (adversarialne cytowania) + ręczna checklista jakości | Live Gemini w CI jako wyrocznia; asercja treści odpowiedzi skopiowana z promptu; wyrocznia z filtra produkcyjnego; wyłącznie happy-path |
| #3 | Timeout/429/5xx/zły JSON skutkuje polskim błędem z zachowanym pytaniem i ponowieniem, dozwolonym statusem, brakiem surowej treści dostawcy i logiem tylko operation/provider/errorCode w budżecie 28 s | „Odpowiedź 200 z pustą treścią oznacza sukces”; „surowy błąd dostawcy można pokazać”; „log z komunikatem błędu dostawcy jest bezpieczny”; „brak automatycznego retry to defekt” | Wspólny deadline i anulowanie żądania, mapowanie błędów dostawcy na bezpieczne kody, kształt odpowiedzi błędów, budżet operacji, brak cache, zachowanie pytania i ponowienie w interfejsie | unit + route integration ze stubowanym fetch (timeout, 429, 5xx, zły JSON) | Asercja tylko końcowego 200 po przechwyceniu wyjątku; lustro mapowania błędów; testowanie wyłącznie happy-path; wymaganie nowego mechanizmu retry; poleganie na ręcznej checkliście dla deterministycznych ścieżek błędów |
| #4 | Brak PII i sekretów w logach, treściach błędów i bundlu klienta; duplikat numeru i błąd dostawcy dają ogólny polski komunikat, a log zawiera tylko bezpieczne kody i metadane | „Denylist loggera pokrywa wszystkie miejsca logowania”; „details/message z PostgREST można pokazać użytkownikowi”; „komponenty klienckie nie widzą sekretów serwera” | Reguły redakcji loggera, niebezpieczne pola błędów PostgREST, wszystkie miejsca logowania w trasach i stronach, odczyt kluczy przez serwerowe env, importy komponentów klienckich, zawartość bundla | unit na loggerze i mapowaniu błędów + test tras przechwytujący log + statyczny/build check | Snapshot logu z serializowanym błędem; sprawdzanie braku PII tylko w happy-path; test denylisty bez nowych miejsc logowania; model wizyjny tam, gdzie deterministyczny check wystarcza |
| #5 | Każda nieudana operacja daje widoczny polski błąd i status 400/404/500/503, bez pozornego sukcesu; udana zmiana faktycznie istnieje w bazie; kod informacyjny i błędu jest z allowlisty po przekierowaniu | „Przekierowanie oznacza, że zapis się udał”; „200/302 oznacza sukces”; „brak konfiguracji Supabase to edge case”; „pusta lista oznacza brak danych, nie połknięty błąd” | Kontrakty przekierowań i statusów tras, allowlisty komunikatów błędów i kodów informacyjnych, mapowanie zera wierszy na 404, gałąź braku konfiguracji Supabase, błąd odczytu strony na 503, stub Supabase w testach | unit/route na gałęzie błędów + smoke HTTP z prawdziwym stackiem | Testowanie tylko happy-path przekierowań; asercja komunikatu skopiowanego z implementacji; pominięcie gałęzi braku konfiguracji/błędu Supabase; asercja interfejsu bez weryfikacji zapisu wiersza |
| #6 | Zmiana właściciela przenosi auto z całą historią; edycja zapisuje dokładnie zgłoszone pola bez utraty historii; kaskada usuwa właściwe poddrzewo, konto B zostaje nietknięte; błąd walidacji nic nie zapisuje i zachowuje wpisane wartości | „pgTAP i testy jednostkowe edycji dowodzą przepływu HTTP”; „zmiana właściciela to zwykła aktualizacja klucza obcego”; „przekierowanie oznacza zapis wszystkich pól” | Ścieżka aktualizacji auta z composite FK, rola usług wskazujących auto, zachowanie kaskad, obsługa POST stron edycji, payload bez pól technicznych i właściciela, last-write-wins jako świadomy non-goal | pgTAP (istniejący) + integration HTTP dla zmiany właściciela i usunięcia + unit re-renderu formularza | Duplikowanie pgTAP na mockach; kaskada tylko dla jednej encji; asercja przekierowania/interfejsu bez sprawdzenia wierszy w bazie; wymaganie optimistic lockingu spoza zakresu |
| #7 | Nagrane polskie pytanie trafia do pola tekstowego bez automatycznego wysłania; cisza zatrzymuje nagrywanie, działa limit 60 s i zwolnienie mikrofonu; ≥9/10 ręcznych prób daje użyteczną transkrypcję; błąd daje polski alert z zachowanym pytaniem i ponowieniem | „Parametr języka polskiego gwarantuje ≥9/10”; „mock Groq dowodzi jakości transkrypcji”; „VAD działa w każdej przeglądarce”; „transkrypcja może wysłać się sama” | Przepływ przechwytywania audio, progi VAD, limit 60 s i cleanup, walidacja MIME i rozmiaru, parametry żądania Groq, brak auto-wysyłki, 10 zdań checklisty, zachowanie alertu i ponowienia | unit dla walidacji i pomocników + browser automation ze stubem endpointu + ręczna checklista ≥9/10 | Live Groq w CI; asercja dokładnej transkrypcji; test tylko walidacji bez interfejsu/VAD; snapshot interfejsu zamiast zachowania |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| # | Phase name | Goal (one line) | Risks covered | Test types | Status | Change folder |
|---|---|---|---|---|---|---|
| 1 | Cross-account & data-integrity HTTP coverage | Udowodnić przy prawdziwym DB/auth na granicy HTTP: cudze ID → 404 bez mutacji, brak cichego/pozornego sukcesu, edycja/usunięcie/kaskady nie gubią historii | #1, #5, #6 | integration (HTTP + lokalny Supabase), pgTAP, unit | complete | context/archive/2026-12-17-testing-cross-account-data-integrity/ |
| 2 | AI/STT deterministic safety & PII guardrails | Udowodnić odrzucanie zmyślonych/cudzych cytowań, mapowanie awarii dostawców na bezpieczne polskie błędy w budżecie 28 s bez wycieku, brak PII/sekretów w logach, treściach i bundlu | #2, #3, #4 | unit, route integration (stubowany fetch), static/bundle check | complete | context/archive/2026-12-17-testing-ai-stt-pii-guardrails/ |
| 3 | Polish voice-input flow & acceptance loop | Udowodnić w przeglądarce (stub endpointu): nagrywanie/VAD/auto-stop 60 s/transkrypcja do pola bez auto-wysyłki/alert z ponowieniem; zamknąć cykliczną ręczną checklistę ≥9/10 | #7 | browser automation, manual smoke | complete | context/archive/2026-12-17-testing-polish-voice-input-flow/ |
| 4 | Quality-gates wiring & cookbook | Zablokować poziom bazowy: wpiąć nowe zestawy w CI/lokalny loop, dodać wskaźnik do `test-plan.md` w regułach agenta, wypełnić §6 cookbooka wzorcami z dostarczonych etapów | cross-cutting | gates, hooks, docs | complete | context/archive/2026-12-18-testing-quality-gates-wiring/ |

**Status vocabulary** (fixed — parser literals):

| Value | Meaning |
|---|---|
| `not started` | No change folder for this rollout phase yet. |
| `change opened` | `context/changes/<id>/` exists with `change.md`; research not done. |
| `researched` | `research.md` exists in the change folder. |
| `planned` | `plan.md` exists with a `## Progress` section. |
| `implementing` | Progress section has at least one `[x]` and at least one `[ ]`. |
| `complete` | Progress section is fully `[x]`. |

## 4. Stack

The classic test base for this project. AI-native tools (if any) carry a
`checked:` date so future readers can see which lines need re-verification.

| Layer | Tool | Version | Notes |
|---|---|---|---|
| unit + integration | Vitest | ^5.1.2 | `vitest.config.ts`: node env, `src/**/*.test.ts`, alias `@`, stub `astro:middleware`; 25 plików testów (src/lib, src/lib/ai, middleware, trasy) |
| database (pgTAP) | Supabase CLI + pgTAP | ^2.122.0 | `npm run db:test`, 8 plików w `supabase/tests/database/`; wymaga lokalnego stacku (Docker/WSL) |
| HTTP smoke | `scripts/smoke.mjs` | n/a | Dependency-free Node; write steps z `SMOKE_WRITE_STEPS=1` (lokalnie/CI), prod z `SMOKE_ANONYMOUS=1` |
| API mocking | none (no MSW) | — | Brak MSW; granice stubowania: globalny stub `fetch` w testach route (Gemini/Groq), stub query-buildera `src/test/supabase-query-stub.ts`, `src/test/log-capture.ts`, `page.route` w E2E |
| e2e / browser | Playwright | ^1.66.0 | `playwright.config.ts`: projekt `setup` + `chromium`, 5 plików `tests/e2e/*.spec.ts`, logowanie `tests/e2e/auth.setup.ts`, wspólny helper `tests/e2e/support/voice.ts`; stub endpointów AI/STT przez `page.route`, fake media + fake `AudioContext`, `page.clock`; `npm run test:e2e` w jobie `smoke` na istniejącym preview z `E2E_REUSE_SERVER=1`, Chromium instalowany w CI, konto E2E z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup`, bez live providerów |
| accessibility | none yet | — | Brak axe-core; poza priorytetem tego rollouttu |
| (optional) AI-native | chrome-devtools MCP — checked: 2026-12-18 | n/a | Tylko weryfikacja przepływu głosu/AskPanel w przeglądarce; nie do snapshotów UI ani live providerów |
| coverage | none | — | Brak progu pokrycia; sygnał oparty na ryzykach |

**Stack grounding tools (current session):**
- Docs: none (brak Context7 / framework docs MCP; Microsoft Learn MCP nie dotyczy stosu) — oparto się na lokalnych manifestach i konfiguracjach; checked: 2026-12-18
- Search: websearch dostępny, nieużywany (wersje z `package.json`); checked: 2026-12-18
- Runtime/browser: chrome-devtools MCP dostępny — możliwa weryfikacja przepływu głosu/AskPanel w przeglądarce; checked: 2026-12-18
- Provider/platform: none dla GitHub/Cloudflare/Supabase (MCP Bitbucket/Jira/Jenkins/SonarQube obecne, nie dotyczą tego repo) — brak integracji bramek; checked: 2026-12-18

## 5. Quality Gates

The full set of gates that must pass before a change reaches production.
"Required for §3 Phase <N>" means the gate is enforced once that rollout
phase lands; before that, the gate is `planned`.

| Gate | Where | Required? | Catches |
|---|---|---|---|
| lint + typecheck | local + CI | required | syntactic / type drift |
| unit + integration | local + CI | required | logic regressions (currently 25 plików Vitest) |
| pgTAP DB tests + type freshness | CI `smoke` job | required | RLS / cascade / schema drift |
| HTTP smoke (write steps lokalnie, anonimowo na prodzie) | CI `smoke` + deploy | required | broken auth/CRUD/AI validation/observability paths |
| cross-account HTTP integration | CI smoke job (push + PR) | required | IDOR, silent failures, data loss |
| AI/STT deterministic safety + PII checks | local + CI | required | ungrounded citations, provider-error leakage, PII in logs/bundle |
| browser voice-input flow | local + CI smoke job (push/PR) | required | broken recording/VAD/alert flow in the browser |
| manual Polish STT checklist (≥9/10) | manual before release (README + `manual-stt-evaluation.md` w zarchiwizowanym folderze zmiany) | required | real Polish recognition quality |
| rule pointer to test-plan + npm run verify | local (AGENTS.md + npm run verify) | recommended | regressions at edit time, agents missing the cookbook |
| production deploy smoke | CD after deploy (when vars.PRODUCTION_URL is set) | required (existing) | environment-specific failures |

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships.

### 6.1 Adding a unit test

- **Location**: `src/lib/` and `src/lib/ai/` obok testowanego modułu (`src/**/*.test.ts`).
- **Naming**: `<module>.test.ts`.
- **Reference test**: `src/lib/ai/gemini.test.ts` i `src/lib/ai/groq.test.ts` (kontrakty żądań, mapowanie błędów providerów na `timeout|rate_limited|unavailable|invalid_response`, brak wycieku treści providera), `src/lib/observability.test.ts` + `src/test/log-capture.ts` (PII-safe logi/granice loggera), `src/lib/logging-static.test.ts` i `src/lib/ai/guardrails.test.ts` (statyczne guardraile).
- **Run locally**: `npm test`.

### 6.2 Adding an integration test

- **Location**: `scripts/http-integration.mjs` — nowe kroki dopisuj po istniejących krokach ryzyka #1/#5/#6; dwie prawdziwe sesje kont przez HTTP, odczyt wierszy przez service-role REST wyłącznie do asercji (wszystkie zapisy przez HTTP), świeże dane per scenariusz.
- **Mocking policy**: mockować tylko zewnętrzną granicę (Gemini/Groq fetch), nigdy RLS ani Supabase w testach izolacji.
- **Reference test**: `scripts/http-integration.mjs` — kroki ryzyka #1 (anonimowe przekierowania, cross-account 404/400 bez mutacji, brak wycieku B w HTML/JSON), #5 (allowlisty `?info=`/`?error=`, błędy walidacji i realny błąd DB → polski `role="alert"` + status z weryfikacją wiersza) oraz #6 (zmiana właściciela auta z historią usług, dokładne pola edycji, kaskady z nietkniętym kontem B); gałęzie `Supabase=null`/401 zostają w testach route (`src/lib/*-routes.test.ts`).
- **Run locally**: lokalny Supabase (`npx supabase start`, `npm run db:reset`), zbudowany `preview` na porcie 4321 (`npm run build && npm run preview -- --port 4321`) oraz zmienne `BASE_URL` (np. `http://localhost:4321`), `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`: `BASE_URL=http://localhost:4321 SUPABASE_URL=<API_URL> SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY> npm run test:http`.

### 6.3 Adding a browser test

- **Test type**: Playwright E2E dla przepływów wymagających prawdziwych API przeglądarki (Web Audio/VAD, `MediaRecorder`, `page.clock`, stany UI); stubować zewnętrzną granicę AI/STT zamiast wołać live providerów; bez snapshotów UI.
- **Location**: `tests/e2e/*.spec.ts` + wspólny helper `tests/e2e/support/voice.ts`; konfiguracja `playwright.config.ts` (projekt `setup` logujący przez `tests/e2e/auth.setup.ts` + projekt `chromium`).
- **Pattern**: seed `tests/e2e/seed.spec.ts`; `fakeMediaLaunchOptions` (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`), `installVoiceSpies` (tryb `vad-running` z kontrolowanym poziomem próbek lub `no-audio-context`, spy `getUserMedia`/tracków/`AudioContext`), `stubVoiceRoutes` (`page.route` dla `**/api/ai/transcribe` i `**/api/ai/ask` + liczniki/przechwycone żądania), `page.clock` (`installVoiceClock` przed nawigacją, `pauseAt` + `runFor` dla VAD i limitu 60 s) oraz `waitForAskPanelHydration` (brak `astro-island[ssr]`). Scenariusze manualnego stopu/retry wyłączają `AudioContext`, aby fake-device audio nie wyzwoliło VAD; dla obserwowalności statusów po limicie odpowiedź stubu trzyma bramka deferred promise sterowana przez test (nie stały `setTimeout`).
- **Reference tests**: `tests/e2e/voice-vad-autostop.spec.ts` (mowa → 1,8 s ciszy auto-stop; cisza od startu i stały ton bez stopu), `tests/e2e/voice-recording-limit.spec.ts` (limit 60 s + komunikat + transkrypcja bez auto-wysyłki), `tests/e2e/voice-mic-support.spec.ts` (brak wsparcia, odmowa `getUserMedia`, fallback bez `AudioContext`), `tests/e2e/voice-transcription-error-retry.spec.ts` (502 → alert → retry z tym samym audio), `tests/e2e/seed.spec.ts` (happy path bez auto-wysyłki).
- **Mocking policy**: stubować wyłącznie `POST /api/ai/transcribe` i `/api/ai/ask` przez `page.route`; nie używać live Groq/Gemini w testach i nie asertować dokładnej transkrypcji providera (transkrypt pochodzi ze stubu). Jakość ≥9/10 weryfikuje ręczna checklista (`README.md` + `manual-stt-evaluation.md` w zarchiwizowanym folderze zmiany).
- **Run locally**: lokalny Supabase + `E2E_USERNAME`/`E2E_PASSWORD` w `.env` (konto testowe — puste konto wystarcza, specy nie tworzą ani nie wymagają rekordów DB); `playwright.config.ts` buduje i uruchamia `preview` na porcie 4321 (`E2E_PORT` pozwala wybrać inny port), wymagane są niepuste `GEMINI_API_KEY`/`GROQ_API_KEY` (placeholdery wystarczają, bo providery są stubowane); uruchom `npm run test:e2e` (przy braku przeglądarki najpierw `npx playwright install chromium`). Wpięcie w CI: job `smoke` instaluje Chromium, tworzy konto z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup` i uruchamia `npm run test:e2e` z `E2E_REUSE_SERVER=1` na istniejącym preview, bez live providerów; artefakty `playwright-report`/`test-results` są uploadowane.

### 6.4 Adding a test for a new API endpoint

- **Test type**: integration (preferred).
- **Pattern**: cudze ID → 404 (albo 400, gdy endpoint waliduje formularz przed sprawdzeniem rekordu) bez mutacji — porównaj pełne wiersze przed/po przez service-role; błąd walidacji/RLS/DB → polski komunikat `role="alert"` i właściwy status (302/400/404/500) bez pozornego sukcesu; po sukcesie przejdź za przekierowaniem, sprawdź allowlistę `?info=`/`?error=` i zweryfikuj dokładne wartości oraz niezmienione `user_id`/`created_at` w wierszu DB; log bez PII.
- **Reference test**: `scripts/http-integration.mjs` — kroki ryzyka #1 (izolacja i brak mutacji), #5 (allowlisty, 302/400/500 z alertem i weryfikacją wiersza) oraz `GET /api/clients/search` (400/200 JSON z `Cache-Control: no-store`); gałęzie `Supabase=null`/401: `src/lib/*-routes.test.ts`.
- **When to add e2e instead**: tylko gdy tryb awarii wymaga pełnego przepływu w przeglądarce (np. nagrywanie głosu w §3 Phase 3).

### 6.5 Adding a test for a new database rule/migration

- **Test type**: pgTAP w `supabase/tests/database/*.sql` (istniejący wzorzec: `owner_isolation_test.sql`, `rls_guard_test.sql`, `record_updates_test.sql`, `record_deletions_test.sql`).
- **Pattern**: `record_updates_test.sql` — dane dwóch kont, `set local role authenticated` + `request.jwt.claims`, potem asercje SQL: zmiana właściciela auta w ramach konta z zachowaniem usługi i spójnych widoków (`vehicles_with_owners`, `clients_with_counts`), pełne edycje pól z nietkniętymi `user_id`/`created_at`/`vehicle_id` i drugą usługą, no-write po odrzuconym UPDATE (`throws_ok` z kodem `23503`/`23514`/`42501` + asercja niezmienionego wiersza) oraz zero wierszy przy cross-account UPDATE; kaskady i usuwanie pojedynczej encji: `record_deletions_test.sql`. Na granicy HTTP te same niezmienniki (zmiana właściciela, dokładne pola, kaskady z nietkniętym kontem B) pokrywają kroki ryzyka #6 w `scripts/http-integration.mjs`.
- **Run locally**: `npm run db:reset && npm run db:test`.

### 6.6 Per-rollout-phase notes

(Optional. After each phase lands, /10x-implement appends a 2-3 line note here capturing anything surprising the rollout phase taught.)

- **Phase 1 (cross-account & data-integrity HTTP coverage)**: pgTAP sam nie dowodzi granicy HTTP — te same polityki RLS przechodzą, a mapowanie 404/400/503 i allowlisty `?info=`/`?error=` weryfikuje dopiero dwukontowy skrypt na zbudowanym `preview` z odczytem wierszy service-role. Dosłowny znak NUL (`%00`) w polu tekstowym to niezawodny wektor realnego błędu DB → 500 bez mocków providerów, a scenariusze kaskad muszą robić pełny snapshot konta B przed i po każdej destrukcyjnej operacji.
- **Phase 2 (AI/STT deterministic safety & PII guardrails)**: Przy co najmniej jednym ważnym cytowaniu narracja modelu nie jest weryfikowana semantycznie — ograniczenie utrwala test route integration, a ręczna ocena dała 3/3 (bez wymyślonej usługi). 28 s to próg `operation.slow` i podstawa timeoutów (27 s wspólnego deadline'u Ask i 25 s timeoutów Gemini/Groq), a nie twardy deadline całego żądania; logger nie redaguje telefonów, nazwisk, numerów rejestracyjnych ani opisów usług w dowolnych stringach ani w `errorMessage`. Statyczne guardraile mają allowlistę 13 stron/46 wywołań i wykluczenie `*.test.ts` po review F2.
- **Phase 3 (Polish voice-input flow & acceptance loop)**: `page.clock` + fake `AudioContext`/`AnalyserNode` dają deterministyczny VAD i limit 60 s bez realnego czekania; w scenariuszach manualnego stopu i retry trzeba wyłączyć `AudioContext` (`no-audio-context`), aby fake-device audio nie wyzwoliło VAD. Stały `setTimeout` w route stubie limitu powodował wyścig z asercją statusu — zastąpiono go bramką deferred promise sterowaną przez test, a cleanup `AudioContext` jest asertowany obok `track.stop()`. Ręczna ocena ≥9/10 wypadła 10/10 (Chromium + Microsoft Edge) i jest zapisana w `manual-stt-evaluation.md` w zarchiwizowanym folderze zmiany.

## 7. What We Deliberately Don't Test

Exclusions agreed during the rollout. Future contributors should respect
these unless the underlying assumption changes.

- **Visual snapshoty UI i list** — kruche przy zmianach stylów, nic nie wykrywają w tym projekcie. Re-evaluate if visual regressions become a recurring defect. (Source: `context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:45`, `context/archive/2026-12-17-testing-polish-voice-input-flow/plan.md:37`.)
- **Live testy Gemini/Groq w CI** — kosztowne i niedeterministyczne; jakość polskiego STT weryfikuje ręczna checklista (≥9/10, `README.md` → `### Ręczna ewaluacja AI i polskiego STT`), a jakość odpowiedzi AI ręczna ocena w archiwum Phase 2 (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:16`, 3/3); deterministyczne ścieżki błędów są stubowane. Re-evaluate if a stable, budgeted live evaluation pipeline is adopted. (Source: `context/archive/2026-12-16-grounded-service-history-search/plan.md:43`, `context/archive/2026-12-17-testing-cross-account-data-integrity/plan.md:45`.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-18
- Stack versions last verified: 2026-12-18
- AI-native tool references last verified: 2026-12-18

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
