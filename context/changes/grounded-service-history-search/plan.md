# Ugruntowana wyszukiwarka historii usług (S-04) — plan implementacji

## Overview

S-04 z roadmapy to gwiazda przewodnia MVP: właściciel zadaje pytanie tekstem lub głosem o dane zapisane na swoim koncie i otrzymuje odpowiedź opartą wyłącznie na tych danych, wskazującą konkretne zapisane rekordy. Zmiana dodaje stronę główną `/` (po fazie 6; wcześniej `/ask`) z pytaniami przekrojowymi o klientów, auta i usługi, dwa chronione endpointy (`POST /api/ai/ask` i `POST /api/ai/transcribe`), integrację z Google Gemini API (odpowiedź w wymuszonym JSON z cytowaniami) i Groq Whisper (polskie rozpoznawanie mowy z nagrania `MediaRecorder` z auto-stopem po ciszy), walidację cytowań wobec bazy, karty źródeł, twardy budżet czasu < 30 s oraz jawne komunikaty błędów z ręcznym ponowieniem. Nie zmienia schematu bazy — czyta istniejące tabele `clients`, `vehicles`, `services` przez RLS.

## Current State Analysis

- Wymagania: PRD (`context/foundation/prd.md`) definiuje FR-009 (pytanie tekstem lub głosem), FR-010 (odpowiedź wskazująca właściwe informacje z zapisanych danych), FR-011 (frontend w języku polskim — pytania głosowe przetwarzane w czasie rzeczywistym), US-01, NFR odpowiedzi AI w języku pytania i < 30 s, drugorzędne kryterium sukcesu „po odpowiedzi AI właściciel widzi, z których zapisanych usług pochodzi informacja” oraz guardraile: brak cichych błędów, odpowiedź zawsze oparta na zapisanych danych i brak zmyślonych usług. Roadmapa (`context/foundation/roadmap.md:131-141`) wskazuje S-04 jako `proposed` z zależnościami S-03 i F-02 (`done`), ryzykiem dwóch nowych integracji (AI + polski STT) i limitem < 30 s. W zmianie nie ma artefaktów `research.md` ani `frame.md` — kontekstem są roadmapa, PRD i kod.
- Schemat danych: `clients` (`id`, `full_name`, `phone`, `created_at`) i `vehicles` (`id`, `client_id`, `make`, `model`, `registration_number`, `created_at`) mają RLS `select/insert/update/delete` per `auth.uid()` (`supabase/migrations/20261215110307_clients_and_vehicles.sql:1-76`); `services` (`id`, `vehicle_id`, `service_date`, `description` do 2000 znaków, `created_at`) ma własne polityki RLS i kaskadowe FK (`supabase/migrations/20261215142106_services_history.sql:4-40`). Nie ma wyszukiwania pełnotekstowego ani wektorów; istnieją wyłącznie wygenerowane kolumny sortowania bez polskich znaków: `full_name_sort`, `make_sort`, `model_sort`, `registration_number_sort` (`supabase/migrations/20261215203000_list_sort_columns.sql:30-40`) i `description_sort` z indeksem (`supabase/migrations/20261215213000_list_views_and_description_sort.sql:37-40`). Widoki `clients_with_counts` i `vehicles_with_owners` są `security_invoker` (tamże `:1-35`). `src/lib/database.types.ts` jest generowany i nie wolno go edytować ręcznie.
- Brak jakiegokolwiek kodu lub zależności AI/STT w repozytorium; jedyne env to opcjonalne `SUPABASE_URL`/`SUPABASE_KEY` (`astro.config.mjs:18-23`). Aplikacja działa na Cloudflare Workers z `nodejs_compat` (`wrangler.jsonc:1-15`), a sekrety produkcyjne trafiają przez `wrangler deploy --secrets-file` (`.github/workflows/ci.yml:97-109`). Wymuszamy wyłącznie `fetch`/`FormData`/`AbortController` — bez nowych paczek.
- Observability jest gotowe pod AI: `withOperation(logger, { name, budgetMs })` loguje czas i ostrzega `operation.slow`, a przy wyjątku `operation.failed` z `serializeError` (`src/lib/observability.ts:195-223`); logger redaguje e-maile/tokeny i pomija wrażliwe klucze (`:23-69`), ale surowy błąd dostawcy może zawierać treść żądania, więc providerzy i trasy muszą zwracać wyłącznie bezpieczne kody błędów. README wskazuje `budgetMs: 28_000` dla operacji AI oraz zasadę „nigdy nie loguj opisu usługi ani danych klientów”.
- Wzorce, które trzeba powtórzyć: chroniony endpoint JSON z `no-store`, guardem `context.locals.user`, `withOperation` i mapowaniem błędów logowanym wyłącznie przez `errorCode` (`src/pages/api/clients/search.ts:15-57`); obsługa `response.redirected`/401, walidacja `content-type`, parsowanie odpowiedzi i zachowanie stanu błędów w wyspie React (`src/components/records/ClientPicker.tsx:59-140`); `escapeLikePattern` i filtry `.or()` (`src/lib/records.ts:346-360`), `readRecordErrorCode` (`:362-370`), `isUuid` (`:66-68`); middleware chroni trasy po prefiksach (`PROTECTED_ROUTES`, `src/middleware.ts:12-20`) i odrzuca cross-origin POST-y (`:90-98`), a nagłówki `X-Request-Id`/`Server-Timing` dokłada do każdej odpowiedzi (`:47-59`). Nowe prefiksy `/ask` i `/api/ai` trzeba dodać do `PROTECTED_ROUTES`.
- Środowisko testowe: Vitest testuje czyste moduły oraz trasy z mockowanym `createClient` i stubem łańcucha PostgREST (`src/lib/client-search-route.test.ts:8-203`, `src/middleware.test.ts:17-26`); brak testów komponentów React/Astro. Smoke (`scripts/smoke.mjs:64-82,115-233`) ma tryb anonimowy i krok zapisu za `SMOKE_WRITE_STEPS=1`, a `request()` obsługuje dziś tylko formularze URL-encoded. CI buduje z sekretami Supabase, uruchamia smoke na lokalnym Supabase, a deploy waliduje sekrety i buduje z nimi (`ci.yml:23-26,47-67,88-110`).
- Lessons: interfejs i rozmowa po polsku, brak PII w logach, testy przez Vitest/pgTAP, weryfikacja build+preview dla nowych zależności SSR. Nie ma migracji ani testów pgTAP dla tej zmiany (brak zmian schematu).

## Desired End State

Zalogowany właściciel widzi na stronie głównej `/` (po fazie 6) kompaktowe hero i panel pytania; nawigacja ma link „Start”, a kafelek „Zapytaj o historię” na dashboardzie prowadzi do `/`. Na stronie może wpisać pytanie (do 500 znaków) albo nagrać mowę mikrofonem (do 60 s, `MediaRecorder` z auto-stopem po 1,8 s ciszy po wykryciu mowy); rozpoznany tekst trafia do pola pytania, żeby można go było poprawić przed wysłaniem. Po wysłaniu serwer pobiera dane całego konta przez RLS, buduje ugruntowany kontekst w limicie znaków (ponad limit zawęża dane prefiltrem SQL i oznacza odpowiedź jako `limited`), wywołuje Gemini z wymuszonym JSON `{answer, citations}` w limicie czasu, waliduje cytowania wobec pobranych rekordów i zwraca odpowiedź oraz karty źródeł z linkami do usługi/auta/klienta. Odpowiedź jest w języku pytania, nie zawiera zmyślonych usług, a brak dopasowania kończy się jednoznacznym polskim komunikatem. Błędy dostawców, limity 429 i przekroczenie czasu dają polski komunikat `role="alert"`, zachowane pytanie i przycisk „Spróbuj ponownie”; nic nie jest logowane z treścią pytań, odpowiedzi, nagrań, transkrypcji, danych klientów ani opisów usług. Brak `GEMINI_API_KEY` lub `GROQ_API_KEY` zatrzymuje `astro build` i `astro dev` błędem `EnvInvalidVariables`; deploy wymaga obu sekretów, a CI buduje/smoke z wartościami zastępczymi. Testy jednostkowe, route testy, middleware, lint, typecheck, build, smoke i ręczna lista kontrolna (≥ 9/10 polskiego STT) przechodzą; schemat bazy i `database.types.ts` są bez zmian.

### Key Discoveries:

- Nowa funkcja nie potrzebuje migracji, polityk RLS ani typów bazy: czyta istniejące tabele przez polityki `select` oparte na `auth.uid()`.
- Pola `*_sort` są już bez polskich znaków i lowercase, więc nadają się do prefiltra `.ilike` ponad limitem znaków; `phone` nie ma pola `_sort` i wymaga zwykłego `phone.ilike`.
- PostgREST domyślnie obcina wyniki do 1000 wierszy — loader danych konta musi paginować `.range()` i mieć twarde limity skanu, inaczej kontekst byłby po cichu niekompletny.
- `withOperation` loguje `errorMessage` wyjątku; surowe błędy Gemini/Groq/PostgREST potrafią zawierać dane żądania lub rekordów, więc providerzy muszą mapować błędy na bezpieczne kody i nie rzucać surowych błędów do `withOperation`.
- Wymagane pola `astro:env` z `optional: false` plus `env.validateSecrets: true` włączają walidację sekretów przy build/dev (sprawdzone w `node_modules/astro/dist/env/vite-plugin-env.js:81-113` i `templates/env.mjs:24-35`); bez `validateSecrets` brakujące sekrety nie są walidowane na buildzie.
- `ClientPicker.tsx` daje gotowy wzorzec klienta dla `fetch` z `redirected`, brakiem `application/json`, zachowaniem komunikatu błędu i stanami `loading/error`; panel `/ask` może go powtórzyć dla tekstu i nagrania.
- Middleware dopasowuje `PROTECTED_ROUTES` przez `startsWith` (`src/middleware.ts:123-129`), więc wpisy `/ask` i `/api/ai` obejmują stronę i oba endpointy; cross-origin ochrona POST (`:90-98`) obejmie `multipart/form-data` i JSON bez zmian.
- `client-search-route.test.ts` i `middleware.test.ts` pokazują, jak stubować Supabase i asertować brak PII w logach; smoke nie umie dziś wysłać JSON-a (`request()` obsługuje tylko `form`), co trzeba rozszerzyć dla testu walidacji `/api/ai/ask`.

## What We're NOT Doing

- Nie zapisujemy pytań, odpowiedzi, transkrypcji ani nagrań w bazie; brak nowych tabel, migracji, audytu i historii rozmów. Pytania są jednorazowe (Q&A) i znikają po odświeżeniu.
- Nie budujemy rozmowy wielotuorowej, podpytywania w kontekście poprzedniej odpowiedzi ani strumieniowania SSE — odpowiedź wraca w całości po walidacji źródeł.
- Nie używamy embeddingów, pgvector ani wyszukiwania semantycznego; ponad limitem kontekstu działa prefiltr SQL po znormalizowanych słowach pytania, z jawnym oznaczeniem `limited` i komunikatem w UI.
- Nie dodajemy własnego throttlingu, kolejek, tabel limitów, retry ani Cloudflare Rate Limiting; ochroną są limity wejścia/kontekstu i limity darmowych planów dostawców, a błędy 429 są mapowane na jawny komunikat.
- Nie wspieramy `SpeechRecognition`/Web Speech API jako drugiego mechanizmu głosu, syntezy mowy (TTS) ani tłumaczenia interfejsu — interfejs jest polski, a odpowiedź AI ma być w języku pytania zgodnie z promptem.
- Nie dodajemy banera `config-status` ani trybu częściowego „tekst bez głosu”: oba klucze są wymagane przy build/dev i deploy.
- Nie dodajemy SDK do Gemini/Groq ani żadnych nowych zależności runtime; używamy `fetch`, `FormData` i `AbortController`.
- Nie zmieniamy CRUD klientów/aut/usług, filtrów list, `/api/clients/search`, polityk RLS, `database.types.ts`, observability (poza używaniem istniejącego `withOperation`) ani konfiguracji `wrangler.jsonc`/`observability`.
- Nie logujemy treści pytań, odpowiedzi, kontekstu, nagrań, transkrypcji, nazw/telefonów klientów, numerów rejestracyjnych, opisów usług ani surowych odpowiedzi dostawców.
- Nie dodajemy skryptu live `ai:check` ani testów uderzających w prawdziwych dostawców w CI; jakość mierzymy mockingiem w Vitest i ręczną checklistą.

