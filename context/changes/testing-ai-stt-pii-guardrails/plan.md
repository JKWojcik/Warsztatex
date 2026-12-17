# AI/STT deterministic safety & PII guardrails — Phase 2 Implementation Plan

## Overview

Dostarczyć deterministyczne guardraile Phase 2 z `context/foundation/test-plan.md` dla ryzyk #2, #3 i #4: testy granicy cytowań i źródeł przez prawdziwy przepływ trasy, kontrakt błędów providerów i progu 28 s, czysty stan retry `AskPanel`, PII-safe logi oraz statyczną kontrolę źródeł i bundla klienta. Plan nie uruchamia live Gemini/Groq w CI, nie zmienia schematu bazy i jawnie dokumentuje ograniczenia obecnego kontraktu.

## Current State Analysis

- **Grounding #2:** `parseModelAnswer` waliduje ścisły JSON, a `resolveGroundedAnswer` filtruje cytowania po `serialized.included` z tego samego żądania i buduje karty źródeł z wierszy DB; brak ważnych źródeł daje `AI_NO_MATCH_MESSAGE` i `sources: []` (`src/lib/ai/grounding.ts:347-445`, `src/lib/ai/search.ts:88-95`). Przy co najmniej jednym ważnym źródle narracja modelu wraca bez weryfikacji (`src/lib/ai/grounding.ts:440-444`).
- **Awarie i budżet #3:** providerzy mapują błędy na cztery kody bez surowej treści (`src/lib/ai/types.ts:49-51`, `src/lib/ai/gemini.ts:163-199`, `src/lib/ai/groq.ts:71-105`), a trasy zwracają polskie komunikaty i `Cache-Control: no-store` (`src/pages/api/ai/ask.ts:18-25,81-137`, `src/pages/api/ai/transcribe.ts:23-35,113-157`). `withOperation` emituje `operation.slow` dopiero po zakończeniu callbacku, bez anulowania (`src/lib/observability.ts:195-223`); stałe to 28 s budżetu, 27 s deadline i 25 s timeoutów (`src/lib/ai/config.ts:30-33`). `AskPanel` zachowuje pytanie i ręczne ponowienie, ale logika jest inline w komponencie (`src/components/ai/AskPanel.tsx:583-682,780-789`).
- **PII i logi #4:** logger filtruje wybrane klucze i e-maile/JWT/Bearer, ale `serializeError` zachowuje surowy `errorMessage`, nie jest rekurencyjny i nie redaguje telefonów/nazwisk/rejestracji/opisów (`src/lib/observability.ts:23-69,110-155`). Trasy rekordów redukują błędy PostgREST do `errorCode` i stałych komunikatów (`src/lib/records.ts:362-384`, `src/pages/api/vehicles.ts:60-70`). Istniejące testy tras używają `toMatchObject` i nie sprawdzają wartości surowych `message`/`details`/`hint`; `.astro` mają 46 wywołań `logger.*` w 13 stronach bez harnessu runtime.
- **Testy i CI:** Vitest działa w node i obejmuje `src/**/*.test.ts`, bez DOM/RTL/Playwright (`vitest.config.ts:11-15`, `package.json:20-61`). Testy tras mockują `@/lib/ai/search`/`transcribeAudio`, więc surowa odpowiedź `fetch` nie przechodzi do trasy (`src/lib/ai-ask-route.test.ts:32-34`, `src/lib/ai-transcribe-route.test.ts:31-33`). CI po buildzie sprawdza tylko brak tras `.test` (`/.github/workflows/ci.yml:23-34`), a skan `dist/client` nie istnieje.

## Desired End State

Po zakończeniu planu:

- `npm test` przechodzi deterministycznie bez sieci i prawdziwych kluczy AI, pokrywając granicę cytowań/źródeł, awarie providerów, timeouty, próg `operation.slow` 28 s, brak automatycznego retry, stan retry `AskPanel`, PII-safe logi oraz statyczne granice importów i logowania.
- `npm run build && npm run check:bundle` skanuje `dist/client` i kończy się błędem przy wycieku nazw sekretów, placeholdera `ci-placeholder`, `astro:env/server` lub modułów serwerowych do bundla klienta; krok jest wpięty w job `ci` po buildzie.
- Plan i testy jawnie opisują ograniczenia: narracja modelu nie jest weryfikowana przy ważnym cytowaniu (ręczna ocena), 28 s to próg logowania i timeoutów providerów, a nie twardy deadline całego żądania, a auth/middleware `serializeError` pozostaje poza hardeningiem.

### Key Discoveries:

- Stuby `fetch` są już w testach providerów, a `runGroundedSearch` przyjmuje `now`/`fetchImpl`; trasy nie przyjmują `fetchImpl`, więc route integration wymaga `vi.stubGlobal("fetch")` z cleanupem i mocków tylko `@/lib/ai/env`/`@/lib/supabase` (`src/lib/ai/gemini.ts:21-29`, `src/lib/ai/groq.ts:7-14`, `src/lib/ai/search.ts:15-36`).
- Prawdziwy loader można ćwiczyć bez Supabase przez istniejący stub query-buildera z `src/lib/ai/account-data.test.ts:43-118`; rekord pominięty przez limit kontekstu można uzyskać, przekraczając `AI_CONTEXT_MAX_CHARS` i zadając pytanie bez terminów wyszukiwania (`src/lib/ai/account-data.ts:327-329,355-356,476-549`, `src/lib/ai/grounding.ts:264-345`).
- `operation.slow` powstaje tylko po zakończeniu callbacku, gdy `durationMs > budgetMs`; test progu 28 s może przesunąć `performance.now` w stubie fetch zamiast czekać (`src/lib/observability.ts:200-214`).
- Statyczne testy mogą użyć istniejącego `typescript` compiler API (`package.json:58`) do analizy importów i wywołań logów bez nowych zależności; `.astro` wymagają allowlisty, bo nie ma harnessu Astro/DOM.
- `dist/client` jest publicznym katalogiem assetów, a `dist/server` legalnie zawiera kod serwera i mapy; skan bundla musi obejmować wyłącznie `dist/client` i nie może wypisywać dopasowanych wartości (`astro.config.mjs:11-17`, `wrangler.jsonc:4-11`).

## What We're NOT Doing

- Nie zmieniamy runtime, żeby weryfikować semantycznie narrację modelu ani odrzucać wymyślonych usług przy ważnym cytowaniu; utrwalamy obecną granicę i zostawiamy jakość narracji ręcznej ocenie.
- Nie dodajemy twardego deadline `Promise.race` na całym żądaniu, preflightcie ani odczycie body providera; testujemy obecny kontrakt timeoutów i `operation.slow`.
- Nie hardeningujemy auth ani middleware: `serializeError` w auth/middleware pozostaje jawnie udokumentowanym ograniczeniem poza zakresem Phase 2.
- Nie dodajemy jsdom, React Testing Library, Playwright, MSW ani nowych zależności runtime/SDK; interakcje DOM i przepływ głosu należą do Phase 3.
- Nie wstrzykujemy `fetchImpl` do tras produkcyjnych; testy używają globalnego stubu `fetch` z cleanupem.
- Nie dodajemy retry automatycznego, nowych tabel/migracji/RLS, zapisu pytań/odpowiedzi/nagrań, zmian `database.types.ts` ani live testów Gemini/Groq w CI.
- Nie przepisujemy cookbooka ani reguł `test-plan.md` z Phase 4; dokumentacja w tym planie ogranicza się do polecenia `check:bundle` i jawnych ograniczeń kontraktu.

## Implementation Approach

Faza 1 buduje wspólny harness testowy i route integration Ask przez prawdziwy loader, serializację, grounding i stubowany fetch, utrwalając granicę cytowań/no-match oraz ograniczenie narracji. Faza 2 dokłada macierz awarii providerów, fake timery, test progu 28 s i czysty helper stanu `AskPanel` bez DOM. Faza 3 wzmacnia testy loggera, logów rekordów/AI i dodaje statyczne guardraile AST dla klienta, AI i `.astro`. Faza 4 dodaje skrypt skanujący `dist/client`, wpięcie w CI i pełną weryfikację z ręczną oceną narracji.

## Critical Implementation Details

- **Granica groundingu:** test z ważnym cytowaniem i wymyśloną narracją musi jawnie opisywać obecny kontrakt (odpowiedź przechodzi), a nie udawać, że mock weryfikuje jakość; nieznane cytowanie o poprawnym kształcie daje 200/no-match, a zły kształt cytowania daje 502/invalid_response.
- **Semantyka budżetu:** 28 s nie jest twardym anulowaniem; test `operation.slow` używa `performance.now` (w `observability.ts:200-214`), a timeouty providerów — fake timerów i stubu `fetch`, który odrzuca po `AbortSignal`.
- **Seam testowy:** route integration nie mockuje `search`, `grounding`, `gemini`, `groq` ani `account-data`; mockuje tylko `@/lib/ai/env` i `@/lib/supabase` (zwracający stub query-buildera) i stubuje globalny `fetch`, z `vi.unstubAllGlobals()` w `afterEach`.
- **Bezpieczeństwo skanów:** skrypt bundla skanuje tylko `dist/client`, wypisuje wyłącznie ścieżkę względną i nazwę reguły (bez dopasowanej treści i wartości env) i nie skanuje `dist/server`; testy AST nie mogą wymagać nowych zależności ani rozwiązywać dynamicznych importów.

---

## Phase 1: Grounding i granica cytowań — testy integracyjne

### Overview

Ta faza tworzy wspólną infrastrukturę testową i pierwszy route integration `POST /api/ai/ask`, który przechodzi przez prawdziwy loader (na stubie query-buildera), serializację kontekstu, wywołanie Gemini ze stubowanym `fetch`, walidację cytowań i budowę źródeł. Utrwala wymagania #2 i jawnie dokumentuje ograniczenie narracji.

### Changes Required:

#### 1. Wspólny stub zapytań Supabase

**File**: `src/test/supabase-query-stub.ts` (nowy)

**Intent**: Wyodrębnić istniejący stub query-buildera z `src/lib/ai/account-data.test.ts:43-118`, aby testy route integration mogły ćwiczyć prawdziwy `loadAccountData` bez mockowania modułu loadera i bez połączenia z Supabase.

**Contract**: Eksportuje fabrykę klienta z łańcuchem `from/select/order/range/or/in/eq/limit/abortSignal`, rejestruje zapytania i pozwala skonfigurować wyniki per tabela/strona lub błąd PostgREST. `account-data.test.ts` importuje fabrykę i zachowuje dotychczasowe asercje bez zmiany zachowania testów.

