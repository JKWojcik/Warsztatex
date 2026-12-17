# Cross-account and data-integrity HTTP coverage — Implementation Plan

## Overview

Wdrożyć Phase 1 z `context/foundation/test-plan.md` („Cross-account & data-integrity HTTP coverage”, ryzyka #1, #5, #6): ujednolicić status 503 na stronach list/detali/formularzy `new` przy błędzie odczytu, uzupełnić pgTAP o brakujące niezmienniki danych i zbudować samodzielny, dwukontowy test HTTP z prawdziwym lokalnym Supabase, weryfikacją wierszy przez service-role REST i wpięciem w job `smoke` CI.

## Current State Analysis

- Izolacja kont na granicy HTTP opiera się wyłącznie na RLS; żadne z przejrzanych zapytań rekordów nie dodaje predykatu `user_id` (`src/lib/record-updates.ts:19-24,42-52,70-75`, `src/lib/record-deletions.ts:16-44`, `src/pages/clients/[id].astro:72-76`). Cudze/nieistniejące ID daje 404 przez zero wierszy z PostgREST → `maybeSingle()` null → `notFound` (`src/pages/clients/[id].astro:163-167`, `src/pages/vehicles/[id].astro:273-279`, `src/pages/clients/[id]/edit.astro:52-54,99-103`, `src/pages/services/[id]/edit.astro:106-110,177-181`, strony delete).
- Anonimowe żądania do prefiksów `PROTECTED_ROUTES` dostają `302 /auth/signin` w middleware (`src/middleware.ts:12-23,124-130`); fallback 401 w `GET /api/clients/search` (`src/pages/api/clients/search.ts:16-18`) jest przez HTTP przechwytywany wcześniej (smoke potwierdza 302: `scripts/smoke.mjs:165-168`).
- Wyjątek kolejności walidacji: `POST /clients/[id]/edit` i `POST /vehicles/[id]/edit` walidują formularz przed sprawdzeniem rekordu, więc błędny formularz z obcym ID daje 400, a poprawny 404 (`src/lib/record-edit.ts:24-72`, `src/pages/clients/[id]/edit.astro:35-41,55-59`, `src/pages/vehicles/[id]/edit.astro:88-112`). `POST /services/[id]/edit` najpierw odczytuje rekord, więc obce ID daje 404 niezależnie od payloadu (`src/pages/services/[id]/edit.astro:87-110`).
- Listy, detale i strony `new` przy błędzie odczytu DB renderują polski `role="alert"`, ale nie ustawiają statusu (HTTP 200): `src/pages/clients/index.astro:115,211-214`, `src/pages/vehicles/index.astro:125,214-217`, `src/pages/clients/[id].astro:156-167,235-250`, `src/pages/vehicles/[id].astro:269-279,316-330,373-379`, `src/pages/vehicles/new.astro:36,62-65`, `src/pages/services/new.astro:61,87-91,117-120`. Strony edycji/usuwania GET zwracają już 503 (`src/pages/clients/[id]/edit.astro:101-103`, `src/pages/vehicles/[id]/edit.astro:193-197`, `src/pages/clients/[id]/delete.astro:90-92`, `src/pages/services/[id]/delete.astro:149-151`).
- API tworzenia zawsze odpowiadają 302 (sukces i błąd), przenosząc komunikat w `?error=` lub kod w `?info=` (`src/pages/api/clients.ts:15-19,30-65`, `src/pages/api/vehicles.ts:16-20,30-73`, `src/pages/api/services.ts:16-20,30-72`). Allowlisty: 7 komunikatów błędów i 10 kodów info w `src/lib/records.ts:70-91`; normalizatory `records.ts:386-400`; każda strona docelowa ma własną listę dozwolonych kodów info.
- Schemat ma złożone FK właściciela z `on delete cascade`: `vehicles → clients(id, user_id)` (`supabase/migrations/20261215110307_clients_and_vehicles.sql:43-47`), `services → vehicles(id, user_id)` (`supabase/migrations/20261215142106_services_history.sql:13-17`), widoki `security_invoker` (`supabase/migrations/20261215213000_list_views_and_description_sort.sql:1-46`). `services` nie ma `client_id`, więc zmiana `vehicles.client_id` w ramach konta przenosi historię z autem.
- Istniejące testy: 20 plików Vitest (`src/**/*.test.ts`, `vitest.config.ts:13`) z mockami `@/lib/supabase` w testach route; 8 plików pgTAP (78 zaplanowanych asercji) z pokryciem RLS/kaskad/aktualizacji; `scripts/smoke.mjs` z jednym kontem i jednym cookie jarem (`scripts/smoke.mjs:7-9`). Brak testu pozytywnej zmiany właściciela auta w ramach konta i pełnych asercji pól po edycji w pgTAP (research §6).
- CI: `ci` job (lint/test/check/build) nie ma Dockera; `smoke` job startuje lokalny Supabase, eksportuje `API_URL`/`ANON_KEY`, robi `db reset`, pgTAP, sprawdza typy, buduje i uruchamia `preview` + smoke (`.github/workflows/ci.yml:36-71`). Brak eksportu service-role i brak testu HTTP z dwoma kontami.
- Ograniczenia: brak nowych zależności (integracja tylko `fetch`), zakaz logowania PII/sekretów, brak zmian schematu/RLS/`database.types.ts`, test-plan zabrania mockowania RLS/Supabase w testach izolacji oraz asercji komunikatów kopiowanych z implementacji.

## Desired End State

- Sześć stron `list`/`detail`/`new` zwraca 503 z widocznym polskim `role="alert"` przy błędzie odczytu DB, a 404/400/200 dla walidacji i normalnych ścieżek pozostają bez zmian; logika precedencji 404/503 jest testowana jednostkowo.
- pgTAP zawiera asercje: pozytywnej zmiany właściciela auta w ramach konta z zachowaniem usług i spójnych widoków, pełnych aktualizacji pól z nietkniętymi kolumnami oraz braku zapisu po odrzuconym UPDATE.
- Istnieje `scripts/http-integration.mjs` (`npm run test:http`): dwie realne sesje przez endpointy aplikacji, odczyt wierszy przez service-role REST, weryfikacja ryzyk #1, #5, #6 na prawdziwym lokalnym Supabase; uruchamiany w jobie `smoke` CI po smoke przy działającym preview.
- `context/foundation/test-plan.md` ma wypełniony cookbook dla Phase 1 i status wiersza Phase 1 `complete`; `AGENTS.md` wymienia polecenie `npm run test:http`.

## Key Discoveries

- Zero-row mapping działa dla prawdziwego PostgREST dopiero wtedy, gdy sterujemy dwoma sesjami z prawdziwym JWT; istniejące testy route mockują Supabase i nie dowodzą tego zachowania.
- `?error=` przenosi pełny polski komunikat (7 wartości allowlisty), a `?info=` krótki klucz (10 wartości); komunikaty błędów odczytuje tylko strony `new`, więc testy muszą śledzić przekierowanie do strony docelowej i sprawdzać wyrenderowany alert/info oraz stan wiersza w DB.
- Zmiana właściciela auta w HTTP to edycja `vehicles.client_id`; usługi wskazują tylko `vehicle_id`, więc historia zostaje przy aucie — trzeba to udowodnić zarówno w pgTAP, jak i w HTTP (widok nowego/starego klienta).
- Realny błąd DB → 500 da się wywołać przez HTTP bez mocków: tekst z dosłownym znakiem NUL (`%00`) przechodzi walidację długości/trim aplikacji, a PostgREST odrzuca go kodem `22P05`; `mapRecordError` mapuje to na `RECORD_SAVE_FAILED_MESSAGE`, a strony edycji ustawiają 500. Lokalnie potwierdzone na stacku Supabase; `vehicle_id`/`client_id` w tym teście pozostają poprawne, więc błąd jest naprawdę po stronie zapisu.
- Błędu odczytu dla 503 nie da się wywołać normalnym wejściem HTTP (filtr z NUL zwraca 200); 503 weryfikujemy testem jednostkowym helpera i mechanicznym zatrzymaniem kontenera PostgREST przy działającym GoTrue.
- Job `smoke` w CI działa na `ubuntu-latest` i trzyma preview w tle w tym samym kroku co smoke; uruchomienie `test:http` musi nastąpić w tym samym kroku, z env ze `supabase status -o env` (dodane `SERVICE_ROLE_KEY`), bez wpisywania klucza do `.env`/`.dev.vars`.
- `context/foundation/roadmap.md` nie zawiera elementu z `Change ID: testing-cross-account-data-integrity` (sprawdzone); roadmap pozostaje nietknięta.

## What We're NOT Doing

- Brak zmian schematu, migracji, polityk RLS i `src/lib/database.types.ts`.
- Brak nowych zależności npm (skrypt HTTP używa wbudowanego `fetch` i Node).
- Brak optimistic lockingu/wersjonowania — last-write-wins pozostaje świadomym non-goal (`change.md:18`).
- Brak zmian middleware/tras, by anonimowy `/api/clients/search` zwracał 401 albo by gałęzie `Supabase=null`/503 były osiągalne przez HTTP; te gałęzie pozostają w istniejących testach route z mockami. Bez drugiego serwera bez konfiguracji Supabase.
- Brak zmiany kolejności walidacji w `POST /clients/[id]/edit` i `POST /vehicles/[id]/edit`: błędny formularz z obcym ID nadal daje 400 (bez mutacji), poprawny daje 404.
- Brak zmian `scripts/smoke.mjs` i nie przenosimy jego helperów do wspólnego modułu (prod smoke `SMOKE_ANONYMOUS=1` zostaje nietknięty).
- Brak zmian częściowych ostrzeżeń na stronach edycji (`vehicleFailed` w `services/[id]/edit.astro`) oraz obsługi błędów na `/` i `/dashboard`; edit/delete GET już mają 503 i nie są przedmiotem tej zmiany.
- Brak testów przeglądarkowych/E2E, snapshotów wizualnych i live providerów AI/Groq; brak zmian `supabase/seed.sql` i brak pre-provisionowanych kont.
- Brak reguły „wskaźnik do test-planu w AGENTS.md” (to rollout Phase 4); aktualizujemy tylko listę komend w AGENTS.md.

## Implementation Approach

Najpierw domykamy kontrakt statusu 503 małym helperem i testem jednostkowym, żeby kolejne fazy mogły go weryfikować. Następnie uzupełniamy pgTAP o luki DB-level z research §6. Potem budujemy samodzielny skrypt HTTP z dwoma sesjami, service-role tylko do odczytu i wpięciem w job `smoke`; w kolejnych fazach dokładamy kroki #5 (trwałość zapisów, allowlisty, błędy widoczne) i #6 (zmiana właściciela z historią, dokładne pola, kaskady). Na końcu aktualizujemy cookbook test-planu i AGENTS.md oraz uruchamiamy pełny zestaw bramek.

## Critical Implementation Details

- **Izolacja stanu scenariuszy**: skrypt uruchamia kroki sekwencyjnie na jednej bazie. Każdy scenariusz modyfikujący/usuwający dane tworzy własne świeże rekordy przez HTTP (helpery `createClient`/`createVehicle`/`createService`); nie wolno używać rekordów współdzielonych z późniejszymi scenariuszami. E-maile kont są unikalne per przebieg (`Date.now()`), a CI przed testem robi `db reset`; lokalnie konta zostają w bazie do następnego resetu.
- **Wektor NUL dla 500**: `parseClientForm`/`parseVehicleForm`/`parseServiceFields` dopuszczają `"\u0000"` (długość 1, `trim()` go nie usuwa). Formularz `application/x-www-form-urlencoded` z `%00` trafia do PostgREST jako `\u0000` i zwraca błąd `22P05`; `mapRecordError` mapuje nieznany kod na `RECORD_SAVE_FAILED_MESSAGE`, więc strona edycji zwraca 500 z polskim alertem. Użyj tego wyłącznie jako kontrolowanego wektora błędu DB → 500, z asercją braku mutacji.
- **Kolejność 404 przed 503**: na stronach szczegółów i `services/new` najpierw `notFound` (404), dopiero potem `loadFailed` (503); na `clients/index` i `vehicles/index` błąd walidacji filtra (`filterBlocked`) daje 200 z alertem filtru, a nie 503. Nowy helper `resolvePageReadStatus` centralizuje tę precedencję.
- **`?error=` vs `?info=`**: błąd to pełny komunikat (allowlistowany przez `normalizeRecordErrorMessage` tylko na stronach `new`), info to klucz mapowany w `normalizeRecordInfoMessage` i dodatkowo zawężany listą na konkretnej stronie docelowej. Testy śledzą `Location`, sprawdzają obecność dozwolonego kodu/komunikatu i renderowaną treść po GET; nieznane wartości muszą być zignorowane i nie pojawiać się w HTML.
- **Preview w CI**: `npm run preview -- --port 4321 &` i smoke działają w jednym kroku CI; `test:http` dołączamy w tym samym kroku zaraz po smoke, po `source supabase.env`, przekazując `SUPABASE_URL="$API_URL"` i `SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"`. Klucz service-role nie trafia do `.env`/`.dev.vars`, bundla ani logów; skrypt wypisuje tylko nazwy kroków/statusy/identyfikatory scenariuszy.

---

## Phase 1: Kontrakt 503 dla błędów odczytu stron

### Overview

Ujednolicić odpowiedź stron list/detali/formularzy `new` na błąd odczytu DB: HTTP 503 z zachowanym polskim alertem, przy zachowaniu 404 dla nieistniejącego rekordu i 200 dla błędów walidacji filtrów/formularzy.

### Changes Required:

#### 1. Wspólny helper statusu odczytu strony

**File**: `src/lib/records.ts`

**Intent**: Skupić w jednym miejscu regułę „404 ma pierwszeństwo przed 503; brak błędu → brak ustawienia statusu”, aby sześć stron nie duplikowało warunków.

**Contract**: Wyeksportowana czysta funkcja `resolvePageReadStatus({ notFound, loadFailed }: { notFound: boolean; loadFailed: boolean }): 404 | 503 | undefined` — zwraca `404`, gdy `notFound`; w przeciwnym razie `503`, gdy `loadFailed`; inaczej `undefined`. Bez zmian istniejących stałych i funkcji.

#### 2. Testy jednostkowe helpera

**File**: `src/lib/records.test.ts`

**Intent**: Udowodnić precedencję 404 nad 503 i brak statusu w normalnym przypadku.

**Contract**: Przypadki: `{ notFound: true, loadFailed: true } → 404`, `{ notFound: true, loadFailed: false } → 404`, `{ notFound: false, loadFailed: true } → 503`, `{ notFound: false, loadFailed: false } → undefined`.

#### 3. Strony list z błędem odczytu

**File**: `src/pages/clients/index.astro`, `src/pages/vehicles/index.astro`

**Intent**: Zwracać 503, gdy zapytanie listy/licznika zwróciło błąd (`loadFailed`), a nie ukrywać go pod 200.

**Contract**: Po obliczeniu `loadFailed` ustaw `Astro.response.status = 503` (przez `resolvePageReadStatus({ notFound: false, loadFailed })`). `filterBlocked`/`filterError` (walidacja `?q`) pozostaje 200 z dotychczasowym alertem; render listy, info i sortowanie bez zmian.

#### 4. Strony szczegółów z błędem odczytu

**File**: `src/pages/clients/[id].astro`, `src/pages/vehicles/[id].astro`

**Intent**: Rozróżnić nieistniejący/cudzy rekord (404) od błędu odczytu (503), obejmując wszystkie odczyty strony.

**Contract**: Na `clients/[id]` status przez `resolvePageReadStatus({ notFound, loadFailed: clientFailed || vehiclesFailed })`; na `vehicles/[id]` przez `resolvePageReadStatus({ notFound, loadFailed: vehicleFailed || servicesFailed || ownerFailed })`. `notFound` pozostaje 404; render alertów i allowlisty `?info=` bez zmian.

#### 5. Strony `new` z błędem odczytu

**File**: `src/pages/vehicles/new.astro`, `src/pages/services/new.astro`

**Intent**: Zwracać 503, gdy nie udało się pobrać danych potrzebnych do formularza (lista klientów / auto), zachowując 404 dla brakującego auta i 302 dla braku `?vehicle`.

**Contract**: `vehicles/new.astro`: `loadFailed` → 503 (przez `resolvePageReadStatus({ notFound: false, loadFailed })`); błędy `?error=`/`?info=` bez zmiany. `services/new.astro`: status przez `resolvePageReadStatus({ notFound, loadFailed })` (404 dla braku auta, 503 dla błędu odczytu); brak/invalid `vehicle` nadal 302 `/vehicles`. Nie zmieniaj stron edycji/usuwania ani ostrzeżenia `vehicleFailed` na `services/[id]/edit.astro`.

### Success Criteria:

#### Automated Verification:

- Lint i typecheck przechodzą (`npx astro sync && npm run lint && npx astro check`)
- Testy jednostkowe przechodzą (`npm test`), w tym nowe przypadki `resolvePageReadStatus`
- Build SSR przechodzi (`npm run build` z placeholderami `GEMINI_API_KEY`/`GROQ_API_KEY`)

#### Manual Verification:

- Po zatrzymaniu kontenera PostgREST sześć stron list/detail/new zwraca 503 z polskim alertem, a po restarcie 200
- Nieznany UUID nadal daje 404, a błędny filtr listy nadal daje 200 z alertem walidacji

**Implementation Note**: Po zielonej weryfikacji automatycznej zatrzymaj się na potwierdzenie ręczne przed przejściem do kolejnej fazy.

---

## Phase 2: Niezmienniki danych w pgTAP

### Overview

Dopełnić istniejący zestaw `record_updates_test.sql` o brakujące niezmienniki DB dla ryzyka #6, bez duplikowania kaskad już sprawdzonych w `record_deletions_test.sql`.

### Changes Required:

#### 1. Asercje niezmienników aktualizacji

**File**: `supabase/tests/database/record_updates_test.sql`

**Intent**: Udowodnić na poziomie bazy, że zmiana właściciela auta w ramach konta zachowuje historię usług, edycje zapisują wszystkie pola bez nadpisywania pól technicznych, a odrzucony UPDATE nic nie zmienia.

**Contract**: Zwiększ `plan(N)` o liczbę nowych asercji i dodaj je na istniejących danych testowych:

- po aktualizacji klienta A sprawdź dodatkowo zapis `phone` i niezmienione `user_id`;
- wykonaj dodatkową aktualizację auta A (`cccccccc-...-0002`) przenoszącą je do innego klienta konta A (`aaaaaaaa-...-0001`) wraz ze zmianą `make`, `model`, `registration_number`; asertuj wszystkie pola, `user_id` bez zmian, usługę `eeeeeeee-...-0002` nadal przypiętą do tego auta z tym samym `vehicle_id`, `user_id`, datą i opisem oraz widoki `vehicles_with_owners`/`clients_with_counts` pokazujące nowego właściciela i przeliczone liczniki;
- próba UPDATE usługi z pustym/blank opisem kończy się `23514` (`throws_ok`), a kolejna asercja potwierdza niezmienione `description` i `service_date` wiersza;
- aktualizacja usługi A zapisuje datę i opis, a `vehicle_id`, `user_id` i druga usługa pozostają bez zmian.

Nie zmieniaj istniejących tytułów asercji; nie dodawaj migracji.

### Success Criteria:

#### Automated Verification:

- pgTAP przechodzi z nowymi asercjami (`npm run db:reset && npm run db:test` w WSL Docker)
- Generowanie typów nie zmienia `src/lib/database.types.ts` (`npm run db:types`)

**Implementation Note**: Po zielonej weryfikacji automatycznej zatrzymaj się na potwierdzenie przed przejściem do kolejnej fazy.

---

## Phase 3: Dwukontowy harness HTTP i ryzyko #1

### Overview

Zbudować samodzielny skrypt HTTP z dwoma realnymi sesjami i odczytem DB przez service-role REST, pokryć ryzyko #1 (cross-account 404/400 bez mutacji i wycieku, anonimowe 302, izolacja list/search/FK) i wpiąć go w job `smoke` CI.

### Changes Required:

#### 1. Skrypt integracyjny HTTP

**File**: `scripts/http-integration.mjs` (nowy plik)

**Intent**: Dependency-free test HTTP przeciwko zbudowanemu `preview` i prawdziwemu lokalnemu Supabase, z dwoma niezależnymi sesjami i bezpośrednim odczytem wierszy do weryfikacji braku mutacji.

**Contract**:

- Wejście: `BASE_URL` (default `http://localhost:4321`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Brak wymaganych zmiennych → komunikat błędu i kod wyjścia 1 przed jakimkolwiek żądaniem; nigdy nie wypisuj klucza, cookies ani pełnych treści żądań.
- Sesje: własny cookie jar per konto; rejestracja przez `POST /api/auth/signup` z unikalnym e-mailem (`http-it-<stamp>-a|b@example.com`), potem `POST /api/auth/signin` (jak w `scripts/smoke.mjs:267-299`); `fetch` z `redirect: "manual"` i `Origin: BASE_URL` dla POST.
- Odczyt DB: `GET {SUPABASE_URL}/rest/v1/<table>?select=...&...` z nagłówkami `apikey` i `Authorization: Bearer` z service-role; wyłącznie odczyty — wszystkie zapisy idą przez HTTP.
- Runner: zbiera kroki `PASS`/`FAIL` z czytelnym opisem i oczekiwanym statusem/lokalizacją, kończy kodem 1 przy dowolnym błędzie; zero zależności npm.
- Setup: konta A i B; sprawdzenie pustego konta A na `/clients` i `/vehicles` (200, empty-state, brak `role="alert"`); utworzenie przez HTTP danych B (klient, auto, usługa) i danych własnych A z unikalnymi tokenami; identyfikatory z `Location` i odczytu DB; `user_id` wierszy potwierdzone odczytem.
- Kroki ryzyka #1:
  - anonimowe GET-y `/clients`, `/vehicles`, stron szczegółów/edycji/usuwania B, `/api/clients/search?q=<token B>` oraz anonimowe POST-y edycji/usuwania/tworzenia (z `Origin`) → 302 `/auth/signin`, bez tokenów B w treści;
  - A na B: GET szczegółów/edycji/usuwania dla klienta, auta i usługi → 404; brak tokenów B w HTML;
  - A POST poprawnych formularzy edycji i usuwania B (klient, auto, usługa) → 404; pełne porównanie wierszy B przed/po (bez mutacji);
  - A POST błędnych formularzy edycji B: klient i auto → 400 (walidacja przed sprawdzeniem rekordu), usługa → 404; bez mutacji;
  - listy i `GET /api/clients/search` konta A (także z fragmentem nazwy/telefonu B) → brak danych B, JSON bez B; własne rekordy A widoczne;
  - A `POST /api/vehicles` z `client_id` B oraz `POST /api/services` z `vehicle_id` B → 302 z błędem, po przejściu na stronę formularza widoczny polski `role="alert"`, brak nowego wiersza w DB;
  - A edycja własnego auta z `client_id` B → 400 z polskim alertem, `client_id` i pozostałe pola auta bez zmian.

#### 2. Skrypt npm

**File**: `package.json`

**Intent**: Udostępnić standardowe polecenie uruchomienia integracji.

**Contract**: Dodaj `"test:http": "node scripts/http-integration.mjs"` w `scripts`.

#### 3. Wpięcie w CI

**File**: `.github/workflows/ci.yml`

**Intent**: Wykonać test integracyjny w jobie z lokalnym Supabase i preview, na push i PR do `master`, bez wystawiania klucza service-role poza job.

**Contract**: W kroku „Start local Supabase” rozszerz grep o `SERVICE_ROLE_KEY=` (`^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)= > supabase.env`). W kroku uruchamiającym preview+smoke dodaj po `npm run smoke`: `source supabase.env` oraz `BASE_URL=http://localhost:4321 SUPABASE_URL="$API_URL" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" npm run test:http` (w tym samym kroku, przy żywym preview). Nie zapisuj `SERVICE_ROLE_KEY` w `.env`/`.dev.vars` ani w sekretach deploy.

### Success Criteria:

#### Automated Verification:

- Statyczne bramki przechodzą (`npx astro sync && npm run lint && npm test && npx astro check && npm run build`)
- Brak wymaganych zmiennych env zatrzymuje skrypt z jasnym błędem bez wypisania sekretów (`node scripts/http-integration.mjs`)
- Dwukontowy skrypt HTTP przechodzi na lokalnym Supabase i preview (`npm run test:http`), kroki ryzyka #1 są PASS
- Smoke z zapisami nadal przechodzi na tym samym preview (`SMOKE_WRITE_STEPS=1 npm run smoke`)

#### Manual Verification:

- Job `smoke` w `.github/workflows/ci.yml` uruchamia smoke, a potem `test:http` w tym samym kroku przy działającym preview; `ci` i `deploy` pozostają bez zmian

**Implementation Note**: Po zielonej weryfikacji automatycznej zatrzymaj się na potwierdzenie ręczne przed przejściem do kolejnej fazy.

---

## Phase 4: Sygnalizacja błędów, allowlisty i trwałość zapisów (#5)

### Overview

Rozszerzyć skrypt HTTP o dowody, że udane zapisy istnieją w DB, kody info/error przechodzą przez allowlisty, a nieudane operacje dają widoczny polski błąd i właściwy status bez pozornego sukcesu.

### Changes Required:

#### 1. Kroki ryzyka #5 w skrypcie HTTP

**File**: `scripts/http-integration.mjs`

**Intent**: Zweryfikować pełny łańcuch HTTP → redirect/status → render strony → wiersz w DB dla sukcesów i porażek, z niezależnymi od implementacji oczekiwaniami komunikatów.

**Contract**:

- Sukcesy i allowlisty info: dla create/edit/delete klienta, auta i usługi asertuj status 302/303, `Location` z oczekiwanym kodem `info` (wszystkie 10: `created`, `client-created`, `vehicle-created`, `service-created`, `client-updated`, `vehicle-updated`, `service-updated`, `client-deleted`, `vehicle-deleted`, `service-deleted`), po GET na stronę docelową widoczny polski komunikat potwierdzenia i istnienie/zmianę wiersza w DB odczytaną service-role. Dla `client-created` użyj formularza `return=vehicle`.
- Odrzucenie nieznanych wartości: nieznany/wrong-page `info` oraz `error` nie renderują komunikatu i nie są odbijane w HTML; błędny filtr listy nadal daje 200 z alertem walidacji.
- Błędy tworzenia i edycji: błędny formularz create klienta/auta/usługi → 302 na stronę `new` z widocznym polskim `role="alert"` i brakiem nowego wiersza; duplikat tablicy rejestracyjnej (wariant z myślnikami/małymi literami) → 302 z komunikatem o duplikacie i brakiem nowego wiersza; przyszła data usługi → 302 z komunikatem o dacie i brakiem wiersza; błędne formularze edycji → 400 + polski alert + zachowane wpisane wartości w polach + niezmieniony wiersz DB.
- 500 przez realny błąd DB: edycja własnego klienta/auta/usługi z polem tekstowym zawierającym `%00` (przechodzi walidację aplikacji, PostgREST zwraca błąd) → 500 + polski alert `role="alert"` + niezmieniony wiersz DB.
- Search API: niepoprawne `q` (np. znak z listy zabronionej lub za długie) → 400 JSON i `Cache-Control: no-store`; poprawne `q` i zapytanie bez trafień → 200 JSON `{ clients: [...] }`/pusta lista, nie błąd; puste konto A na listach ma empty-state bez alertu.
- Komunikaty oczekiwane definiuj w skrypcie jako niezależne polskie frazy kontraktu (nie importuj stałych z `src/lib/records.ts`); weryfikuj `role="alert"`/blok info w HTML plus stan DB.
- Nie dodawaj kroków HTTP dla gałęzi `Supabase=null` i 401 — pozostają w istniejących testach route (`npm test`).

### Success Criteria:

#### Automated Verification:

- `npm test` przechodzi, w tym istniejące testy route dla gałęzi `Supabase=null` i 401
- Statyczne bramki przechodzą (`npx astro sync && npm run lint && npx astro check && npm run build`)
- Skrypt HTTP przechodzi na lokalnym Supabase i preview z krokami #5 (`npm run test:http`): 10 kodów `info`, odrzucenie nieznanych kodów, błędy 302/400/500 z polskim alertem i brakiem zapisu

#### Manual Verification:

- Wynik `npm run test:http` nie zawiera klucza service-role, cookies ani danych osobowych, a komunikaty są asertowane niezależnie od implementacji

**Implementation Note**: Po zielonej weryfikacji automatycznej zatrzymaj się na potwierdzenie ręczne przed przejściem do kolejnej fazy.

---

## Phase 5: Przepływy integralności danych (#6) i dokumentacja

### Overview

Dowieść przez HTTP, że zmiana właściciela auta przenosi historię usług, edycje zapisują dokładnie zgłoszone pola bez utraty historii, kaskady usuwają tylko właściwe poddrzewo (konto B nietknięte), a błędy walidacji nie zapisują zmian; uzupełnić cookbook test-planu.

### Changes Required:

#### 1. Kroki ryzyka #6 w skrypcie HTTP

**File**: `scripts/http-integration.mjs`

**Intent**: Połączyć przepływ HTTP z odczytem DB, żeby dowieść integralności danych po edycji i usuwaniu, nie poprzestając na statusie przekierowania.

**Contract**:

- Zmiana właściciela auta: świeży klient C1 i C2 konta A, auto pod C1 z dwiema usługami; snapshot wiersza auta i usług; `POST /vehicles/<id>/edit` z `client_id=C2` i nowymi polami → 303 `info=vehicle-updated`, po GET widoczny komunikat; DB: auto ma `client_id=C2`, wszystkie zgłoszone pola zapisane, `user_id` i `created_at` bez zmian, obie usługi mają te same `id`, `vehicle_id`, `user_id`, datę, opis i `created_at`; HTTP: strona auta pokazuje nowego właściciela i obie usługi, strona C2 wymienia auto, strona C1 już nie.
- Dokładne pola edycji: osobne edycje klienta (nazwa, telefon), auta (wszystkie cztery pola) i usługi (data, opis) — asertuj w DB zapis dokładnych wartości oraz niezmienione `user_id`, `created_at`, a dla usługi także `vehicle_id` i drugą usługę.
- Błąd walidacji przy zmianie właściciela: `POST /vehicles/<id>/edit` z `client_id=C2` i niepoprawnym polem → 400 z polskim alertem, w DB auto nadal C1 z niezmienionymi polami i usługami.
- Kaskady z nietkniętym kontem B (świeże dane per scenariusz, pełne snapshoty wierszy B przed/po):
  - usunięcie klienta A → 303 `/clients?info=client-deleted`; znikają klient, jego auta i usługi; usługa/auto innego klienta A zostają; wszystkie wiersze B identyczne;
  - usunięcie auta A → 303 z `info=vehicle-deleted`; znikają auto i jego usługi; inne auto i jego usługa oraz klient zostają; wiersze B identyczne;
  - usunięcie pojedynczej usługi A → 303 z `info=service-deleted`; znika tylko ta usługa, druga usługa i auto zostają; wiersze B identyczne.
- Wszystkie zapisy przez HTTP; service-role wyłącznie do odczytu.

#### 2. Cookbook i status test-planu

**File**: `context/foundation/test-plan.md`

**Intent**: Udokumentować wzorzec Phase 1 i zamknąć jej status po pełnej weryfikacji.

**Contract**: W §6.2 uzupełnij `Location` (`scripts/http-integration.mjs`), `Reference test` i `Run locally` (wymagania: lokalny Supabase, `preview` na 4321, `BASE_URL`/`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`), zachowując politykę mockowania; w §6.4 opisz wzorzec testu nowego endpointu (cudze ID → 404/400 bez mutacji, błąd → polski komunikat i status, weryfikacja wiersza w DB); w §6.5 opisz wzorzec pgTAP dla zmiany właściciela/edycji/no-write; w §6.6 dopisz 2–3 zdaniową notatkę. Zmień Status wiersza Phase 1 na `complete` po zieleni wszystkich bramek. Nie zmieniaj §1–§5 poza tym polem.

#### 3. Lista komend w AGENTS.md

**File**: `AGENTS.md`

**Intent**: Udostępnić przyszłym agentom faktyczne polecenie i wymagania uruchomienia nowego testu.

**Contract**: W sekcji `## Commands` dodaj wpis `npm run test:http` z wymaganiami (lokalny Supabase, zbudowany `preview`, env `BASE_URL`/`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`); nie dodawaj wskaźnika do test-planu (to rollout Phase 4).

### Success Criteria:

#### Automated Verification:

- Pełne bramki lokalne przechodzą (`npx astro sync && npm run lint && npm test && npx astro check && npm run build`)
- pgTAP i smoke z zapisami przechodzą (`npm run db:test` oraz `SMOKE_WRITE_STEPS=1 npm run smoke`)
- Skrypt HTTP przechodzi z krokami #6 (`npm run test:http`): zmiana właściciela z historią, dokładne pola, kaskady z nietkniętym kontem B
- `context/foundation/test-plan.md` nie zawiera „TBD — see §3 Phase 1” w §6.2/§6.4/§6.5, a wiersz Phase 1 ma Status `complete`

#### Manual Verification:

- Końcowy przegląd outputu `npm run test:http` i `npm run smoke`: brak wycieku sekretów/cookies/PII, nazwy kroków czytelnie mapują się na ryzyka #1/#5/#6

---

## Testing Strategy

### Unit Tests:

- `src/lib/records.test.ts`: precedencja `resolvePageReadStatus` (404/503/undefined).
- Istniejące testy route/unit (m.in. `record-routes.test.ts`, `service-routes.test.ts`, `client-search-route.test.ts`) pozostają zielone i pokrywają gałęzie nieosiągalne przez HTTP (`Supabase=null`, 401).

### Integration Tests:

- `scripts/http-integration.mjs` na prawdziwym lokalnym Supabase i zbudowanym `preview`: dwie sesje, service-role REST tylko do odczytu DB, weryfikacja ryzyk #1, #5, #6. Wszystkie zapisy przez HTTP; każdy scenariusz niszczący tworzy własne rekordy.

### Manual Testing Steps:

1. Z lokalnym Supabase i preview zatrzymaj tylko kontener PostgREST w WSL Docker i sprawdź 503 + polski alert na `/clients`, `/vehicles`, `/clients/<id>`, `/vehicles/<id>`, `/vehicles/new`, `/services/new`; zrestartuj kontener i potwierdź 200.
2. Po pełnym przebiegu przejrzyj log `npm run test:http` i `npm run smoke`: brak klucza service-role, cookies i danych osobowych.

## Performance Considerations

- Nowy skrypt wykonuje kilkadziesiąt żądań HTTP + odczyty REST na lokalnym stacku i rejestruje 2 konta per przebieg (limit `sign_in_sign_ups = 30/5 min` per IP nie jest zagrożony); czas należy utrzymać w minutach, bez zależności zewnętrznych.
- `test:http` działa w jobie `smoke` po smoke; nie dotyka joba `ci` ani deployu.

## Migration Notes

- Brak migracji i zmian schematu/RLS; `src/lib/database.types.ts` pozostaje bez zmian.
- Lokalne bazy mogą gromadzić konta testowe między przebiegami (unikalne e-maile zapobiegają kolizjom); CI wykonuje `supabase db reset --yes` przed pgTAP i smoke.

## References

- Research: `context/changes/testing-cross-account-data-integrity/research.md`
- Test plan: `context/foundation/test-plan.md` (§2 ryzyka #1/#5/#6, §3 Phase 1, §5 gates, §6.2/§6.4/§6.5)
- Zmiana: `context/changes/testing-cross-account-data-integrity/change.md`
- Istniejący harness: `scripts/smoke.mjs:4-9,54-99,267-299,999-1040`; CI: `.github/workflows/ci.yml:45-71`
- Strony i helpery: `src/lib/records.ts:70-91,386-400`, `src/pages/clients/index.astro:115,211-214`, `src/pages/vehicles/index.astro:125,214-217`, `src/pages/clients/[id].astro:156-167,235-250`, `src/pages/vehicles/[id].astro:269-279,316-330,373-379`, `src/pages/vehicles/new.astro:36,62-65`, `src/pages/services/new.astro:61,87-91,117-120`
- Migracje i widoki: `supabase/migrations/20261215110307_clients_and_vehicles.sql:1-76`, `supabase/migrations/20261215142106_services_history.sql:1-40`, `supabase/migrations/20261215213000_list_views_and_description_sort.sql:1-46`
- Testy DB: `supabase/tests/database/record_updates_test.sql:1-157`, `record_deletions_test.sql:1-151`, `list_views_test.sql:1-65`
- Decyzje historyczne: `context/archive/2026-12-12-owner-scoped-data-baseline/plan.md:38,329`, `context/archive/2026-12-15-record-correction/plan.md:40-41,55-57`, `context/archive/2026-12-16-record-removal/plan.md:26-28,51,55-58`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Kontrakt 503 dla błędów odczytu stron

#### Automated

- [x] 1.1 Lint i typecheck przechodzą (`npx astro sync && npm run lint && npx astro check`) — cdd261f
- [x] 1.2 Testy jednostkowe przechodzą (`npm test`), w tym nowe przypadki `resolvePageReadStatus` — cdd261f
- [x] 1.3 Build SSR przechodzi (`npm run build` z placeholderami `GEMINI_API_KEY`/`GROQ_API_KEY`) — cdd261f

#### Manual

- [x] 1.4 Po zatrzymaniu kontenera PostgREST sześć stron list/detail/new zwraca 503 z polskim alertem, a po restarcie 200 — cdd261f
- [x] 1.5 Nieznany UUID nadal daje 404, a błędny filtr listy nadal daje 200 z alertem walidacji — cdd261f

### Phase 2: Niezmienniki danych w pgTAP

#### Automated

- [x] 2.1 pgTAP przechodzi z nowymi asercjami (`npm run db:reset && npm run db:test` w WSL Docker) — d3c8ac6
- [x] 2.2 Generowanie typów nie zmienia `src/lib/database.types.ts` (`npm run db:types`) — d3c8ac6

### Phase 3: Dwukontowy harness HTTP i ryzyko #1

#### Automated

- [x] 3.1 Statyczne bramki przechodzą (`npx astro sync && npm run lint && npm test && npx astro check && npm run build`) — 9cff485
- [x] 3.2 Brak wymaganych zmiennych env zatrzymuje skrypt z jasnym błędem bez wypisania sekretów (`node scripts/http-integration.mjs`) — 9cff485
- [x] 3.3 Dwukontowy skrypt HTTP przechodzi na lokalnym Supabase i preview (`npm run test:http`), kroki ryzyka #1 są PASS — 9cff485
- [x] 3.4 Smoke z zapisami nadal przechodzi na tym samym preview (`SMOKE_WRITE_STEPS=1 npm run smoke`) — 9cff485

#### Manual

- [x] 3.5 Job `smoke` w `.github/workflows/ci.yml` uruchamia smoke, a potem `test:http` w tym samym kroku przy działającym preview; `ci` i `deploy` pozostają bez zmian — 9cff485

### Phase 4: Sygnalizacja błędów, allowlisty i trwałość zapisów (#5)

#### Automated

- [x] 4.1 `npm test` przechodzi, w tym istniejące testy route dla gałęzi `Supabase=null` i 401 — eb3cae6
- [x] 4.2 Statyczne bramki przechodzą (`npx astro sync && npm run lint && npx astro check && npm run build`) — eb3cae6
- [x] 4.3 Skrypt HTTP przechodzi na lokalnym Supabase i preview z krokami #5 (`npm run test:http`): 10 kodów `info`, odrzucenie nieznanych kodów, błędy 302/400/500 z polskim alertem i brakiem zapisu — eb3cae6

#### Manual

- [x] 4.4 Wynik `npm run test:http` nie zawiera klucza service-role, cookies ani danych osobowych, a komunikaty są asertowane niezależnie od implementacji — eb3cae6

### Phase 5: Przepływy integralności danych (#6) i dokumentacja

#### Automated

- [x] 5.1 Pełne bramki lokalne przechodzą (`npx astro sync && npm run lint && npm test && npx astro check && npm run build`) — a620cd0
- [x] 5.2 pgTAP i smoke z zapisami przechodzą (`npm run db:test` oraz `SMOKE_WRITE_STEPS=1 npm run smoke`) — a620cd0
- [x] 5.3 Skrypt HTTP przechodzi z krokami #6 (`npm run test:http`): zmiana właściciela z historią, dokładne pola, kaskady z nietkniętym kontem B — a620cd0
- [x] 5.4 `context/foundation/test-plan.md` nie zawiera „TBD — see §3 Phase 1” w §6.2/§6.4/§6.5, a wiersz Phase 1 ma Status `complete` — a620cd0

#### Manual

- [x] 5.5 Końcowy przegląd outputu `npm run test:http` i `npm run smoke`: brak wycieku sekretów/cookies/PII, nazwy kroków czytelnie mapują się na ryzyka #1/#5/#6 — a620cd0