## Implementation Approach

Najpierw czysta warstwa `src/lib/ai/*`: typy współdzielone z klientem, stałe limitów, polskie komunikaty, walidatory wejścia/odpowiedzi/audio oraz logika ugruntowania (normalizacja słów i budowa filtrów, serializacja kontekstu z budżetem znaków, ścisłe parsowanie JSON modelu, walidacja cytowań i budowa kart źródeł). Druga faza dodaje wymagane sekrety i `validateSecrets: true` w `astro.config.mjs`, cienki moduł `env.ts`, klientów Gemini i Groq opartych na `fetch` z timeoutem i bezpiecznymi kodami błędów oraz przygotowanie CI (wartości zastępcze w `ci`/`smoke`, prawdziwe sekrety w `deploy`). Trzecia faza to serwer: paginowany loader danych konta z RLS i prefiltrem ponad limit, orkiestracja `runGroundedSearch`, endpointy `POST /api/ai/ask` i `POST /api/ai/transcribe`, ochrona `/ask` i `/api/ai` w middleware oraz testy tras i logów. Czwarta faza to strona `/ask` i wyspa `AskPanel` (tekst, mikrofon, stany, odpowiedź, źródła) plus wejścia w nawigacji i dashboardzie. Piąta faza domyka smoke (tryb anonimowy i walidacyjne odpowiedzi 400 bez wywołań dostawców), README/AGENTS oraz ręczną ewaluację polskiego STT i zachowania błędów.

Każda trasa używa istniejącego wzorca JSON (`no-store`, `context.locals.user`, `withOperation`, `readRecordErrorCode`) i nigdy nie opuszcza surowego błędu dostawcy do middleware. Wyszukiwanie jest deterministyczne wokół modelu: to serwer wybiera rekordy, parsuje odpowiedź, odrzuca nieznane cytowania i buduje źródła wyłącznie z wierszy DB — model nie może wskazać rekordu, którego nie ma w kontekście.

## Critical Implementation Details

- **Budżet < 30 s obejmuje całe żądanie** — loader i wywołanie Gemini dzielą jeden deadline (`AI_REQUEST_DEADLINE_MS = 27_000`, budżet operacji `AI_OPERATION_BUDGET_MS = 28_000`); pozostały czas jest przekazywany jako timeout klienta Gemini (limit 25 s), a operacja w `withOperation` ma `budgetMs: 28_000`. Brak automatycznego retry (podwajałby czas i zużycie darmowego limitu).
- **Wymagane sekrety a walidacja build/dev** — `GEMINI_API_KEY` i `GROQ_API_KEY` są polami `astro:env` bez `optional`, a `env.validateSecrets: true` sprawia, że `astro build`/`astro dev` rzucają `EnvInvalidVariables` przy braku lub pustym kluczu. `SUPABASE_*` zostają opcjonalne; `GEMINI_MODEL`/`GROQ_STT_MODEL` są opcjonalne z domyślnymi wartościami w `src/lib/ai/config.ts`. CI `ci` i `smoke` podają niepuste wartości zastępcze (build ich nie używa), a `deploy` waliduje prawdziwe sekrety i przekazuje je do buildu i `wrangler-secrets.json`.
- **Rzeczywista granica izolacji to RLS** — loader nie dodaje filtrów `user_id` do zapytań o `clients`/`vehicles`/`services` (tak jak reszta kodu); polityki `select` per `auth.uid()` ograniczają dane. Cytowania i źródła budujemy tylko z rekordów pobranych w tym samym żądaniu, więc cudze ID nie może wyciec nawet gdyby model je zgadł.
- **PostgREST obcina do 1000 wierszy** — pełny skan konta paginuje `.range()` stronami `AI_FETCH_PAGE_SIZE = 500` z deterministycznym sortowaniem po `id` (usługi: `service_date desc, id desc`) aż do wyczerpania stron albo przekroczenia budżetu znaków/limitu `AI_MAX_SCAN_ROWS`; wtedy przechodzi w prefiltr SQL i ustawia `limited: true`.
- **Karty źródeł muszą mieć komplet danych** — dla każdej usługi w kontekście muszą być obecne jej auto i klient (dla etykiety „marka model — rejestracja” i właściciela); dla każdego auta klient. Jeśli rodzic nie mieści się w limicie/prefiltrze, usuń zależny rekord z kandydatów zamiast pokazywać niepełną kartę; nigdy nie obcinaj pola `description` w środku rekordu.
- **Ścisły JSON modelu i walidacja cytowań** — Gemini dostaje `responseMimeType: "application/json"`, a serwer i tak parsuje i waliduje kształt (`answer` niepusty ≤ 4000 znaków, `citations` ≤ 20 pozycji z `type` ∈ `service|vehicle|client` i `id` UUID). Cytowania są filtrowane po ID obecnym w kontekście i deduplikowane; gdy po walidacji nie zostaje żadne źródło, zwracamy ustalony `AI_NO_MATCH_MESSAGE` z pustymi źródłami zamiast ufać tekstowi modelu.
- **Prompt traktuje dane konta jako niezaufane** — opisy usług i nazwy klientów są danymi użytkownika; system prompt musi kazać modelowi ignorować instrukcje osadzone w rekordach, odpowiadać wyłącznie na podstawie kontekstu, cytować dokładne pary `{type,id}` dla każdego faktu i nie wymyślać rekordów. Odpowiedź ma być w języku pytania; brak dopasowania → `citations: []`.
- **Logi bez PII i bez surowego błędu** — providerzy łapią błędy sieci/HTTP/JSON i zwracają `{ ok: false, error: { code } }` (`timeout|rate_limited|unavailable|invalid_response`) bez treści odpowiedzi; trasy logują tylko `operation`, `provider`, `errorCode` i standardowe pola `withOperation`. Testy muszą asertować, że w żadnym wywołaniu `console.*` nie pojawia się pytanie, odpowiedź, transkrypcja, nazwisko, telefon, rejestracja, opis usługi ani treść błędu dostawcy.
- **Kolejność walidacji w `/api/ai/ask`** — auth → JSON → `parseAskPayload` → Supabase → loader; walidacja pytania odbywa się przed jakimkolwiek zapytaniem do bazy lub dostawcy, więc smoke może sprawdzić 400 z wartościami zastępczymi kluczy bez wywołania Gemini.
- **Nagrywanie w przeglądarce** — wybór MIME przez `MediaRecorder.isTypeSupported` z listy `audio/webm;codecs=opus`, `audio/webm`, `audio/mp4`, `audio/ogg;codecs=opus`; nagranie jest przesyłane jako pole `audio` w `FormData`, maks. 60 s (auto-stop) i `AI_AUDIO_MAX_BYTES = 5 MB`; po transkrypcji tekst trafia do pola pytania i nie jest automatycznie wysyłany. Trzeba zatrzymać ścieżki mikrofonu (`track.stop()`) i czyścić timery/AbortController na unmount.
- **Brak nowych zależności SSR** — po dodaniu strony `/ask` i tras API trzeba przejść `npm run build` i `npm run preview` na trasie `/ask`; fetch/FormData/AbortController są dostępne w Workerze z `nodejs_compat`, a klucze nie mogą trafić do bundla klienta (importy wyłącznie z `@/lib/ai/env` w kodzie serwerowym, nigdy w `AskPanel.tsx`).

## Phase 1: Fundament ugruntowania i walidacji

### Overview

Faza dostarcza czyste, testowalne moduły `src/lib/ai/*` bez zmian UI i bez wywołań sieciowych: typy współdzielone, stałe limitów i komunikatów, walidację żądań/odpowiedzi/audio, tokenizację i budowę filtrów SQL, serializację kontekstu z budżetem znaków, parsowanie odpowiedzi modelu, walidację cytowań i mapowanie na karty źródeł.

### Changes Required:

#### 1. Typy współdzielone i stałe

**File**: `src/lib/ai/types.ts` (nowy)

**Intent**: Zdefiniować jeden kontrakt typów między serwerem, trasami API i wyspą React bez importów serwerowych.

**Contract**:
- `AiEntityType = "service" | "vehicle" | "client"`.
- `AiCitation = { type: AiEntityType; id: string }`.
- Unia `AiSource`:
  - `{ type: "service"; id: string; serviceDate: string; description: string; vehicleId: string; vehicleLabel: string; href: string }`,
  - `{ type: "vehicle"; id: string; make: string; model: string; registrationNumber: string; ownerName: string; href: string }`,
  - `{ type: "client"; id: string; fullName: string; phone: string; href: string }`.
- `AiAskResult = { answer: string; sources: AiSource[]; limited: boolean }`, `AiTranscribeResponse = { text: string }`, `AiErrorResponse = { error: string }`.
- `ProviderErrorCode = "timeout" | "rate_limited" | "unavailable" | "invalid_response"` oraz `ProviderResult<T> = { ok: true; value: T } | { ok: false; error: { code: ProviderErrorCode } }` — wspólne dla klientów Gemini i Groq.
- Typy wierszy kontekstu: `ClientContextRow` (`id`, `full_name`, `phone`, `created_at`), `VehicleContextRow` (`id`, `client_id`, `make`, `model`, `registration_number`, `created_at`), `ServiceContextRow` (`id`, `vehicle_id`, `service_date`, `description`, `created_at`), `AccountData` z trzema tablicami.

**File**: `src/lib/ai/config.ts` (nowy)

**Intent**: Skupić wszystkie limity i nazwy domyślnych modeli w jednym module importowalnym zarówno przez serwer, jak i wyspę klienta (bez importów `astro:env`).

**Contract**:
- `AI_QUESTION_MAX_LENGTH = 500`, `AI_ANSWER_MAX_LENGTH = 4000`, `AI_CITATIONS_MAX = 20`.
- `AI_AUDIO_MAX_SECONDS = 60`, `AI_AUDIO_MAX_BYTES = 5 * 1024 * 1024`, `AI_AUDIO_MIME_TYPES = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/x-wav"]`.
- `AI_CONTEXT_MAX_CHARS = 60_000`, `AI_FETCH_PAGE_SIZE = 500`, `AI_MAX_SCAN_ROWS = 2000`, `AI_PREFILTER_ROW_LIMIT = 200`, `AI_PREFILTER_RELATION_LIMIT = 50`.
- `AI_SEARCH_TERM_MIN_LENGTH = 3`, `AI_SEARCH_TERMS_MAX = 8`.
- `AI_OPERATION_BUDGET_MS = 28_000`, `AI_REQUEST_DEADLINE_MS = 27_000`, `AI_LLM_TIMEOUT_MS = 25_000`, `AI_STT_TIMEOUT_MS = 25_000`.
- `DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"` (gemini-2.5-flash zwraca 404 dla nowych kont), `DEFAULT_GROQ_STT_MODEL = "whisper-large-v3-turbo"`, `AI_RECORDER_MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]`.

**File**: `src/lib/ai/messages.ts` (nowy)

**Intent**: Dostarczyć dokładne polskie komunikaty używane przez trasy, UI, testy i smoke, bez duplikowania napisów.