#### 2. Wspólny helper przechwytywania logów

**File**: `src/test/log-capture.ts` (nowy)

**Intent**: Ujednolicić przechwytywanie i asercje logów w testach tras oraz loggera, aby uniknąć kopiowania parserów i słabych asercji `toMatchObject`.

**Contract**: Instaluje spy `console.info/warn/error` z cleanupem, parsuje linie JSON, oddziela standardowy envelope (`ts`, `level`, `event`, `requestId`, opcjonalne `cfRay`/`userId`) od pól wywołującego, wspiera dokładne porównanie payloadu, listy zdarzeń, zakazanych kluczy oraz brak surowych markerów PII/sekretów we wszystkich złapanych liniach. Helper nie maskuje dodatkowych pól i nie zmienia `src/lib/observability.ts`.

#### 3. Route integration Ask — granica cytowań i źródeł

**File**: `src/lib/ai-ask-route.integration.test.ts` (nowy)

**Intent**: Udowodnić deterministycznie przez prawdziwy łańcuch `POST /api/ai/ask → loadAccountData → runGroundedSearch → serializeAccountData → generateGroundedAnswer → resolveGroundedAnswer`, że źródła pochodzą z DB, cytowania spoza żądania są odrzucane, a brak ważnych źródeł daje polski no-match.

**Contract**: Mockuje tylko `@/lib/ai/env` (stałe testowe klucze/model) i `@/lib/supabase` (zwraca `src/test/supabase-query-stub.ts`), stubuje globalny `fetch` z cleanupem i nie mockuje `search`/`account-data`/`grounding`/`gemini`. Przypadki: (a) poprawna odpowiedź z ważnym cytowaniem usługi → 200 z kartą źródła z pól DB i `limited: false`, jedno wywołanie `fetch`; (b) poprawne kształtem, ale nieznane cytowanie → 200 `AI_NO_MATCH_MESSAGE`, `sources: []`, tekst modelu nieobecny; (c) rekord pobrany przez loader, ale pominięty przez limit 60 tys. znaków (duży opis usługi i pytanie bez terminów wyszukiwania) → kontekst w żądaniu Gemini nie zawiera pominiętego ID/opisu, a cytowanie tego ID daje 200 no-match z `limited: true`; (d) puste konto → 200 `AI_NO_DATA_MESSAGE`, brak wywołania `fetch`; (e) zły kształt cytowania lub zły JSON modelu → 502 `AI_ANSWER_FAILED_MESSAGE` i log `invalid_response`, odrębny od nieznanego ID; (f) ważne cytowanie + wymyślona narracja → 200 z niezmienioną narracją i tylko źródłem z DB, nazwany jawnie jako obecne ograniczenie kontraktu.

### Success Criteria:

#### Automated Verification:

- Testy harnessu i integracji Ask przechodzą: `npx vitest run src/lib/ai-ask-route.integration.test.ts src/lib/ai/account-data.test.ts`
- Istniejące testy grounding/search/ask nie regresują: `npx vitest run src/lib/ai/grounding.test.ts src/lib/ai/search.test.ts src/lib/ai-ask-route.test.ts`
- Lint i typecheck przechodzą: `npm run lint && npx astro check`

#### Manual Verification:

- Przejrzyj scenariusze Phase 1 i potwierdź, że nieznane/niepełne cytowania oraz rekord pominięty przez limit kontekstu dają polski no-match z pustymi źródłami, a ograniczenie narracji jest jawnie udokumentowane.

**Implementation Note**: Po zakończeniu fazy i przejściu automatycznych weryfikacji zatrzymaj się na ręczne potwierdzenie przed przejściem do kolejnej fazy. Wpisy `- [ ]` dla tych kryteriów znajdują się wyłącznie w sekcji `## Progress` na końcu planu.

---

## Phase 2: Awarie providerów, budżet 28 s i helper retry AskPanel

### Overview

Ta faza domyka deterministyczne testy awarii providerów i budżetu 28 s dla obu tras oraz przenosi decyzje o zachowaniu pytania/retry z `AskPanel` do czystego modułu testowalnego w node. Nie zmienia runtime poza ekstrakcją helpera.

### Changes Required:

#### 1. Rozszerzenie integracji Ask o awarie, timeout i próg 28 s

**File**: `src/lib/ai-ask-route.integration.test.ts` (modyfikacja)

**Intent**: Przejść od surowej odpowiedzi stubowanego `fetch` przez prawdziwą trasę i klienta Gemini do statusu, komunikatu i logu, bez mockowania providera/search.

**Contract**: Dodaje przypadki: 429 z surowym ciałem zawierającym marker PII/sekretu → 429 `AI_RATE_LIMITED_MESSAGE`, dokładny warn `{ operation: "ai.search", provider: "gemini", errorCode: "rate_limited" }`, jedno wywołanie `fetch`, brak markera w odpowiedzi/logach; 500/503 → 502 `AI_ANSWER_FAILED_MESSAGE` i log `unavailable`; 200 z nie-JSON/złym JSON zewnętrznym → 502 `unavailable`; 200 z poprawnym envelope i złym payloadem modelu → 502 `invalid_response`; wiszący `fetch` z fake timerami i odrzuceniem na `AbortSignal` po `AI_LLM_TIMEOUT_MS` → 504 `AI_TIMEOUT_MESSAGE`, `signal.aborted`, log `timeout`, jedno wywołanie `fetch`; test `operation.slow` przez przesunięcie `performance.now` w stubie fetch do `28_001` → warn `{ operation: "ai.search", durationMs: 28001, budgetMs: 28000 }` bez `operation.completed`. Wszystkie logi asertowane dokładnie przez `src/test/log-capture.ts`.