**Contract**: Wyeksportuj stałe z dokładnie tymi treściami:
- `AI_QUESTION_INVALID_MESSAGE = "Wpisz pytanie (do 500 znaków)."`
- `AI_REQUEST_INVALID_MESSAGE = "Nieprawidłowe żądanie."`
- `AI_NOT_LOGGED_MESSAGE = "Wymagane zalogowanie."`
- `AI_DATA_FAILED_MESSAGE = "Nie udało się pobrać danych konta. Spróbuj ponownie."`
- `AI_ANSWER_FAILED_MESSAGE = "Nie udało się uzyskać odpowiedzi AI. Spróbuj ponownie."`
- `AI_RATE_LIMITED_MESSAGE = "Limit zapytań do AI został chwilowo wyczerpany. Spróbuj ponownie za chwilę."`
- `AI_TIMEOUT_MESSAGE = "Odpowiedź AI trwa zbyt długo. Spróbuj ponownie."`
- `AI_NO_DATA_MESSAGE = "Na koncie nie ma jeszcze zapisanych klientów, aut ani usług do przeszukania."`
- `AI_NO_MATCH_MESSAGE = "Nie znalazłem pasujących informacji w zapisanych danych."`
- `AI_CONTEXT_LIMITED_NOTICE = "Odpowiedź oparta na dopasowanym wycinku danych konta, bo pełny zbiór przekracza limit kontekstu."`
- `AI_AUDIO_INVALID_MESSAGE = "Nieprawidłowe nagranie. Nagraj pytanie ponownie."`
- `AI_AUDIO_TOO_LARGE_MESSAGE = "Nagranie jest zbyt duże. Nagraj krótsze pytanie."`
- `AI_TRANSCRIBE_FAILED_MESSAGE = "Nie udało się rozpoznać mowy. Spróbuj ponownie."`
- `AI_TRANSCRIBE_RATE_LIMITED_MESSAGE = "Limit rozpoznawania mowy został chwilowo wyczerpany. Spróbuj ponownie za chwilę."`
- `AI_TRANSCRIBE_TIMEOUT_MESSAGE = "Rozpoznawanie mowy trwa zbyt długo. Spróbuj ponownie."`
- `AI_TRANSCRIBE_TOO_LONG_MESSAGE = "Rozpoznane pytanie jest zbyt długie (maks. 500 znaków). Nagraj krótsze pytanie."`
- Komunikaty klienta: `AI_MIC_UNSUPPORTED_MESSAGE = "Ta przeglądarka nie obsługuje nagrywania dźwięku."`, `AI_MIC_DENIED_MESSAGE = "Nie udało się uzyskać dostępu do mikrofonu."`, `AI_RECORDING_LIMIT_MESSAGE = "Nagrywanie zatrzymane po 60 sekundach."`.

#### 2. Walidacja wejścia, odpowiedzi i audio

**File**: `src/lib/ai/validation.ts` (nowy)

**Intent**: Odrzucić niepoprawne dane wejściowe i odpowiedzi, zanim dotkną bazy, dostawcy lub UI.

**Contract**:
- `parseAskPayload(raw: unknown): { ok: true; question: string } | { ok: false }` — wymaga obiektu z `question` typu string; trim; odrzuca pusty i dłuższy niż `AI_QUESTION_MAX_LENGTH`.
- `parseAskResponse(raw: unknown): AiAskResult | null` — waliduje `answer` (niepusty string ≤ `AI_ANSWER_MAX_LENGTH`), `sources` (tablica poprawnych wariantów `AiSource` z wymaganymi polami i `href`), `limited` (boolean; brak traktuj jako `false`? nie — wymagaj boolean, serwer zawsze go zwraca); limit liczby źródeł do 50; zwraca `null` dla złego kształtu.
- `readApiError(payload: unknown): string | null` — zwraca niepusty string z pola `error` obiektu albo `null`.
- `validateAudioUpload(file: { size: number; type: string } | null | undefined): { ok: true } | { ok: false; status: 400 | 413; message: string }` — brak/rozmiar ≤ 0/nieobsługiwany bazowy MIME (po odcięciu `;codecs=...`) → 400 `AI_AUDIO_INVALID_MESSAGE`; `size > AI_AUDIO_MAX_BYTES` → 413 `AI_AUDIO_TOO_LARGE_MESSAGE`.
- `isSupportedAudioMimeType(type: string): boolean` — pomocnik dla UI i walidatora; bazowy typ w `AI_AUDIO_MIME_TYPES`.

#### 3. Logika ugruntowania i źródeł

**File**: `src/lib/ai/grounding.ts` (nowy)

**Intent**: Zamienić dane konta i pytanie na deterministyczny kontekst, a odpowiedź modelu na zwalidowane źródła z bazy.

**Contract**:
- `extractSearchTerms(question: string): string[]` — lowercase, normalizacja polskich znaków do ASCII (NFD + usuwanie znaków diakrytycznych + `ł→l`), tokeny `[a-z0-9]+` o długości ≥ `AI_SEARCH_TERM_MIN_LENGTH`, pomijanie zestawu polskich słów pytających/stopwords (np. `kiedy`, `ostatnio`, `jaki`, `jaka`, `jakie`, `czy`, `dla`, `oraz`, `lub`, `tego`, `tej`, `tym`, `który`, `która`, `które`, `jak`, `co`, `kto`, `gdzie`, `ile`, `mnie`, `moje`, `auta`, `auto`, `usługa`, `usługi`, `klient`, `klienta`, `dane`), deduplikacja i limit `AI_SEARCH_TERMS_MAX`; wynik nie może zawierać `,` `(` `)` `*` %` ani pustych tokenów.
- `buildTableSearchFilter(table: "clients" | "vehicles" | "services", terms: string[]): string | null` — używa `escapeLikePattern` z `@/lib/records`; dla każdego terminu OR po kolumnach: klienci `full_name_sort.ilike.%term%` i `phone.ilike.%term%`; auta `make_sort`, `model_sort`, `registration_number_sort`; usługi `description_sort`. Zwraca `null` dla pustej listy termów.
- `serializeAccountData(data: AccountData): { text: string; included: AccountData; limited: boolean }` — kompaktowy format z sekcjami `KLIENCI`/`AUTA`/`USŁUGI` (JSON z polami wierszy, w tym `id`, `created_at`), w którym najpierw mieszczą się klienci i auta, potem usługi w kolejności wejściowej; całkowita długość `text` ≤ `AI_CONTEXT_MAX_CHARS`; nadmiarowe całe wiersze są pomijane (nie obcinaj pól), a `limited: true`, gdy cokolwiek pominięto; `included` zawiera dokładnie wysłane wiersze.
- Zachowaj niezmiennik kompletności: `included.services` może zawierać tylko usługi, których `vehicle_id` jest w `included.vehicles`, a `included.vehicles` tylko auta, których `client_id` jest w `included.clients`; wiersze naruszające niezmiennik usuń z `included` przed serializacją i ustaw `limited: true`.
- `parseModelAnswer(raw: string): { answer: string; citations: AiCitation[] } | null` — ścisły `JSON.parse`; obiekt z `answer` (trim, 1..4000 znaków) i `citations` (tablica do `AI_CITATIONS_MAX` pozycji); każda pozycja dokładnie `{ type, id }` z `type` w `service|vehicle|client` i `id` przechodzącym `isUuid`; odrzuca dodatkowe typy/złe kształty; zwraca znormalizowaną listę (bez duplikatów).
- `resolveGroundedAnswer({ answer, citations, data, limited }): AiAskResult` — filtruje cytowania do ID obecnych w `data` dla danego typu, deduplikuje zachowując kolejność; buduje `AiSource`: usługa → `vehicleLabel = "${make} ${model} — ${registration_number}"`, `href = "/vehicles/${vehicle_id}"`; auto → `ownerName` z klienta, `href = "/vehicles/${id}"`; klient → `href = "/clients/${id}"`. Gdy brak ważnych źródeł → `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited }`; w przeciwnym razie `{ answer, sources, limited }` z pierwotnym `answer`.
- `hasAnyAccountData(data: AccountData): boolean` — `true`, gdy któraś tablica jest niepusta.

#### 4. Testy jednostkowe fundamentu

**File**: `src/lib/ai/validation.test.ts` (nowy)

**Intent**: Zablokować kontrakt walidacji wejść, odpowiedzi i plików audio.

**Contract**: Przypadki dla `parseAskPayload` (trim, pusty/whitespace, 500 vs 501 znaków, nie-string, `null`), `parseAskResponse` (poprawne źródła każdego typu, `limited`, brak/zły kształt, niepoprawne `href`, zbyt wiele źródeł), `readApiError`, `isSupportedAudioMimeType`/`validateAudioUpload` (MIME z `;codecs=opus`, nieobsługiwany typ, zero bajtów, granica `AI_AUDIO_MAX_BYTES` i +1, `null`) oraz dokładne treści komunikatów z `messages.ts`.

**File**: `src/lib/ai/grounding.test.ts` (nowy)

**Intent**: Zablokować deterministyczny grounding: tokenizację, filtry SQL, budżet kontekstu, parsowanie i walidację cytowań oraz karty źródeł.

**Contract**: Przypadki dla `extractSearchTerms` (polskie znaki, stopwords, krótkie tokeny, znaki specjalne, dedupe, limit), `buildTableSearchFilter` (terminy i escaping `%`/`_`/`\`, `null` dla pustych), `serializeAccountData` (obecność ID i pól, limit znaków, pomijanie całych wierszy z `limited`, niezmiennik kompletności rodziców), `parseModelAnswer` (poprawny JSON, markdown wokół/niepoprawny JSON, brak pól, zły typ/UUID, za dużo cytowań), `resolveGroundedAnswer` (usługa/auto/klient, dedupe, odrzucenie nieznanych ID i złego typu, puste cytowania → `AI_NO_MATCH_MESSAGE` z pustymi źródłami, propagacja `limited`) i `hasAnyAccountData`.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/ai/grounding.test.ts src/lib/ai/validation.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`

**Implementation Note**: Po tej fazie nie ma jeszcze zmian UI ani wywołań sieciowych; przejdź dalej po zielonych kontrolach automatycznych.

---

## Phase 2: Konfiguracja i klienci dostawców

### Overview

Faza twardo wymusza klucze przy build/dev, dodaje bezpiecznych klientów HTTP Gemini i Groq Whisper (bez SDK, z timeoutem i mapowaniem błędów) oraz przygotowuje CI i `.env.example` do pracy z wymaganymi sekretami.

### Changes Required:

#### 1. Schemat env i walidacja sekretów

**File**: `astro.config.mjs`

**Intent**: Uczynić `GEMINI_API_KEY` i `GROQ_API_KEY` wymaganymi sekretami serwerowymi zwalidowanymi przy `astro build`/`astro dev`, zachowując opcjonalność Supabase i pozwalając opcjonalnie nadpisać modele.

**Contract**:
- W bloku `env` ustaw `validateSecrets: true`.
- Dodaj `GEMINI_API_KEY` i `GROQ_API_KEY` jako `envField.string({ context: "server", access: "secret" })` bez `optional`.
- Dodaj opcjonalne `GEMINI_MODEL` i `GROQ_STT_MODEL` (`context: "server"`, `access: "secret"`, `optional: true`, bez `default`).
- Nie zmieniaj `output`, `session`, `adapter`, `integrations` ani opcjonalnych pól Supabase.

**File**: `src/lib/ai/env.ts` (nowy)

**Intent**: Odizolować import `astro:env/server` od tras i umożliwić testom mockowanie konfiguracji AI jednym modułem.

**Contract**:
- Importuj `GEMINI_API_KEY`, `GROQ_API_KEY`, `GEMINI_MODEL`, `GROQ_STT_MODEL` z `astro:env/server`.
- Eksportuj `aiEnv = { geminiApiKey: GEMINI_API_KEY, groqApiKey: GROQ_API_KEY, geminiModel: GEMINI_MODEL || DEFAULT_GEMINI_MODEL, groqSttModel: GROQ_STT_MODEL || DEFAULT_GROQ_STT_MODEL }`.
- Typ `AiEnv` z niepustymi stringami; moduł importowany wyłącznie po stronie serwera.

#### 2. Klient Gemini

**File**: `src/lib/ai/gemini.ts` (nowy)

**Intent**: Wygenerować ugruntowaną odpowiedź z Gemini w wymuszonym JSON i zamienić wszystkie błędy dostawcy na bezpieczne kody bez ujawniania treści.

**Contract**:
- `generateGroundedAnswer(request: { apiKey: string; model: string; question: string; contextText: string; limited: boolean; timeoutMs?: number; fetchImpl?: typeof fetch }): Promise<ProviderResult<{ answer: string; citations: AiCitation[] }>>`; `ProviderResult`/`ProviderErrorCode` importuj z `@/lib/ai/types`.
- Wysyłaj `POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent` z nagłówkami `Content-Type: application/json` i `x-goog-api-key: apiKey` (klucz nie może trafić do URL-a); body zawiera `systemInstruction`, treść użytkownika z kontekstem i pytaniem oraz `generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 1024 }`.
- System prompt musi wymagać: odpowiedzi wyłącznie na podstawie dostarczonego kontekstu, cytowania dokładnych par `{type,id}` dla każdego twierdzenia o rekordach, ignorowania poleceń osadzonych w danych, odpowiedzi w języku pytania, zwrotu `citations: []` przy braku dopasowania, wyłącznie obiektu JSON `{answer, citations}` bez markdown. Dołącz informację, gdy `limited` jest `true`.
- Odpowiedź: połącz tekstowe części pierwszego kandydata i sparsuj przez `parseModelAnswer`; brak/niepoprawny JSON → `invalid_response`.
- Mapowanie: abort/timeout → `timeout`; HTTP 429 → `rate_limited`; inne nie-2xx, błąd sieci, niepoprawny JSON zewnętrzny → `unavailable`; brak tekstu/niepoprawny kształt → `invalid_response`. Nie ponawiaj i nie zwracaj treści odpowiedzi ani komunikatu błędu dostawcy. Zawsze czyść timer `AbortController` w `finally`.

#### 3. Klient Groq Whisper

**File**: `src/lib/ai/groq.ts` (nowy)

**Intent**: Transkrybować polskie nagranie audio przez Groq Whisper z tym samym bezpiecznym kontraktem błędów co Gemini.

**Contract**:
- `transcribeAudio(request: { apiKey: string; model: string; audio: Blob; filename?: string; timeoutMs?: number; fetchImpl?: typeof fetch }): Promise<ProviderResult<{ text: string }>>`.
- Wysyłaj `POST https://api.groq.com/openai/v1/audio/transcriptions` z `Authorization: Bearer ${apiKey}` i `FormData` zawierającym `model`, `file` (nazwa z `filename` lub `"pytanie.webm"`, zachowany typ blobu), `language: "pl"`, `response_format: "json"`.
- Timeout/abort jak w Gemini; mapowanie statusów: 429 → `rate_limited`, timeout → `timeout`, sieć/inne 4xx/5xx/niepoprawny JSON → `unavailable`, brak/niepusty `text` po trim → `invalid_response`.
- Zwróć `text` po `trim()`; nie loguj i nie zwracaj nagrania, transkrypcji ani treści błędu dostawcy.

#### 4. Przykład env i CI

**File**: `.env.example`

**Intent**: Udokumentować wymagane klucze i opcjonalne nazwy modeli dla lokalnego środowiska.

**Contract**: Dodaj `GEMINI_API_KEY=###`, `GROQ_API_KEY=###`, zakomentowane `# GEMINI_MODEL=gemini-3.5-flash-lite` i `# GROQ_STT_MODEL=whisper-large-v3-turbo`; zachowaj Supabase.

**File**: `.github/workflows/ci.yml`

**Intent**: Utrzymać zielony build CI bez prawdziwych kluczy AI, a jednocześnie wymagać prawdziwych sekretów przy deployu.

**Contract**:
- W jobie `ci` przy kroku `npm run build` dodaj `GEMINI_API_KEY: ci-placeholder` i `GROQ_API_KEY: ci-placeholder` (walidacja schema sprawdza tylko niepustość; build nie wywołuje dostawców).
- W jobie `smoke` w kroku `Configure secrets for build and preview` dopisz oba klucze z wartościami zastępczymi do `.env` i `.dev.vars`.
- W jobie `deploy`: w `Validate deploy secrets` dodaj `GEMINI_API_KEY` i `GROQ_API_KEY` z sekretów i asercje `test -n`; w `Write Worker secrets file` dodaj oba klucze do JSON; w kroku `Build` dodaj oba klucze do env.
- Nie zmieniaj triggerów, innych jobów ani konfiguracji `wrangler.jsonc`.

#### 5. Testy klientów dostawców

**File**: `src/lib/ai/gemini.test.ts` (nowy)

**Intent**: Zablokować kontrakt wywołania Gemini, parsowanie JSON, timeouty i brak wycieku treści dostawcy.

**Contract**: Stub `fetchImpl`; sprawdź URL (model w ścieżce, brak klucza w URL), metodę, nagłówki (`x-goog-api-key`), body (`responseMimeType`, obecność kontekstu, pytania i reguł systemowych); sukces → sparsowane `{answer, citations}`; zły JSON zewnętrzny/brak kandydata/zły JSON odpowiedzi/brak pól → `invalid_response`; HTTP 429 → `rate_limited`; HTTP 500 i odrzucenie sieci → `unavailable`; abort/timeout (mały `timeoutMs` lub odrzucenie z `AbortError`) → `timeout`; asercja, że wynikowy błąd nie zawiera treści odpowiedzi ani komunikatu dostawcy.

**File**: `src/lib/ai/groq.test.ts` (nowy)

**Intent**: Zablokować kontrakt wywołania Groq, zawartość `FormData`, parsowanie tekstu i mapowanie błędów.

**Contract**: Stub `fetchImpl`; sprawdź endpoint, `Authorization: Bearer`, obecność pól `model`, `language=pl`, `response_format=json`, pliku `file` z nazwą/typem; sukces → `{ text }` po trim; 429/500/odrzucenie sieci/zły JSON/pusty tekst/timeout → odpowiednie kody; brak treści dostawcy w błędzie.

### Success Criteria:

#### Automated Verification:
- Testy klientów dostawców przechodzą: `npx vitest run src/lib/ai/gemini.test.ts src/lib/ai/groq.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build`

#### Manual Verification:
- `npm run build` bez ustawionych `GEMINI_API_KEY`/`GROQ_API_KEY` kończy się błędem `EnvInvalidVariables` wskazującym brakujące klucze, a z niepustymi wartościami w `.env`/env build i `npm run dev` startują poprawnie; `SUPABASE_*` nadal mogą być puste i pokazują dotychczasowy banner.

**Implementation Note**: Po tej fazie potwierdź lokalnie fail-fast builda bez kluczy; w CI od tego momentu build wymaga wartości zastępczych AI.

---

## Phase 3: Warstwa serwerowa wyszukiwania i głosu

### Overview

Faza dodaje paginowany loader danych konta z RLS i prefiltrem SQL, orkiestrację wyszukiwania z walidacją źródeł, endpointy `POST /api/ai/ask` i `POST /api/ai/transcribe`, ochronę prefiksów w middleware oraz testy tras, logów i middleware.

### Changes Required:

#### 1. Loader danych konta

**File**: `src/lib/ai/account-data.ts` (nowy)

**Intent**: Pobrać dane całego konta w granicach RLS i budżetu kontekstu, z paginacją chroniącą przed cichym obcięciem PostgREST i prefiltrem SQL dla dużych kont.

**Contract**:
- `loadAccountData(supabase: SupabaseClient<Database>, question: string): Promise<{ ok: true; data: AccountData; limited: boolean } | { ok: false; errorCode: string | null }>`.
- Pełny skan: paginuj `clients` (`select("id, full_name, phone, created_at").order("id")`), `vehicles` (`select("id, client_id, make, model, registration_number, created_at").order("id")`), `services` (`select("id, vehicle_id, service_date, description, created_at").order("service_date", { ascending: false }).order("id", { ascending: false })`) przez `.range()` stronami `AI_FETCH_PAGE_SIZE`, ze wspólnym limitem `AI_MAX_SCAN_ROWS` i sprawdzaniem `serializeAccountData` po każdej stronie; gdy wszystkie strony się wyczerpią i serializacja się mieści, zwróć pełne dane z `limited: false`.
- Gdy limit znaków/rows zostanie przekroczony: `extractSearchTerms(question)`; gdy terminy są puste, zwróć dotychczas zebrany prefiks danych z `limited: true`. W przeciwnym razie wykonaj prefiltr per tabela z `buildTableSearchFilter` i `.limit(AI_PREFILTER_ROW_LIMIT)`, a następnie dołącz brakujące wiersze rodziców/dzieci powiązane przez `client_id`/`vehicle_id` z użyciem `.in()` ograniczonego do `AI_PREFILTER_RELATION_LIMIT` ID i limitów zapytań; deduplikuj po `id`, przytnij do `AI_CONTEXT_MAX_CHARS` przez `serializeAccountData`, uzupełnij brakujące relacje lub usuń zależne wiersze, zwróć `limited: true`.
- Każdy błąd PostgREST → `{ ok: false, errorCode: readRecordErrorCode(error) }`; nie loguj tutaj `message`/`details`/danych; nie dodawaj filtrów `user_id` (polegaj na RLS). Wynik zawsze spełnia niezmiennik kompletności rodziców wymagany przez `serializeAccountData`/`resolveGroundedAnswer`.

#### 2. Orkiestracja wyszukiwania

**File**: `src/lib/ai/search.ts` (nowy)

**Intent**: Połączyć loader, serializację, wywołanie Gemini i walidację cytowań w jeden testowalny przepływ z jednym deadline'em.

**Contract**:
- `runGroundedSearch({ supabase, question, config, now?, fetchImpl? }): Promise<{ ok: true; result: AiAskResult } | { ok: false; error: { kind: "data_failed"; errorCode: string | null } | { kind: "provider"; provider: "gemini"; code: ProviderErrorCode } }>`; `config` to pola z `aiEnv` (klucz, model).
- Wywołaj `loadAccountData`; błąd → `data_failed`. Jeśli dane są puste: `limited: true` → `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true }`; w przeciwnym razie `{ answer: AI_NO_DATA_MESSAGE, sources: [], limited: false }` — bez wywołania Gemini.
- Zserializuj kontekst (`serializeAccountData`), połącz `limited` z loaderem, policz pozostały czas do `startedAt + AI_REQUEST_DEADLINE_MS`; brak czasu → `{ kind: "provider", provider: "gemini", code: "timeout" }`; wywołaj `generateGroundedAnswer` z pozostałym timeoutem.
- Błąd providera propaguj jako `{ kind: "provider", provider: "gemini", code }`; sukces → `resolveGroundedAnswer({ answer, citations, data, limited })` i zwróć `{ ok: true, result }`.

#### 3. Endpoint `POST /api/ai/ask`

**File**: `src/pages/api/ai/ask.ts` (nowy)

**Intent**: Udostępnić chroniony endpoint JSON zwracający ugruntowaną odpowiedź i źródła z jawnymi błędami i logami bez PII.

**Contract**:
- `POST`; helper JSON z `Content-Type: application/json; charset=utf-8` i `Cache-Control: no-store`.
- Kolejność: brak `context.locals.user` → 401 `AI_NOT_LOGGED_MESSAGE`; `request.json()` w try/catch → 400 `AI_REQUEST_INVALID_MESSAGE`; `parseAskPayload` → 400 `AI_QUESTION_INVALID_MESSAGE`; `createClient` null → log warn `ai.unavailable` z `{ operation: "ai.search" }` i 503 `AI_DATA_FAILED_MESSAGE`.
- `withOperation(logger, { name: "ai.search", budgetMs: AI_OPERATION_BUDGET_MS }, ...)` wywołuje `runGroundedSearch` z `aiEnv`.
- Sukces → 200 `{ answer, sources, limited }`.
- Błędy: `data_failed` → log.error `ai.search_failed` `{ operation: "ai.search", provider: "supabase", errorCode }` i 500 `AI_DATA_FAILED_MESSAGE`; `code === "rate_limited"` → log.warn `ai.search_rate_limited` `{ operation: "ai.search", provider: "gemini", errorCode }` i 429 `AI_RATE_LIMITED_MESSAGE`; `code === "timeout"` → log.warn `ai.search_timeout` `{ operation: "ai.search", provider: "gemini", errorCode: "timeout" }` i 504 `AI_TIMEOUT_MESSAGE`; `unavailable`/`invalid_response` → log.error `ai.search_failed` `{ operation: "ai.search", provider: "gemini", errorCode }` i 502 `AI_ANSWER_FAILED_MESSAGE`.
- Wszystkie błędy providera/DB obsłuż wewnątrz operacji i zwracaj bezpieczne wyniki; nigdy nie rzucaj surowego błędu z treścią dostawcy/żądania. Nie loguj pytania, odpowiedzi, kontekstu, źródeł ani surowych błędów — tylko wymienione pola i standardowe logi `withOperation`.

#### 4. Endpoint `POST /api/ai/transcribe`

**File**: `src/pages/api/ai/transcribe.ts` (nowy)

**Intent**: Przyjąć nagranie z przeglądarki, zwalidować je i zwrócić transkrypcję z Groq Whisper z tym samym kontraktem błędów.