#### 2. Route integration Transcribe ze stubowanym fetch

**File**: `src/lib/ai-transcribe-route.integration.test.ts` (nowy)

**Intent**: Udowodnić ten sam kontrakt błędów, timeoutu, logów i braku auto-retry dla `POST /api/ai/transcribe` przez prawdziwy `transcribeAudio` i multipart `FormData`.

**Contract**: Mockuje tylko `@/lib/ai/env`; stubuje globalny `fetch` z cleanupem. Przypadki: poprawny plik → 200 `{ text }` z przyciętym tekstem, jedno wywołanie `fetch` i poprawne pola multipart (`model`, `language`, `response_format`, `file`); tekst > 500 znaków → 400 `AI_TRANSCRIBE_TOO_LONG_MESSAGE`; 429 z markerem PII/sekretu → 429 `AI_TRANSCRIBE_RATE_LIMITED_MESSAGE` i dokładny warn; 500/503 → 502 `AI_TRANSCRIBE_FAILED_MESSAGE` i log `unavailable`; 200 nie-JSON/zły JSON/pusty tekst → 502 z rozróżnieniem `unavailable`/`invalid_response`; wiszący `fetch` + fake timery po `AI_STT_TIMEOUT_MS` → 504 `AI_TRANSCRIBE_TIMEOUT_MESSAGE`, `signal.aborted`, log `timeout`, jedno wywołanie `fetch`; `operation.slow` przez `performance.now` → warn z `budgetMs: 28_000`. Wszystkie odpowiedzi i logi wolne od markerów PII/sekretów.

#### 3. Czysty helper stanu AskPanel

**File**: `src/lib/ai/ask-panel-state.ts` (nowy)

**Intent**: Wyodrębnić z `AskPanel` decyzje o walidacji, błędach, zachowaniu pytania i wyborze retry do modułu bez React/DOM/fetch, zachowując dokładnie dotychczasowe zachowanie.

**Contract**: Moduł client-safe importuje tylko `@/lib/ai/{config,messages,types,validation}` i eksportuje `PanelPhase`, `isBusyPhase` oraz czyste przejścia: `resolveAskInput` (trim/1–500), `questionEdited` (czyści retry), `resolveAskResponse` (używa `parseAskResponse`/`readApiError`), `askStartTransition`, `askFailureTransition(question, error)` (zachowuje pytanie i ustawia retry), `askSuccessTransition`, `selectRetryTarget` (audio ma pierwszeństwo przed pytaniem), `canSubmitAsk`, `shouldShowRetry`, `resolveTranscribeHttpResult` (audio zachowane dla 429/≥500 i złego/nie-JSON/network, czyszczone dla 400/413; używa walidacji tekstu ≤ 500), `transcribeStartTransition`, `transcribeValidationFailedTransition`, `transcribeSucceededTransition` (tekst do pola, bez auto-wysyłki, czyści retry) oraz `transcribeFailedTransition`. Nie przenosi `fetch`, `AbortController`, redirectów, refów ani `MediaRecorder`.

#### 4. Wpięcie helpera w AskPanel

**File**: `src/components/ai/AskPanel.tsx` (modyfikacja)

**Intent**: Zastąpić inline'owe gałęzie stanu wywołaniami z `ask-panel-state.ts`, aby test node sprawdzał rzeczywisty kontrakt używany przez komponent.

**Contract**: `AskPanel` importuje helper i stosuje zwrócone pola do istniejących `useState`; zachowuje fetch, obsługę `response.redirected`, `AbortController`, fokus, `MediaRecorder`/VAD i renderowanie. Zachowanie pytania, błędu, retry i transkrypcji pozostaje bez zmian.

#### 5. Testy helpera stanu

**File**: `src/lib/ai/ask-panel-state.test.ts` (nowy)

**Intent**: Deterministycznie utrwalić sekwencje stanu, których nie da się sprawdzić w node bez ekstrakcji, bez tautologicznego kopiowania implementacji.

**Contract**: Testy używają prawdziwych `parseAskResponse`, `readApiError` i `validateAudioUpload`. Sprawdzają: błąd pytania zachowuje wpisany tekst i ustawia retry; sukces czyści retry i ustawia odpowiedź; edycja czyści retry bez czyszczenia błędu/odpowiedzi; niepoprawne wejście ustawia komunikat i czyści retry pytania/odpowiedź, zostawiając tekst i retry audio; 429/5xx/network/zły 200 nagrania zachowują blob, 400/413 czyszczą blob z komunikatem; sukces transkrypcji zastępuje pole przyciętym tekstem, czyści błędy/retry i nie wywołuje auto-ask; audio ma pierwszeństwo w `selectRetryTarget`; `canSubmitAsk`/`shouldShowRetry` blokują busy/puste/za długie i pokazują retry tylko w idle z celem.

### Success Criteria:

#### Automated Verification:

- Integracyjne testy awarii Ask i Transcribe przechodzą: `npx vitest run src/lib/ai-ask-route.integration.test.ts src/lib/ai-transcribe-route.integration.test.ts`
- Testy czystego helpera AskPanel i walidacji klienta przechodzą: `npx vitest run src/lib/ai/ask-panel-state.test.ts src/lib/ai/client.test.ts src/lib/ai/validation.test.ts`
- Lint i typecheck przechodzą: `npm run lint && npx astro check`

#### Manual Verification:

- Ręcznie sprawdź w UI, że błąd pytania zachowuje wpisany tekst, pokazuje polski alert i „Spróbuj ponownie”, a ponowienie wysyła to samo pytanie bez automatycznego retry.

**Implementation Note**: Po zakończeniu fazy i przejściu automatycznych weryfikacji zatrzymaj się na ręczne potwierdzenie przed przejściem do kolejnej fazy.

---

## Phase 3: PII, logi i statyczne guardraile źródeł

### Overview

Ta faza utrwala granice loggera, dokładne pola logów AI/rekordów oraz statyczne reguły importów i logowania. Negatywne testy loggera dokumentują jego ograniczenia zamiast zakładać, że denylist pokrywa wszystkie miejsca.

### Changes Required:

#### 1. Negatywne testy loggera i serializacji błędów

**File**: `src/lib/observability.test.ts` (modyfikacja)

**Intent**: Udowodnić, co logger faktycznie robi z PII w bezpiecznych nazwach pól, `errorMessage`, zagnieżdżonych obiektach i `event`, aby wymuszać bezpieczne pola po stronie wywołujących.

**Contract**: Dodaje testy: PII (nazwisko, telefon, rejestracja, opis) w `errorMessage`/`message`/`details`/`errorDetails`/`hint` pozostaje nietknięte poza redakcją e-maila; `serializeError` zachowuje surowy `errorMessage` i usuwa `stack`/`details`/`hint`; `withOperation` przy wyjątku loguje `operation.failed` z surowym `errorMessage`; zagnieżdżone obiekty nie są rekurencyjnie czyszczone; `event` nie jest redagowany; dokładny zestaw kluczy logu obejmuje wyłącznie envelope i przekazane pola.

#### 2. Dokładne asercje logów i błędów tras rekordów

**File**: `src/lib/record-routes.test.ts`, `src/lib/service-routes.test.ts`, `src/lib/client-search-route.test.ts`, `src/lib/records.test.ts` (modyfikacje)

**Intent**: Zastąpić słabe `toMatchObject` i częściowe sprawdzanie PII dokładnymi asercjami, które dowodzą braku surowych pól PostgREST w logach i komunikatach, w tym dla duplikatu numeru rejestracyjnego.

**Contract**: Fixture błędów zawierają unikalne markery `message`/`details`/`hint` oraz PII (`FULL_NAME`, `PHONE`, `REGISTRATION`, `DESCRIPTION`); testy asertują dokładny payload logu (`{ operation }` lub `{ operation, errorCode }`) i dokładne zdarzenia (`operation.completed`/`operation.failed`), brak zakazanych kluczy i markerów we wszystkich wywołaniach console; duplikat auta `23505` daje stały polski `DUPLICATE_REGISTRATION_MESSAGE`, log warn `{ operation: "records.vehicle.create", errorCode: "23505" }`, bez logu error i bez surowych wartości; `clients/search` sprawdza wszystkie spy, nie tylko ostatnią linię; `records.test.ts` rozszerza ignorowanie `message`/`details`/`hint` o PII.

#### 3. Dokładne logi tras AI

**File**: `src/lib/ai-ask-route.test.ts`, `src/lib/ai-transcribe-route.test.ts` (modyfikacje)

**Intent**: Utrwalić, że dla AI wywołujący przekazują wyłącznie bezpieczne pola w każdym scenariuszu, także przy walidacji wejścia i zmapowanych błędach.

**Contract**: Testy używają `src/test/log-capture.ts` do dokładnego porównania payloadów i list zdarzeń; sprawdzają brak kluczy `errorMessage`, `errorDetails`, `errorName`, `errorStatus`, `message`, `details`, `hint`, `stack`; asertują exact payload dla `ai.unavailable`, `ai.search_rate_limited`, `ai.search_timeout`, `ai.search_failed`, `ai.transcribe_rate_limited`, `ai.transcribe_timeout`, `ai.transcribe_failed` i `operation.completed`; przypadki preflight 401/400/413 nie produkują logów.

#### 4. Integracja błędu PostgREST z PII w Ask

**File**: `src/lib/ai-ask-route.integration.test.ts` (modyfikacja)

**Intent**: Domknąć łańcuch od surowego błędu query-buildera do odpowiedzi i logu trasy, bez mockowania loadera.

**Contract**: Query stub zwraca błąd `{ code, message, details, hint }` z markerami PII; trasa zwraca 500 `AI_DATA_FAILED_MESSAGE`, a jedyny log błędu to `{ operation: "ai.search", provider: "supabase", errorCode }`; żaden marker ani PII nie występuje w odpowiedzi, logach ani komunikatach.

#### 5. Statyczny guard logowania stron i źródeł

**File**: `src/lib/logging-static.test.ts` (nowy)