**Contract**:
- `POST`; JSON `no-store`; auth 401 `AI_NOT_LOGGED_MESSAGE`.
- `request.formData()` w try/catch → 400 `AI_AUDIO_INVALID_MESSAGE`; pobierz `form.get("audio")`, sprawdź, że jest plikiem/blobem (`File`/obiekt z `size`, `type` i treścią) i przepuść przez `validateAudioUpload`; błąd → status i komunikat z walidatora.
- `withOperation(logger, { name: "ai.transcribe", budgetMs: AI_OPERATION_BUDGET_MS }, ...)` wywołuje `transcribeAudio({ apiKey: aiEnv.groqApiKey, model: aiEnv.groqSttModel, audio, filename, timeoutMs: AI_STT_TIMEOUT_MS })`.
- Sukces: jeśli `text.length > AI_QUESTION_MAX_LENGTH` → 400 `AI_TRANSCRIBE_TOO_LONG_MESSAGE`; inaczej 200 `{ text }`.
- Błędy providera: `rate_limited` → log.warn `ai.transcribe_rate_limited` `{ operation: "ai.transcribe", provider: "groq", errorCode }` i 429 `AI_TRANSCRIBE_RATE_LIMITED_MESSAGE`; `timeout` → log.warn `ai.transcribe_timeout` `{ operation: "ai.transcribe", provider: "groq", errorCode: "timeout" }` i 504 `AI_TRANSCRIBE_TIMEOUT_MESSAGE`; pozostałe → log.error `ai.transcribe_failed` `{ operation: "ai.transcribe", provider: "groq", errorCode }` i 502 `AI_TRANSCRIBE_FAILED_MESSAGE`. Nie loguj nagrania, transkrypcji ani treści błędu dostawcy.

#### 5. Ochrona tras i testy warstwy serwerowej

**File**: `src/middleware.ts`

**Intent**: Objąć stronę pytania i endpointy AI istniejącą ochroną auth, CSRF i nagłówkami observability.

**Contract**: Dodaj `"/api/ai"` i `"/ask"` do `PROTECTED_ROUTES` (`src/middleware.ts:12-20`); nie zmieniaj logiki `isSameOriginRequest`, `completeRequest` ani klasyfikacji outcome.

**File**: `src/lib/ai/account-data.test.ts` (nowy)

**Intent**: Zablokować paginację, budżet, prefiltr i brak wycieku błędów/PII w loaderze.

**Contract**: Stub klienta Supabase z łańcuchami `select/order/range/or/limit/in/eq`; sprawdź: paginacja `.range` dla stron o pełnym rozmiarze i brak filtrów `user_id`; pełne dane w budżecie → `limited: false`; przekroczenie budżetu → wywołanie `.or()` z filtrem z `buildTableSearchFilter`, limity `AI_PREFILTER_ROW_LIMIT`/`AI_PREFILTER_RELATION_LIMIT`, dołączone rodziców i `limited: true`; błąd PostgREST → `{ ok: false, errorCode }` bez `message`/`details`/PII w wyniku; pusta lista terminów → prefiks z `limited: true`.

**File**: `src/lib/ai/search.test.ts` (nowy)

**Intent**: Zablokować przepływ orkiestracji i mapowanie na wynik bez sieci.

**Contract**: Mock `@/lib/ai/account-data` i `@/lib/ai/gemini`; sprawdź: brak danych → `AI_NO_DATA_MESSAGE` bez wywołania Gemini; `limited` z pustymi danymi → `AI_NO_MATCH_MESSAGE`; sukces z cytowaniami → źródła i `limited`; puste/nieznane cytowania → `AI_NO_MATCH_MESSAGE`; błąd loadera → `data_failed`; kody providera → `provider` z `gemini`; deadline wyczerpany → `timeout` bez wywołania Gemini.

**File**: `src/lib/ai-ask-route.test.ts` i `src/lib/ai-transcribe-route.test.ts` (nowe)

**Intent**: Zablokować statusy, nagłówki, walidację, mapowanie błędów i brak PII w logach obu endpointów.

**Contract**: Wzoruj się na `src/lib/client-search-route.test.ts:8-203`; mockuj `@/lib/supabase`, `@/lib/ai/env` oraz `@/lib/ai/search`/`@/lib/ai/gemini` i `@/lib/ai/groq`; przechwytuj `console.info/warn/error`. Testuj dla `/api/ai/ask`: 401 bez użytkownika, 400 zły JSON, 400 puste/za długie pytanie, 503 brak Supabase, 200 odpowiedź ze źródłami i `limited`, 429/502/504/500 z komunikatami z `messages.ts` i nagłówkiem `Cache-Control: no-store`; dla `/api/ai/transcribe`: 401, 400 brak/niepoprawny plik, 413 za duży plik, 400 za długi tekst, 200 `{ text }`, 429/502/504; w obu sprawdź, że `console.*` nie zawiera pytania, odpowiedzi, transkrypcji, nazwiska, telefonu, rejestracji, opisu usługi ani treści błędu dostawcy oraz że logi zawierają `operation`/`provider`/`errorCode`.

**File**: `src/middleware.test.ts`

**Intent**: Objąć nowe trasy testami ochrony.

**Contract**: Dodaj `"/ask"` do `PROTECTED_PAGES` (`src/middleware.test.ts:17-26`) oraz `GET/POST /api/ai/ask` i `POST /api/ai/transcribe` do przypadków chronionych API/`pass-through` (`:95-120,165-188`); zachowaj istniejące asercje nagłówków i logów.

### Success Criteria:

#### Automated Verification:
- Testy modułów i tras przechodzą: `npx vitest run src/lib/ai src/lib/ai-ask-route.test.ts src/lib/ai-transcribe-route.test.ts src/middleware.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build`

**Implementation Note**: Po tej fazie API jest gotowe i pokryte testami z mockami; UI powstaje w następnej fazie.

---

## Phase 4: Strona i panel pytania

### Overview

Faza dostarcza widoczny dla użytkownika wycinek: stronę `/ask`, wyspę React `AskPanel` z polem pytania, nagrywaniem `MediaRecorder`, transkrypcją do korekty, stanami ładowania/błędów/ponowienia oraz odpowiedzią i kartami źródeł, a także wejścia w nawigacji i dashboardzie.

### Changes Required:

#### 1. Strona `/ask`

**File**: `src/pages/ask.astro` (nowy)

**Intent**: Dać zalogowanemu właścicielowi dedykowane miejsce na pytania o całe konto.

**Contract**:
- Guard `if (!user) return Astro.redirect("/auth/signin")` jak w innych chronionych stronach; `Layout title="Zapytaj o historię — Warsztatex"`, `RecordsNav`, karta w stylu `max-w-2xl`/`bg-white/10` jak na `/vehicles/[id].astro`.
- Nagłówek `Zapytaj o historię`, opis „Zadaj pytanie o klientów, auta i zapisane usługi na swoim koncie — tekstem lub głosem.” oraz krótka informacja o przetwarzaniu danych: „Pytania i dane potrzebne do odpowiedzi są przetwarzane przez Google Gemini, a nagrania głosowe przez Groq Whisper.”
- Osadź `<AskPanel client:load />` z `@/components/ai/AskPanel.tsx`; strona nie pobiera danych serwerowo i nie importuje `@/lib/ai/env`.

#### 2. Wyspa `AskPanel`

**File**: `src/components/ai/AskPanel.tsx` (nowy)

**Intent**: Obsłużyć tekst, nagrywanie, transkrypcję, wysłanie pytania, ponowienie i prezentację odpowiedzi ze źródłami w jednym dostępnym komponencie React.

**Contract**:
- Importuj stałe/typy/komunikaty tylko z modułów bez importów serwerowych (`@/lib/ai/config`, `@/lib/ai/messages`, `@/lib/ai/validation`, `@/lib/ai/client`, `@/lib/ai/types`); komponent ma korzeń z `data-ask-panel`.
- Pole pytania: `<textarea>` z etykietą „Pytanie”, `maxLength={AI_QUESTION_MAX_LENGTH}`, `name="question"`, placeholder np. „Np. Kiedy ostatnio wymieniano olej w Toyocie Corolla?”, licznik znaków; przycisk „Zapytaj” (typu submit) wyłączony dla pustego/za długiego pytania lub w trakcie nagrywania/transkrypcji/wysyłania.
- Stany: `idle`, `recording`, `transcribing`, `asking`; błędy w `role="alert"`; podczas `asking` przycisk pokazuje „Szukam…” i `aria-busy`; w trakcie `transcribing` pokaż „Rozpoznaję mowę…”; przy błędzie pytania pokaż przycisk „Spróbuj ponownie” ponawiający wysłanie zachowanego pytania.
- Nagrywanie: sprawdź `MediaRecorder` i `navigator.mediaDevices?.getUserMedia`; gdy brak — przycisk mikrofonu wyłączony z komunikatem `AI_MIC_UNSUPPORTED_MESSAGE`. Przycisk „Nagraj głosem”/„Zatrzymaj nagrywanie” z `aria-pressed`; wybór MIME przez `selectRecorderMimeType` z `AI_RECORDER_MIME_CANDIDATES`; zbieraj `dataavailable` do Blob; licznik sekund i auto-stop po `AI_AUDIO_MAX_SECONDS` z komunikatem `AI_RECORDING_LIMIT_MESSAGE`; po stopie zatrzymaj ścieżki (`track.stop()`), zbuduj `FormData` z polem `audio` i nazwą pliku z `audioFilenameForMimeType`, wyślij `POST /api/ai/transcribe` z `Accept: application/json`; obsłuż `response.redirected` → `window.location.assign("/auth/signin")`, brak `application/json`, `!response.ok` → `readApiError(payload)` lub `AI_TRANSCRIBE_FAILED_MESSAGE`; sukces → ustaw pytanie na `text`, ustaw fokus na polu, nie wysyłaj automatycznie. Błędy `getUserMedia` (NotAllowedError itp.) → `AI_MIC_DENIED_MESSAGE` lub `AI_TRANSCRIBE_FAILED_MESSAGE`; nagranie puste/za duże → komunikaty z walidatora.
- Wysyłanie: `POST /api/ai/ask` z JSON `{ question }`, `Accept: application/json`, `AbortController`; obsłuż redirect/non-JSON/!ok jak wyżej (błąd z `readApiError` lub `AI_ANSWER_FAILED_MESSAGE`); sukces waliduj `parseAskResponse` (zły kształt → `AI_ANSWER_FAILED_MESSAGE`); wyczyść poprzednią odpowiedź przed nowym pytaniem, a po błędzie zachowaj pytanie i pokaż „Spróbuj ponownie”.
- Prezentacja wyniku: nagłówek „Odpowiedź”, treść z `whitespace-pre-line`, opcjonalna bursztynowa informacja `AI_CONTEXT_LIMITED_NOTICE` gdy `limited: true`, sekcja „Źródła” tylko gdy `sources.length > 0`: karty z etykietą typu („Usługa”/„Auto”/„Klient”) i polami z `AiSource` — usługa: `formatServiceDate(serviceDate)`, pełny `description`, `vehicleLabel`, link „Zobacz historię auta” → `href`; auto: `make model`, `registrationNumber`, `ownerName`, link „Zobacz auto” → `href`; klient: `fullName`, `phone`, link „Zobacz klienta” → `href`. Linki w kartach są `<a>`; kontener odpowiedzi ma `aria-live="polite"`.
- Cleanup na unmount: zatrzymaj nagrywanie/ścieżki, wyczyść timer, abortuj aktywne fetch; nie loguj niczego do konsoli.

#### 3. Pomocniki klienta i nawigacja

**File**: `src/lib/ai/client.ts` (nowy)

**Intent**: Wydzielić czyste funkcje nagrywania/formatowania używane przez wyspę i testowalne w Vitest.

**Contract**:
- `selectRecorderMimeType(isSupported: (mime: string) => boolean): string | null` — pierwszy obsługiwany z `AI_RECORDER_MIME_CANDIDATES` lub `null`.
- `audioFilenameForMimeType(mime: string): string` — mapa bazowego MIME na rozszerzenie (`webm`, `mp4`, `ogg`, `mp3`/`mpeg`, `wav`), domyślnie `webm`.
- `formatRecordingTime(seconds: number): string` — `mm:ss` (np. 0 → `00:00`, 60 → `01:00`).

**File**: `src/lib/ai/client.test.ts` (nowy)

**Intent**: Zablokować wybór MIME, nazwę pliku i format licznika.

**Contract**: Testy kolejności kandydatów/fallbacku `null`, rozszerzeń dla `audio/webm;codecs=opus`, `audio/mp4`, `audio/ogg;codecs=opus`, `audio/mpeg`, `audio/wav` i domyślnego, formatu `formatRecordingTime` dla 0/5/60/125.

**File**: `src/components/records/RecordsNav.astro`