**Intent**: Ochronić 46 wywołań `logger.*` w 13 stronach `.astro` oraz nowe miejsca w zakresie AI/rekordów bez dodawania harnessu Astro.

**Contract**: Używa `typescript` compiler API do parsowania frontmatter `.astro` i plików TS. Allowlista 13 stron z dokładnymi liczbami wywołań: `index.astro` (2), `clients/index.astro` (2), `clients/[id].astro` (3), `clients/[id]/edit.astro` (5), `clients/[id]/delete.astro` (3), `vehicles/index.astro` (2), `vehicles/new.astro` (1), `vehicles/[id].astro` (4), `vehicles/[id]/edit.astro` (7), `vehicles/[id]/delete.astro` (3), `services/new.astro` (2), `services/[id]/edit.astro` (7), `services/[id]/delete.astro` (5). Dla każdego wywołania wymaga statycznego eventu `^records\.[a-z0-9_]+$`, jednego obiektu pól z kluczami tylko `operation`/`errorCode`, `operation` jako literał `^records\.[a-z0-9_.]+$`, a `errorCode` tylko jako `readRecordErrorCode(...) ?? undefined` lub `result.errorCode`; odrzuca spready, `serializeError` i `console.*`. Drugi skan obejmuje `src/pages/api/**/*.ts` bez `auth/`, `src/lib/ai/**/*.ts`, `src/lib/records.ts` i `src/lib/record-*.ts` i odrzuca `console.*`/`serializeError`; nowe strony lub wywołania wymagają świadomej aktualizacji allowlisty.

#### 6. Statyczny guard importów klienta, AI i zależności

**File**: `src/lib/ai/guardrails.test.ts` (nowy)

**Intent**: Zablokować niejawny import modułów serwerowych/sekretów do klienta oraz niepożądane logowanie, zapisy i SDK w warstwie AI.

**Contract**: Parsuje AST wszystkich nietestowych `src/**/*.tsx` i inline `<script>` w `.astro`, rozwiązuje importy/re-eksporty/dynamiczny `import`/`require` (pomijając type-only) i wymaga, by graf nie osiągał `astro:env/server`, `src/lib/ai/env.ts`, `gemini.ts`, `groq.ts`, `search.ts`, `account-data.ts`, `supabase.ts`; wymaga co najmniej jednego korzenia klienta. Skanuje runtime AI (`src/lib/ai/**/*.ts` bez testów + `src/pages/api/ai/*.ts`) i odrzuca `console.*`, wywołania `.insert/.update/.delete/.upsert` oraz obecność SDK `@google/genai`, `@google/generative-ai`, `googleapis`, `groq-sdk`, `openai` w mapach zależności `package.json`. Komunikaty błędów pokazują tylko `file:line -> <specifier lub naruszona API/nazwa pakietu>`.

### Success Criteria:

#### Automated Verification:

- Testy loggera i tras rekordów przechodzą: `npx vitest run src/lib/observability.test.ts src/lib/record-routes.test.ts src/lib/service-routes.test.ts src/lib/client-search-route.test.ts src/lib/records.test.ts`
- Testy logów AI i statycznych guardrailów przechodzą: `npx vitest run src/lib/logging-static.test.ts src/lib/ai/guardrails.test.ts src/lib/ai-ask-route.test.ts src/lib/ai-transcribe-route.test.ts src/lib/ai-ask-route.integration.test.ts`
- Lint i typecheck przechodzą: `npm run lint && npx astro check`

#### Manual Verification:

- Przejrzyj wyniki testów PII i potwierdź, że ograniczenia loggera oraz wyłączenie auth/middleware `serializeError` z zakresu są jawnie opisane.

**Implementation Note**: Po zakończeniu fazy i przejściu automatycznych weryfikacji zatrzymaj się na ręczne potwierdzenie przed przejściem do kolejnej fazy.

---

## Phase 4: Skan bundla klienta, CI i weryfikacja końcowa

### Overview

Ta faza dodaje zero-zależnościowy skan publicznego bundla klienta, wiąże go z CI po buildzie oraz domyka pełną weryfikację i ręczną ocenę narracji. Skan obejmuje wyłącznie `dist/client` i nie ujawnia dopasowanych wartości.

### Changes Required:

#### 1. Skrypt skanujący bundle klienta

**File**: `scripts/check-bundle.mjs` (nowy)

**Intent**: Wykryć w publicznych assetach klienta nazwy sekretów, placeholder CI i markery modułów serwerowych, z bezpiecznym raportowaniem błędów.

**Contract**: Zero-zależnościowy ESM uruchamiany jako `node scripts/check-bundle.mjs`; domyślny root to `dist/client` względem skryptu. Brak katalogu lub zero plików tekstowych → bezpieczny błąd i exit 1. Rekurencyjnie skanuje pliki tekstowe po allowliście rozszerzeń (`.js`, `.mjs`, `.cjs`, `.css`, `.html`, `.htm`, `.json`, `.txt`, `.xml`, `.svg`, `.webmanifest`, `.map`) oraz `_headers`/`_redirects`/`.assetsignore`, pomijając pliki binarne z licznikiem. Reguły: nazwy `GEMINI_API_KEY`, `GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_KEY`; placeholder `ci-placeholder`; markery `astro:env/server` i normalizowane ścieżki `/lib/ai/env`, `/lib/ai/gemini`, `/lib/ai/groq`, `/lib/ai/search`, `/lib/ai/account-data`, `/lib/supabase`. Nie dopasowuje samych słów `supabase`/`gemini`/`groq` ani nazw modeli. Wypisuje tylko ścieżkę względną i etykietę reguły (bez dopasowanej treści i wartości env), deduplikuje wyniki i kończy się exit 1 przy znalezisku lub exit 0 z liczbą przeskanowanych plików.