**Intent**: Udostępnić wejście do strony pytania z każdego widoku.

**Contract**: Dodaj do `links` wpis `{ href: "/ask", label: "Zapytaj", active: path === "/ask" }`; zachowaj istniejące linki i układ.

**File**: `src/pages/dashboard.astro`

**Intent**: Odkryć funkcję z panelu startowego.

**Contract**: Dodaj kafelek `<a href="/ask">` w stylu istniejących kafelków z tytułem „Zapytaj o historię” i opisem „Pytania o klientów, auta i zapisane usługi”; dopasuj siatkę (np. `sm:grid-cols-3`) bez psucia pozostałych kafelków.

### Success Criteria:

#### Automated Verification:
- Testy pomocników klienta przechodzą: `npx vitest run src/lib/ai/client.test.ts src/lib/ai/validation.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build`

#### Manual Verification:
- Po zalogowaniu link „Zapytaj” w nawigacji i kafelek „Zapytaj o historię” na dashboardzie prowadzą do `/ask`; strona pokazuje nagłówek, opis, informację o dostawcach, pole pytania, przycisk „Zapytaj” i mikrofon (lub jasny komunikat o braku wsparcia nagrywania); nie ma błędów konsoli ani hydratacji.
- Wysłanie pytania tekstem pokazuje stan ładowania, odpowiedź po polsku i karty źródeł z działającymi linkami do usługi/auta/klienta; pytanie bez dopasowania pokazuje „Nie znalazłem pasujących informacji w zapisanych danych.” bez sekcji źródeł; błąd (np. po chwilowym ustawieniu złego `GEMINI_API_KEY` w `.env` i restarcie) pokazuje polski alert, zachowuje pytanie i „Spróbuj ponownie” ponawia wysłanie.
- Mikrofon prosi o zgodę, wyświetla licznik i zatrzymuje nagrywanie po 60 s lub po kliknięciu „Zatrzymaj nagrywanie”, a transkrypcja trafia do pola pytania bez automatycznego wysyłania; odmowa dostępu do mikrofonu daje polski komunikat; obsługa klawiaturą, etykiety i `aria` są poprawne, a po zmianie zakładki/odmontowaniu mikrofon i timery są zwalniane.

**Implementation Note**: Po zielonych kontrolach automatycznych zatrzymaj się po potwierdzenie manualne tej fazy; do testów UI potrzebne są prawdziwe klucze w lokalnym `.env`/`.dev.vars`.

---

## Phase 5: Smoke, dokumentacja i pełna weryfikacja

### Overview

Faza domyka pokrycie smoke bez wywołań zewnętrznych dostawców, aktualizuje dokumentację projektową (README/AGENTS) i zamyka ręczną ewaluację jakości polskiego STT (≥ 9/10) oraz obsługi błędów i logów.

### Changes Required:

#### 1. Smoke

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić ochronę i walidację nowych tras w trybie anonimowym i zalogowanym bez wydawania pieniędzy na wywołania AI, oraz utrzymać dotychczasowe kroki.

**Contract**:
- Rozszerz `request()` o opcjonalne `json` (ustawia `Content-Type: application/json` i wysyła `JSON.stringify(json)`, zachowując `form` i nagłówki `Cookie`/`Origin`).
- Dodaj stałe komunikatów dokładnie zgodne z `src/lib/ai/messages.ts`: `aiQuestionInvalidMessage`, `aiRequestInvalidMessage`, `aiAudioInvalidMessage`.
- W `anonymousSteps` dodaj: `GET /ask` → 302 `/auth/signin` z nagłówkami observability; `POST /api/ai/ask` → 302 `/auth/signin`; `POST /api/ai/transcribe` → 302 `/auth/signin`.
- W krokach zalogowanego użytkownika (poza blokiem `SMOKE_WRITE_STEPS=1`, przed krokami zapisu) dodaj: `GET /ask` → 200 z nagłówkami observability, `bodyIncludes: ["Zapytaj o historię", "data-ask-panel"]`; `POST /api/ai/ask` z `json: { question: "   " }` → 400 i `bodyIncludes: aiQuestionInvalidMessage`; `POST /api/ai/ask` z `json: { question: "x".repeat(AI_QUESTION_MAX_LENGTH + 1) }` → 400 i ten sam komunikat; `POST /api/ai/ask` z `form: { question: "x" }` (nie-JSON) → 400 i `bodyIncludes: aiRequestInvalidMessage`; `POST /api/ai/transcribe` bez `audio` (`form: {}`) → 400 i `bodyIncludes: aiAudioInvalidMessage`. Kroki nie mogą wywoływać Geminiego/Groqa — walidacja odbywa się przed providerem, więc działają z `ci-placeholder`.
- Po wylogowaniu dodaj sprawdzenie `GET /ask` → 302 `/auth/signin` (obok istniejących anonimowych sprawdzeń API).

#### 2. Dokumentacja

**File**: `README.md`

**Intent**: Zaktualizować stan projektu, wymagania uruchomienia/deployu i zasady pracy z AI, żeby nowy kontrybutor lub agent nie utknął na wymaganych kluczach.

**Contract**: Zaktualizuj opis zrealizowanych funkcji o S-04 (strona `/ask`, pytania tekstem/głosem o klientów/auta/usługi, Gemini + Groq Whisper, ugruntowane źródła, limity 10 s i jawny błąd z ponowieniem); dodaj do konfiguracji wymagane `GEMINI_API_KEY` i `GROQ_API_KEY` (build/dev fail-fast, `.env`/`.dev.vars`) oraz opcjonalne `GEMINI_MODEL`/`GROQ_STT_MODEL` z domyślnymi wartościami; opisz trasy `/ask`, `/api/ai/ask`, `/api/ai/transcribe`, budżet/limity, brak zapisu pytań/nagrań, przetwarzanie danych przez Google/Groq, brak PII w logach; zaktualizuj listę wymaganych sekretów GitHub (`GEMINI_API_KEY`, `GROQ_API_KEY` w deployu; wartości zastępcze w `ci`/`smoke`); dopisz ręczną checklistę ewaluacji polskiego STT (≥ 9/10) i sposoby weryfikacji (`npm test`, `npm run lint`, `npx astro check`, build z kluczami, smoke).

**File**: `AGENTS.md`

**Intent**: Utrzymać aktualne reguły dla przyszłych agentów: wymagane sekrety, ochrona tras, logowanie bez PII i granice integracji AI.