#### 2. Skrypt npm

**File**: `package.json` (modyfikacja)

**Intent**: Udostępnić ten sam lokalny i CI-owy punkt wejścia skanu bundla.

**Contract**: Dodaje skrypt `"check:bundle": "node scripts/check-bundle.mjs"` w `scripts`; nie zmienia zależności ani pozostałych skryptów.

#### 3. Krok CI po buildzie

**File**: `.github/workflows/ci.yml` (modyfikacja)

**Intent**: Egzekwować skan publicznego bundla w każdym push/PR do `master` na świeżym buildzie.

**Contract**: W jobie `ci` po kroku build dodaje krok `npm run check:bundle`; zachowuje istniejący skan tras `.test` w `dist/server` i nie zmienia jobów `smoke`/`deploy`.

#### 4. Minimalna dokumentacja polecenia i ograniczeń

**File**: `README.md`, `AGENTS.md` (modyfikacje)

**Intent**: Udokumentować nową bramkę oraz jawne granice kontraktu, żeby przyszli agenci nie interpretowali mocków jako dowodu jakości narracji ani 28 s jako twardego deadline.

**Contract**: Listy poleceń testowych zawierają `npm run check:bundle` po buildzie; sekcja testów/AI wyjaśnia, że testy pokrywają granicę źródeł/cytatowań i ścieżki błędów, narracja pozostaje w ręcznej ocenie, 28 s jest progiem `operation.slow`/timeoutów, a auth/middleware `serializeError` są poza zakresem Phase 2. Nie zmienia się cookbooka ani reguł `test-plan.md`.

### Success Criteria:

#### Automated Verification:

- Pełny zestaw bramek przechodzi: `npx astro sync && npm run lint && npm test && npx astro check`
- Build i skan bundla przechodzą: `npm run build && npm run check:bundle` (z niepustymi kluczami AI lub placeholderami)
- Skrypt bundla jest wpięty w job `ci` po buildzie i nie zmienia skanu tras `.test` w `dist/server`.

#### Manual Verification:

- Uruchom ręczną checklistę AI (co najmniej 3 pytania o zapisane usługi na prawdziwych kluczach) i oceń, czy odpowiedzi nie przedstawiają nieistniejących usług jako faktów; zapisz wynik i ograniczenie narracji.
- Sprawdź negatywny scenariusz `npm run check:bundle` z tymczasowym znacznikiem w `dist/client`: skrypt kończy się błędem i nie wypisuje wartości sekretu.

**Implementation Note**: Po zakończeniu fazy i przejściu automatycznych weryfikacji zatrzymaj się na ręczne potwierdzenie końcowe.

---

## Testing Strategy

### Unit Tests:

- `observability.test.ts`: negatywne zachowanie loggera, granice redakcji, `serializeError`/`withOperation` z PII, dokładny envelope.
- `ask-panel-state.test.ts`: przejścia retry/pytania/audio/error z użyciem prawdziwych walidatorów klienta.
- `records.test.ts`: mapowanie duplikatu i błędów PostgREST z markerami `message`/`details`/`hint`.
- `guardrails.test.ts` i `logging-static.test.ts`: AST importów, zakaz `console.*`/DML/SDK, allowlista 13 stron `.astro` i bezpieczne pola logów.

### Integration Tests:

- `ai-ask-route.integration.test.ts`: prawdziwy route → loader (stub query-buildera) → search/serializacja/grounding → Gemini z globalnym stubem `fetch`; cytowania, no-match, limit kontekstu, `limited`, ograniczenie narracji, błędy/timeout/slow/logi.
- `ai-transcribe-route.integration.test.ts`: prawdziwy route → Groq z globalnym stubem `fetch`; multipart, walidacja tekstu, 429/5xx/zły JSON/timeout/slow/logi.
- Rozszerzone testy tras rekordów i AI: dokładne payloady logów, brak surowych wartości PostgREST/providera i PII, brak `operation.failed` przy obsłużonych błędach.

### Manual Testing Steps:

1. Błąd pytania w `AskPanel`: tekst zostaje, polski alert i „Spróbuj ponownie”, ponowienie wysyła to samo pytanie bez auto-retry.
2. Ręczna checklista AI na prawdziwych kluczach (≥ 3 pytania): ocena narracji wobec zapisanych usług i zapisanie wyniku/ograniczenia.
3. Negatywny test `check:bundle` z tymczasowym znacznikiem `ci-placeholder` w `dist/client`: exit 1 i brak wydruku wartości.

## Performance Considerations

Testy nie czekają realnych 25 s: timeouty używają fake timerów, a próg 28 s jest sprawdzany przez kontrolowane przesunięcie `performance.now`. Skan bundla jest ograniczony do tekstowych assetów `dist/client`, a testy AST do małego zbioru plików źródłowych; nie wprowadzają nowych zależności ani kroków sieciowych.

## Migration Notes

Brak migracji bazy, zmian RLS lub `database.types.ts`. Nowe testy i skrypt nie zmieniają danych produkcyjnych; jedyną zmianą pipeline'u jest dodatkowy skan po buildzie w jobie `ci`.

## References

- Related research: `context/changes/testing-ai-stt-pii-guardrails/research.md`
- Change notes: `context/changes/testing-ai-stt-pii-guardrails/change.md`
- Test plan: `context/foundation/test-plan.md:50-73,93-99,170-176`
- Grounding: `src/lib/ai/grounding.ts:347-445`, `src/lib/ai/search.ts:37-98`, `src/lib/ai-ask-route.test.ts:32-34`
- Provider failures and UI: `src/lib/ai/gemini.ts:134-200`, `src/lib/ai/groq.ts:45-106`, `src/pages/api/ai/ask.ts:29-137`, `src/pages/api/ai/transcribe.ts:60-157`, `src/components/ai/AskPanel.tsx:376-460,583-682,780-813`
- Logging and PII: `src/lib/observability.ts:23-69,110-155,195-223`, `src/lib/records.ts:362-384`, `src/pages/api/vehicles.ts:60-70`
- CI/build: `vitest.config.ts:11-15`, `package.json:5-62`, `.github/workflows/ci.yml:10-34`, `astro.config.mjs:11-27`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Grounding i granica cytowań — testy integracyjne

#### Automated

- [x] 1.1 Testy harnessu i integracji Ask przechodzą: `npx vitest run src/lib/ai-ask-route.integration.test.ts src/lib/ai/account-data.test.ts` — 7558da0
- [x] 1.2 Istniejące testy grounding/search/ask nie regresują: `npx vitest run src/lib/ai/grounding.test.ts src/lib/ai/search.test.ts src/lib/ai-ask-route.test.ts` — 7558da0
- [x] 1.3 Lint i typecheck przechodzą: `npm run lint && npx astro check` — 7558da0

#### Manual

- [x] 1.4 Przejrzyj scenariusze Phase 1 i potwierdź, że nieznane/niepełne cytowania oraz rekord pominięty przez limit kontekstu dają polski no-match z pustymi źródłami, a ograniczenie narracji jest jawnie udokumentowane. — 7558da0

### Phase 2: Awarie providerów, budżet 28 s i helper retry AskPanel

#### Automated

- [x] 2.1 Integracyjne testy awarii Ask i Transcribe przechodzą: `npx vitest run src/lib/ai-ask-route.integration.test.ts src/lib/ai-transcribe-route.integration.test.ts` — eb636dc
- [x] 2.2 Testy czystego helpera AskPanel i walidacji klienta przechodzą: `npx vitest run src/lib/ai/ask-panel-state.test.ts src/lib/ai/client.test.ts src/lib/ai/validation.test.ts` — eb636dc
- [x] 2.3 Lint i typecheck przechodzą: `npm run lint && npx astro check` — eb636dc

#### Manual

- [x] 2.4 Ręcznie sprawdź w UI, że błąd pytania zachowuje wpisany tekst, pokazuje polski alert i „Spróbuj ponownie”, a ponowienie wysyła to samo pytanie bez automatycznego retry. — eb636dc

### Phase 3: PII, logi i statyczne guardraile źródeł

#### Automated

- [x] 3.1 Testy loggera i tras rekordów przechodzą: `npx vitest run src/lib/observability.test.ts src/lib/record-routes.test.ts src/lib/service-routes.test.ts src/lib/client-search-route.test.ts src/lib/records.test.ts` — 437d19a
- [x] 3.2 Testy logów AI i statycznych guardrailów przechodzą: `npx vitest run src/lib/logging-static.test.ts src/lib/ai/guardrails.test.ts src/lib/ai-ask-route.test.ts src/lib/ai-transcribe-route.test.ts src/lib/ai-ask-route.integration.test.ts` — 437d19a
- [x] 3.3 Lint i typecheck przechodzą: `npm run lint && npx astro check` — 437d19a

#### Manual

- [x] 3.4 Przejrzyj wyniki testów PII i potwierdź, że ograniczenia loggera oraz wyłączenie auth/middleware `serializeError` z zakresu są jawnie opisane. — 437d19a

### Phase 4: Skan bundla klienta, CI i weryfikacja końcowa

#### Automated

- [x] 4.1 Pełny zestaw bramek przechodzi: `npx astro sync && npm run lint && npm test && npx astro check` — c0dc1a1
- [x] 4.2 Build i skan bundla przechodzą: `npm run build && npm run check:bundle` (z niepustymi kluczami AI lub placeholderami) — c0dc1a1
- [x] 4.3 Skrypt bundla jest wpięty w job `ci` po buildzie i nie zmienia skanu tras `.test` w `dist/server`. — c0dc1a1

#### Manual

- [x] 4.4 Uruchom ręczną checklistę AI (co najmniej 3 pytania o zapisane usługi na prawdziwych kluczach) i oceń, czy odpowiedzi nie przedstawiają nieistniejących usług jako faktów; zapisz wynik i ograniczenie narracji. — c0dc1a1
- [x] 4.5 Sprawdź negatywny scenariusz `npm run check:bundle` z tymczasowym znacznikiem w `dist/client`: skrypt kończy się błędem i nie wypisuje wartości sekretu. — c0dc1a1