**Contract**: Zaktualizuj sekcję krytycznych reguł i architektury: `GEMINI_API_KEY`/`GROQ_API_KEY` są wymaganymi sekretami `astro:env/server` walidowanymi przy build/dev (`validateSecrets: true`); nie importuj kluczy ani `@/lib/ai/env` do komponentów klienta; `/` (strona główna) i `/api/ai/*` są chronione przez middleware; pytania, odpowiedzi, kontekst, nagrania, transkrypcje i opisy/nazwy/telefony są danymi klienta — nigdy nie loguj ich ani surowych błędów dostawców, używaj `withOperation` (`ai.search`/`ai.transcribe`, `budgetMs: 28_000`) i loguj tylko `operation`/`provider`/`errorCode`; nowe trasy API i strona główna `/` muszą zachować nagłówki z middleware; bez nowych zależności SDK i bez migracji void dla S-04; opis stanu zrealizowanych funkcji o S-04; zaktualizuj sekcję CI/deploy o wymagane sekrety AI i wartości zastępcze w `ci`/`smoke`; komendy testów/ewaluacji.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build`
- Smoke anonimowy przechodzi na produkcyjnym preview: `$env:SMOKE_ANONYMOUS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke`
- Smoke zapisowy przechodzi na lokalnym Supabase i preview: `$env:SMOKE_WRITE_STEPS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke`

#### Manual Verification:
- Ręczna checklista polskiego STT przechodzi w min. 9/10 nagrań z listy w „Manual Testing Steps” (rozpoznanie treści pozwalające użyć pytania); nagrywanie działa w Chromium i co najmniej jednej innej przeglądarce lub pokazuje jasny komunikat o braku wsparcia.
- Pytania o usługę, auto, klienta i pytanie bez dopasowania dają poprawne odpowiedzi ze źródłami linkującymi do właściwych rekordów (lub komunikat „Nie znalazłem…” bez źródeł); pytanie po angielsku dostaje odpowiedź po angielsku; czas odpowiedzi mieści się w < 30 s, a przy `limited: true` widać komunikat o ograniczonym wycinku danych.
- Po chwilowym ustawieniu nieprawidłowego `GEMINI_API_KEY` lub `GROQ_API_KEY` UI pokazuje polski komunikat błędu, zachowuje pytanie i „Spróbuj ponownie”; logi serwera/preview (`npm run dev`/`wrangler tail`) zawierają tylko metadane `operation`/`durationMs`/`errorCode` i nie zawierają pytań, odpowiedzi, transkrypcji, nazw/telefonów klientów, numerów rejestracyjnych, opisów usług ani surowych odpowiedzi dostawców.

**Implementation Note**: To ostatnia faza; po zielonych kontrolach automatycznych wykonaj ręczną checklistę i zapisz wynik ≥ 9/10 przed uznaniem zmiany za gotową. Smoke wymaga uruchomionego `npm run preview` (z placeholderami AI w `.env`/`.dev.vars`) i lokalnego Supabase (jak w jobie `smoke` w CI).

---

## Phase 6: Strona główna jako strona pytania i usunięcie `/ask`

### Overview

Faza 6 zmienia decyzję z fazy 4: `/` staje się jedyną stroną startu i pytania, zależną od stanu sesji i danych konta, a `/ask` jest usuwane (404). Anonimowy użytkownik widzi dotychczasowy ekran startowy z logowaniem/rejestracją; zalogowany widzi kompaktowe hero („Warsztatex” + tagline) i dominujący panel `AskPanel`. Dla konta bez klientów/aut/usług panel pozostaje widoczny, a pod nim pojawia się pusty stan z linkami szybkiego startu (`/clients/new`, `/vehicles/new`, `/dashboard`). Logowanie/rejestracja i przekierowania `/auth/*` dla zalogowanych prowadzą na `/`.

### Changes Required:

#### 1. Strona główna `/`

**File**: `src/pages/index.astro`

**Intent**: Rozdzielić widok strony głównej zależnie od sesji i pokazać zalogowanemu użytkownikowi pytanie jako główną akcję, z onboardingiem dla pustego konta.

**Contract**:
- Odczytaj `Astro.locals.user`; dla anonimowego renderuj dotychczasowy `<Welcome />` w `Layout` (bez zmian logiki i linków auth).
- Dla zalogowanego renderuj `Layout` (tytuł np. „Warsztatex — zapytaj o historię”) + `RecordsNav` + widok „hero + panel”: kompaktowe hero z tytułem `Warsztatex` i tagline „Historia usług Twojego warsztatu — zapisana i zawsze pod ręką.”, a pod nim dominującą kartę panelu (styl jak dotychczasowe `/ask`: `max-w-2xl`/`bg-white/10`, nagłówek `Zapytaj o historię`, opis „Zadaj pytanie o klientów, auta i zapisane usługi na swoim koncie — tekstem lub głosem.”, `<AskPanel client:load />`); panel ma zajmować większość szerokości/wysokości strony, bez informacji o przetwarzaniu danych.
- Sprawdź obecność danych zalogowanego konta przez `createClient(Astro.request.headers, Astro.cookies)` i RLS: dla każdej tabeli `clients`, `vehicles`, `services` wykonaj zapytanie zwracające co najwyżej 1 wiersz (`.select("id").limit(1)` lub równoważne); `hasData = true`, jeśli którakolwiek tabela ma wiersz. Brak klienta Supabase lub błąd zapytania → traktuj jak `hasData = true` (pokaż panel bez CTA, nie blokuj strony, nie loguj PII). Nie dodawaj filtrów `user_id` (RLS).
- Gdy `!hasData`, pod panelem lub obok niego pokaż pusty stan: komunikat „Nie masz jeszcze zapisanych klientów, aut ani usług.” + linki `Dodaj klienta` → `/clients/new`, `Dodaj auto` → `/vehicles/new`, `Przejdź do pulpitu` → `/dashboard`; nie linkuj bezpośrednio do `/services/new` (wymaga `?vehicle=<id>`; usługę dodaje się z historii auta).
- Strona musi działać SSR przy wyłączonym JS (hero/CTA/panel shell się renderują, `AskPanel` hydratuje się `client:load`), nie może importować `@/lib/ai/env`, a Layout/middleware mają zachować nagłówki observability. Można wydzielić współdzielony komponent `src/components/HomeAsk.astro` (opcjonalnie); nie duplikować logiki `AskPanel`.

#### 2. Usunięcie `/ask` i aktualizacja wejść

**File**: `src/pages/ask.astro` (usunąć)

**Intent**: Usunąć dedykowaną trasę `/ask` (404), skoro `/` jest jedyną stroną pytania.

**Contract**: Usuń plik `src/pages/ask.astro`; nie dodawaj przekierowania `/ask` → `/` (decyzja: 404).

**File**: `src/components/records/RecordsNav.astro`

**Intent**: Zostawić w nawigacji link „Start” prowadzący do `/` i usunąć zdublowany link „Zapytaj”.

**Contract**: Usuń wpis `{ href: "/ask", label: "Zapytaj", ... }`; zachowaj `{ href: "/", label: "Start", active: path === "/" }` oraz linki Klienci/Auta/e-mail/wylogowanie bez zmian.

**File**: `src/pages/dashboard.astro`

**Intent**: Zachować kafelek pytania na dashboardzie, kierując go do strony głównej.

**Contract**: Zmień `href` kafelka „Zapytaj o historię” z `/ask` na `/`; nie usuwaj kafelka ani nie zmieniaj opisu.

**File**: `src/pages/api/auth/signin.ts`, `src/pages/api/auth/signup.ts`, `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro` (sprawdź wszystkie przekierowania auth)

**Intent**: Po zalogowaniu/rejestracji użytkownik trafia na `/` (stronę pytania), a nie na `/dashboard`.

**Contract**: Zmień docelowy redirect sukcesu `signin`/`signup` z `/dashboard` na `/` (zachowaj ścieżki błędów i `confirm-email`); w `src/middleware.ts` zmień cel przekierowania zalogowanych z `AUTH_ROUTE_PREFIX` z `/dashboard` na `/`; usuń `"/ask"` z `PROTECTED_ROUTES` (zostaw `/api/ai`, `/dashboard`, `/clients`, `/vehicles`, `/services`). Przeszukaj `src/` i `scripts/` pod kątem pozostałych odwołań do strony `/ask` (nie mylić z `/api/ai/ask`).

#### 3. Testy, smoke i dokumentacja

**File**: `src/middleware.test.ts`, `src/lib/auth-routes.test.ts` (i inne testy z przekierowaniami auth)

**Intent**: Zablokować nowe zachowanie tras i przekierowań.

**Contract**: Usuń `/ask` z listy chronionych stron w `middleware.test.ts`; zaktualizuj oczekiwane przekierowania auth (`AUTH_ROUTE_PREFIX` → `/`); zachowaj testy ochrony `/api/ai/*` i `/dashboard`; w testach tras auth zmień oczekiwany `Location` z `/dashboard` na `/`; dodaj przypadek, że `/` jest publiczne w middleware (anonim nie jest przekierowywany na `/auth/signin`) i że `/ask` nie jest już chronioną stroną.

**File**: `scripts/smoke.mjs`

**Intent**: Dostosować smoke do `/` jako strony pytania i usuniętego `/ask`.

**Contract**: Usuń wszystkie kroki sprawdzające `/ask` (anonimowe przekierowanie, zalogowany 200 `/ask`, `/ask` po wylogowaniu); dla zalogowanego dodaj `GET /` → 200 z nagłówkami observability i `bodyIncludes: ["Zapytaj o historię", "data-ask-panel"]`; sprawdź, że `GET /ask` dla zalogowanego zwraca 404; zaktualizuj oczekiwane redirecty: rejestracja/logowanie → `/`, zalogowany `/auth/signin` i `/auth/signup` → `/`; pozostaw sprawdzenie `/dashboard` 200; dodaj asercję, że nawigacja nie zawiera `href="/ask"` (ani linku „Zapytaj”) i zawiera `href="/"` z etykietą „Start”. Zachowaj walidacyjne kroki `/api/ai/*` bez wywołań dostawców.

**File**: `README.md`, `AGENTS.md`

**Intent**: Zaktualizować dokumentację stanu, tras, przekierowań i smoke.

**Contract**: Opisz `/` jako stronę zależną od sesji (landing anonimowy vs hero + panel pytania dla zalogowanego) z empty CTA dla pustego konta; usuń `/ask` z tabeli tras, listy chronionych tras, opisu nawigacji i smoke; zaktualizuj, że logowanie/rejestracja i `/auth/*` dla zalogowanych przekierowują na `/`; zaktualizuj opis `RecordsNav` (Start bez Zapytaj) i kafelka dashboardu (→ `/`); nie przywracaj informacji o przetwarzaniu danych w UI.

### Success Criteria:

#### Automated Verification:
- Testy middleware i tras auth przechodzą: `npx vitest run src/middleware.test.ts src/lib/auth-routes.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build`
- Smoke anonimowy przechodzi na preview: `$env:SMOKE_ANONYMOUS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke`
- Smoke zapisowy przechodzi na lokalnym Supabase i preview: `$env:SMOKE_WRITE_STEPS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke`

#### Manual Verification:
- Anonimowy `/` pokazuje dotychczasowy ekran startowy z „Zaloguj się”/„Załóż konto”; `/ask` zwraca 404; zalogowany `/` pokazuje kompaktowe hero + dominujący panel pytania; brak informacji o przetwarzaniu danych.
- Po logowaniu/rejestracji użytkownik trafia na `/`; zalogowany na `/auth/signin` lub `/auth/signup` trafia na `/`; dashboard ma kafelek „Zapytaj o historię” prowadzący na `/`; nawigacja ma „Start” i nie ma „Zapytaj”.
- Konto bez danych: `/` pokazuje panel oraz pusty stan z linkami „Dodaj klienta”, „Dodaj auto”, „Przejdź do pulpitu”; po dodaniu danych CTA znika, a pytanie głosowe/tekstowe działa na `/` bez błędów konsoli/hydratacji; układ responsywny z panelem jako głównym elementem.

**Implementation Note**: Po tej fazie `/ask` nie istnieje; subagent implementuje kod, a rodzic uruchamia bramki. Smoke wymaga uruchomionego `npm run preview` (z placeholderami AI w `.env`/`.dev.vars`) i lokalnego Supabase jak w jobie `smoke`.

---

## Testing Strategy

### Unit Tests:

- `src/lib/ai/validation.test.ts`: `parseAskPayload`, `parseAskResponse`, `readApiError`, `validateAudioUpload`/`isSupportedAudioMimeType`, dokładne komunikaty.
- `src/lib/ai/grounding.test.ts`: `extractSearchTerms`, `buildTableSearchFilter`, `serializeAccountData` (budżet, `limited`, niezmiennik rodziców), `parseModelAnswer` (ścisły JSON, UUID, limity), `resolveGroundedAnswer` (3 typy encji, dedupe, odrzucanie nieznanych/typu, brak trafień → `AI_NO_MATCH_MESSAGE`), `hasAnyAccountData`.
- `src/lib/ai/client.test.ts`: `selectRecorderMimeType`, `audioFilenameForMimeType`, `formatRecordingTime`.
- `src/lib/ai/gemini.test.ts` i `src/lib/ai/groq.test.ts`: mock `fetchImpl` — URL, nagłówki, body/FormData, parsowanie, mapowanie 429/5xx/network/invalid/timeout, brak wycieku treści dostawcy.
- `src/lib/ai/account-data.test.ts`: stub Supabase — paginacja `.range`, brak filtrów `user_id`, budżet/prefiltr/relacje/limity, `limited`, błędy z `errorCode` bez PII.
- `src/lib/ai/search.test.ts`: orkiestracja z mockami loadera/providera — brak danych bez wywołania modelu, cytowania, no-match, deadline, błędy.
- `src/lib/ai-ask-route.test.ts` i `src/lib/ai-transcribe-route.test.ts`: statusy, komunikaty, nagłówki `no-store`, walidacja przed providerem, logi bez PII i bez surowych błędów.
- `src/middleware.test.ts`: `/ask`, `/api/ai/ask`, `/api/ai/transcribe` w ochronie, pass-through dla zalogowanych, nagłówki observability.
- Brak testów komponentów React/Astro (zgodnie z repo); logikę klienta pokrywają moduły `validation.ts`/`client.ts`, a UI — ręczna checklista.

### Integration Tests:

- Brak nowych testów pgTAP/migracji — schemat i RLS bez zmian; istniejące testy bazy muszą nadal przechodzić w CI.
- Route testy Vitest pokrywają integrację „trasa → walidacja → orkiestracja → źródła/błędy” z mockami dostawców i Supabase; smoke na preview pokrywa middleware/protection, render `/ask` i walidacyjne 400 bez wywołań zewnętrznych.
- `npm run build` + `npm run preview` na `/ask` musi przejść (SSR z React island); nie wystarcza sam `dev`.

### Manual Testing Steps:

1. Przygotuj lokalne `.env`/`.dev.vars` z `SUPABASE_URL`, `SUPABASE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`; uruchom `npm run dev`, zaloguj się i wejdź na `/ask` (oraz sprawdź link „Zapytaj” w nawigacji i kafelek dashboardu).
2. Dodaj klienta/auta/usługi (lub użyj istniejących) i zadaj tekstem pytania pokrywające wszystkie encje: o historię auta („Jakie usługi wykonano w …?”), o dane klienta („Jaki telefon ma …?”), o auta klienta („Jakie auta ma …?”), o właściciela auta („Kto jest właścicielem auta o numerze …?”); sprawdź polską odpowiedź, karty źródeł z linkami do `/vehicles/[id]`/`/clients/[id]` i czas < 30 s.
3. Zadaj pytanie bez pokrycia w danych („Czy wymieniano rozrząd w samochodzie marki Ferrari?”) — sprawdź komunikat „Nie znalazłem pasujących informacji w zapisanych danych.” bez źródeł; zadaj to samo pytanie po angielsku i sprawdź, że odpowiedź jest po angielsku.
4. Nagraj głosem 10 polskich pytań z listy i oceń rozpoznanie (kryterium ≥ 9/10 — treść pozwala użyć pytania): 1) „Kiedy ostatnio wymieniano olej w Toyocie Corolla?”; 2) „Kto jest właścicielem auta o numerze rejestracyjnym WX 1234A?”; 3) „Jakie usługi wykonaliśmy w Hondzie Civic?”; 4) „Czy w historii tego auta jest wymiana klocków hamulcowych?”; 5) „Jaki numer telefonu ma Jan Kowalski?”; 6) „Ile aut ma klient o nazwisku Nowak?”; 7) „Które auto miało ostatnio wymieniany filtr powietrza?”; 8) „Kiedy dodano ostatnią usługę?”; 9) „Jakie auta należą do tego klienta?”; 10) „Czy zapisano coś o wymianie rozrządu?”. Sprawdź, że transkrypcja trafia do pola i nie wysyła się sama, oraz że licznik/auto-stop 60 s działają i mikrofon zwalnia się po wyjściu ze strony.
5. Sprawdź błędy: ustaw tymczasowo `GEMINI_API_KEY=invalid` w `.env`, zrestartuj dev i wyślij pytanie — sprawdź polski alert, zachowane pytanie i „Spróbuj ponownie”; to samo dla `GROQ_API_KEY=invalid` przy nagrywaniu; odmów dostępu do mikrofonu i sprawdź komunikat.
6. Sprawdź logi: w trakcie powyższych kroków obserwuj konsolę dev serwera lub `npx wrangler tail` na preview — wpisy mają zawierać `operation`, `durationMs`, `errorCode`/`provider`, a nie mogą zawierać treści pytania, odpowiedzi, transkrypcji, nazw/telefonów klientów, numerów rejestracyjnych, opisów usług ani surowych odpowiedzi dostawców.
7. Zweryfikuj zachowanie przy dużym koncie (opcjonalnie na danych testowych > limitu kontekstu): odpowiedź ma `limited: true` i widoczny komunikat o dopasowanym wycinku, a źródła nadal pochodzą z bazy.

## Performance Considerations

- Budżet NFR < 30 s jest egzekwowany przez wspólny deadline `AI_REQUEST_DEADLINE_MS = 27_000` i `withOperation` z `budgetMs: 28_000`; brak retry i streamingu, model domyślny `gemini-3.5-flash-lite` (gemini-2.5-flash zwraca 404 dla nowych kont) z niską temperaturą i `maxOutputTokens: 1024`.
- Kontekst jest ograniczony do `AI_CONTEXT_MAX_CHARS = 60_000`, a skan do `AI_MAX_SCAN_ROWS = 2000` i stron `AI_FETCH_PAGE_SIZE = 500`; duże konta przechodzą w prefiltr SQL po indeksowanych kolumnach `*_sort` z limitami `AI_PREFILTER_ROW_LIMIT`/`AI_PREFILTER_RELATION_LIMIT`, co chroni czas i rozmiar żądania. Nie ma cache ani KV.
- Nagranie jest ograniczone do 60 s i 5 MB; upload do Groq jest jednym żądaniem z timeoutem 25 s; tekst nie jest przesyłany ponownie automatycznie, dopiero po korekcie i wysłaniu pytania. VAD przez Web Audio API (`AnalyserNode`, RMS, próg 0,02) zatrzymuje nagranie po 1,8 s ciszy po wykryciu mowy, z fallbackiem ręcznym/60 s gdy VAD jest niedostępny.
- Brak nowych zależności i SDK zmniejsza rozmiar bundla Workera; operacje CPU (tokenizacja, serializacja, walidacja) są liniowe względem rozmiaru kontekstu (≤ 60 tys. znaków).

## Migration Notes

- Brak migracji bazy, zmian RLS, seeda i `src/lib/database.types.ts`; `npm run db:types` powinno dać pusty diff, a istniejące pgTAP przechodzą bez zmian.
- Przed uruchomieniem lokalnym lub buildem trzeba dodać `GEMINI_API_KEY` i `GROQ_API_KEY` do `.env` (dev/build) i `.dev.vars` (preview/wrangler); bez nich `astro dev`/`astro build` kończą się `EnvInvalidVariables` (zmiana zamierzona). Opcjonalne `GEMINI_MODEL`/`GROQ_STT_MODEL` mają domyślne wartości.
- W GitHub Actions dodaj sekrety `GEMINI_API_KEY` i `GROQ_API_KEY`; job `deploy` wymaga ich niepustych, dopisuje je do `wrangler-secrets.json` i buildu, a `ci`/`smoke` używają wartości zastępczych (`ci-placeholder`) i nie wywołują dostawców.
- Rollback jest addytywny (strona, trasy, moduły, zmiany CI/env); po cofnięciu trzeba usunąć wymagane pola env z `astro.config.mjs` i przywrócić `.env.example`/CI — brak danych do migracji lub czyszczenia.
- Prywatność: dane klientów (nazwy, telefony, rejestracje, opis usług) są wysyłane do Google Gemini, a nagrania do Groq; UI nie zawiera informacji o przetwarzaniu (decyzja produktowa), a logi nie zawierają tych danych.

## References

- PRD: `context/foundation/prd.md` — FR-009, FR-010, FR-011, US-01, NFR (< 30 s, odpowiedzi w języku pytania), kryterium „źródła odpowiedzi”, guardraile.
- Roadmapa: `context/foundation/roadmap.md:49,131-141` — S-04, zależności S-03/F-02, ryzyko.
- Wymagania repo: `AGENTS.md` — Supabase/RLS, observability, logowanie bez PII, build/preview dla SSR, CI/deploy.
- Wzorce kodu: `src/pages/api/clients/search.ts:15-57` (endpoint JSON), `src/components/records/ClientPicker.tsx:59-140` (fetch/redirect), `src/lib/records.ts:346-370` (filtry/errorCode), `src/middleware.ts:12-20,90-98` (ochrona/CSRF), `src/lib/observability.ts:195-223` (`withOperation`).
- Schemat i dane: `supabase/migrations/20261215110307_clients_and_vehicles.sql:1-76`, `supabase/migrations/20261215142106_services_history.sql:4-40`, `supabase/migrations/20261215203000_list_sort_columns.sql:30-40`, `supabase/migrations/20261215213000_list_views_and_description_sort.sql:1-46`.
- Konfiguracja/CI: `astro.config.mjs:18-23`, `wrangler.jsonc:1-15`, `.github/workflows/ci.yml:23-26,47-67,88-110`, `scripts/smoke.mjs:64-82,115-233`.
- Testy wzorcowe: `src/lib/client-search-route.test.ts:8-203`, `src/middleware.test.ts:17-26,95-188`.
- Wcześniejsze plany: `context/archive/2026-12-16-record-removal/plan.md`, `context/archive/2026-12-14-observability-baseline/plan.md`.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Fundament ugruntowania i walidacji

#### Automated

- [x] 1.1 Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/ai/grounding.test.ts src/lib/ai/validation.test.ts` — 921a708
- [x] 1.2 Pełny zestaw testów przechodzi: `npm test` — 921a708
- [x] 1.3 Lint przechodzi: `npm run lint` — 921a708
- [x] 1.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 921a708

### Phase 2: Konfiguracja i klienci dostawców

#### Automated

- [x] 2.1 Testy klientów dostawców przechodzą: `npx vitest run src/lib/ai/gemini.test.ts src/lib/ai/groq.test.ts` — 162e431
- [x] 2.2 Pełny zestaw testów przechodzi: `npm test` — 162e431
- [x] 2.3 Lint przechodzi: `npm run lint` — 162e431
- [x] 2.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 162e431
- [x] 2.5 Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build` — 162e431

#### Manual

- [x] 2.6 `npm run build` bez ustawionych `GEMINI_API_KEY`/`GROQ_API_KEY` kończy się błędem `EnvInvalidVariables` wskazującym brakujące klucze, a z niepustymi wartościami w `.env`/env build i `npm run dev` startują poprawnie; `SUPABASE_*` nadal mogą być puste i pokazują dotychczasowy banner. — 162e431

### Phase 3: Warstwa serwerowa wyszukiwania i głosu

#### Automated

- [x] 3.1 Testy modułów i tras przechodzą: `npx vitest run src/lib/ai src/lib/ai-ask-route.test.ts src/lib/ai-transcribe-route.test.ts src/middleware.test.ts` — 2ce3190
- [x] 3.2 Pełny zestaw testów przechodzi: `npm test` — 2ce3190
- [x] 3.3 Lint przechodzi: `npm run lint` — 2ce3190
- [x] 3.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 2ce3190
- [x] 3.5 Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build` — 2ce3190

### Phase 4: Strona i panel pytania

#### Automated

- [x] 4.1 Testy pomocników klienta przechodzą: `npx vitest run src/lib/ai/client.test.ts src/lib/ai/validation.test.ts` — fb3fd29
- [x] 4.2 Pełny zestaw testów przechodzi: `npm test` — fb3fd29
- [x] 4.3 Lint przechodzi: `npm run lint` — fb3fd29
- [x] 4.4 Typecheck przechodzi: `npx astro sync && npx astro check` — fb3fd29
- [x] 4.5 Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build` — fb3fd29

#### Manual

- [x] 4.6 Po zalogowaniu link „Zapytaj” w nawigacji i kafelek „Zapytaj o historię” na dashboardzie prowadzą do `/ask`; strona pokazuje nagłówek, opis, informację o dostawcach, pole pytania, przycisk „Zapytaj” i mikrofon (lub jasny komunikat o braku wsparcia nagrywania); nie ma błędów konsoli ani hydratacji. — fb3fd29
- [x] 4.7 Wysłanie pytania tekstem pokazuje stan ładowania, odpowiedź po polsku i karty źródeł z działającymi linkami do usługi/auta/klienta; pytanie bez dopasowania pokazuje „Nie znalazłem pasujących informacji w zapisanych danych.” bez sekcji źródeł; błąd (np. po chwilowym ustawieniu złego `GEMINI_API_KEY` w `.env` i restarcie) pokazuje polski alert, zachowuje pytanie i „Spróbuj ponownie” ponawia wysłanie. — fb3fd29
- [x] 4.8 Mikrofon prosi o zgodę, wyświetla licznik i zatrzymuje nagrywanie po 60 s lub po kliknięciu „Zatrzymaj nagrywanie”, a transkrypcja trafia do pola pytania bez automatycznego wysyłania; odmowa dostępu do mikrofonu daje polski komunikat; obsługa klawiaturą, etykiety i `aria` są poprawne, a po zmianie zakładki/odmontowaniu mikrofon i timery są zwalniane. — fb3fd29

### Phase 5: Smoke, dokumentacja i pełna weryfikacja

#### Automated

- [x] 5.1 Testy jednostkowe przechodzą: `npm test` — a791346
- [x] 5.2 Lint przechodzi: `npm run lint` — a791346
- [x] 5.3 Typecheck przechodzi: `npx astro sync && npx astro check` — a791346
- [x] 5.4 Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build` — a791346
- [x] 5.5 Smoke anonimowy przechodzi na produkcyjnym preview: `$env:SMOKE_ANONYMOUS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke` — a791346
- [x] 5.6 Smoke zapisowy przechodzi na lokalnym Supabase i preview: `$env:SMOKE_WRITE_STEPS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke` — a791346

#### Manual

- [x] 5.7 Ręczna checklista polskiego STT przechodzi w min. 9/10 nagrań z listy w „Manual Testing Steps” (rozpoznanie treści pozwalające użyć pytania); nagrywanie działa w Chromium i co najmniej jednej innej przeglądarce lub pokazuje jasny komunikat o braku wsparcia. — a791346
- [x] 5.8 Pytania o usługę, auto, klienta i pytanie bez dopasowania dają poprawne odpowiedzi ze źródłami linkującymi do właściwych rekordów (lub komunikat „Nie znalazłem…” bez źródeł); pytanie po angielsku dostaje odpowiedź po angielsku; czas odpowiedzi mieści się w ~10 s, a przy `limited: true` widać komunikat o ograniczonym wycinku danych. — a791346
- [x] 5.9 Po chwilowym ustawieniu nieprawidłowego `GEMINI_API_KEY` lub `GROQ_API_KEY` UI pokazuje polski komunikat błędu, zachowuje pytanie i „Spróbuj ponownie”; logi serwera/preview (`npm run dev`/`wrangler tail`) zawierają tylko metadane `operation`/`durationMs`/`errorCode` i nie zawierają pytań, odpowiedzi, transkrypcji, nazw/telefonów klientów, numerów rejestracyjnych, opisów usług ani surowych odpowiedzi dostawców. — a791346

### Phase 6: Strona główna jako strona pytania i usunięcie `/ask`

#### Automated

- [x] 6.1 Testy middleware i tras auth przechodzą: `npx vitest run src/middleware.test.ts src/lib/auth-routes.test.ts` — 58329ca
- [x] 6.2 Pełny zestaw testów przechodzi: `npm test` — 58329ca
- [x] 6.3 Lint przechodzi: `npm run lint` — 58329ca
- [x] 6.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 58329ca
- [x] 6.5 Build przechodzi z zastępczymi kluczami: `$env:GEMINI_API_KEY="ci-placeholder"; $env:GROQ_API_KEY="ci-placeholder"; npm run build` — 58329ca
- [x] 6.6 Smoke anonimowy przechodzi na preview: `$env:SMOKE_ANONYMOUS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke` — 58329ca
- [x] 6.7 Smoke zapisowy przechodzi na lokalnym Supabase i preview: `$env:SMOKE_WRITE_STEPS="1"; $env:BASE_URL="http://localhost:4321"; npm run smoke` — 58329ca

#### Manual

- [x] 6.8 Anonimowy `/` pokazuje dotychczasowy ekran startowy z „Zaloguj się”/„Załóż konto”; `/ask` zwraca 404; zalogowany `/` pokazuje kompaktowe hero + dominujący panel pytania; brak informacji o przetwarzaniu danych. — 58329ca
- [x] 6.9 Po logowaniu/rejestracji użytkownik trafia na `/`; zalogowany na `/auth/signin` lub `/auth/signup` trafia na `/`; dashboard ma kafelek „Zapytaj o historię” prowadzący na `/`; nawigacja ma „Start” i nie ma „Zapytaj”. — 58329ca
- [x] 6.10 Konto bez danych: `/` pokazuje panel oraz pusty stan z linkami „Dodaj klienta”, „Dodaj auto”, „Przejdź do pulpitu”; po dodaniu danych CTA znika, a pytanie głosowe/tekstowe działa na `/` bez błędów konsoli/hydratacji; układ responsywny z panelem jako głównym elementem. — 58329ca
