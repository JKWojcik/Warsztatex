# Zapis usługi i lista usług auta (S-03) — plan implementacji

## Overview

S-03 z roadmapy dodaje korpus historii usług: właściciel zapisuje wykonaną usługę (notatka + data wykonania) dla wybranego auta i przegląda usługi tego auta na nowej stronie auta, z filtrem tekstowym i zakresem dat. Zakres obejmuje wyłącznie zapis i przeglądanie — edycja i usuwanie należą do S-05/S-06, a wyszukiwanie AI i oś czasu do S-04/S-07. Bez tej encji nie da się oprzeć wyszukiwania AI na zapisanej historii (FR-005, FR-006; PRD `context/foundation/prd.md:77-90`).

## Current State Analysis

- Wzorzec S-02 jest kompletny: szablon tabeli właścicielskiej (`supabase/migrations/README.md:21-53`), composite FK dla tabel powiązanych (`:64-79`), guard pgTAP automatycznie audytujący każdą nową tabelę `public` (`supabase/tests/database/rls_guard_test.sql`), czysty moduł walidacji i komunikatów (`src/lib/records.ts:1-134`), trasy `POST` z `withOperation` i redirectami `?error=` (`src/pages/api/clients.ts:12-66`, `src/pages/api/vehicles.ts:13-74`), strony SSR i prefiksowa ochrona tras (`src/middleware.ts:12`).
- Tabela `services` nie istnieje: `src/lib/database.types.ts:8-42` zawiera wyłącznie `clients` i `vehicles`, a migracja `supabase/migrations/20261215110307_clients_and_vehicles.sql` tworzy tylko te dwie tabele.
- `vehicles` nie ma `unique (id, user_id)`. Composite FK wymagany przez szablon (`supabase/migrations/README.md:64-79`) wymaga tego ograniczenia na rodzicu, więc nowa migracja musi je dodać przed utworzeniem FK usługi → auto. Nazwa `vehicles_id_user_id_key` nie koliduje z istniejącymi ograniczeniami (`...clients_and_vehicles.sql:43-57`).
- Brak strony auta: strona klienta listuje auta płasko (`src/pages/clients/[id].astro:153-168`), a `/api/vehicles` przekierowuje na stronę klienta (`src/pages/api/vehicles.ts:73`). Smoke nie potrafi dziś poznać UUID auta (`scripts/smoke.mjs:243-251`), więc zmiana redirectu po zapisie auta jest potrzebna także do weryfikacji usług.
- Opis usługi to notatka zawierająca dane klienta — obowiązuje reguła logowania wyłącznie `errorCode` (`src/lib/records.ts:96-104`, `AGENTS.md` reguła PII) i test braku PII wzorowany na `src/lib/record-routes.test.ts:148-167`.
- Middleware chroni prefiksy przez `startsWith` (`src/middleware.ts:81-87`); nowe trasy wymagają dopisania `/services` i `/api/services`, a prefiks `/vehicles` obejmie automatycznie `/vehicles/[id]`.
- CI uruchamia lokalny Supabase, `db reset`, `db test` i kontrolę świeżości typów (`.github/workflows/ci.yml:52-59`), a smoke zapisuje dane tylko przy `SMOKE_WRITE_STEPS=1` (`ci.yml:61-67`, `scripts/smoke.mjs:5`).
- PRD: FR-005 (usługa z datą dla wybranego auta) i FR-006 (przeglądanie usług) — `context/foundation/prd.md:79-85`; guardrails o braku cichych błędów i trwałości wpisów — `:40-45`; interfejs po polsku — `:105`; roadmapa S-03 — `context/foundation/roadmap.md:120-130`.
- Lekcje projektu (`context/foundation/lessons.md`): rozmowa po polsku, WSL Docker do testów bazy, mechaniczne weryfikacje po stronie agenta, review przed pushem.

## Desired End State

Zalogowany właściciel otwiera stronę auta (`/vehicles/[id]`) z listy aut lub ze strony klienta. Widzi dane auta, właściciela, listę usług od najnowszej daty oraz filtr (tekst w opisie, zakres dat). Kliknięcie „Dodaj usługę” prowadzi do formularza z preselekcją auta, polem daty (domyślnie dziś, nie później niż dziś wg czasu polskiego) i wymaganym opisem; po zapisie wraca na stronę auta z polskim komunikatem potwierdzenia. Filtr zawęża listę po fragmencie opisu (bez wielkości liter) i zakresie dat jednocześnie, a niepoprawne parametry pokazują polski komunikat zamiast cichego filtrowania. Auto bez usług i filtr bez wyników mają osobne puste stany. Wszystkie dane są izolowane przez RLS, logi nie zawierają opisów ani innych PII, testy jednostkowe, pgTAP, lint, typecheck, build i smoke przechodzą, a typy z bazy są zacommitowane.

### Key Discoveries:

- Szablon migracji wprost opisuje wzorzec tabeli powiązanej z composite FK (`supabase/migrations/README.md:64-79`), więc usługi nie wymyślają nowego modelu izolacji — tylko dodają brakujące `unique (id, user_id)` na `vehicles`.
- Guard RLS wymaga dokładnie czterech polityk `to authenticated`, pojedynczego FK `user_id → auth.users ... on delete cascade` i pojedynczego indeksu na `user_id` (`supabase/tests/database/rls_guard_test.sql:5-129`); nowa tabela przechodzi go bez modyfikacji guarda.
- Zmiana redirectu `/api/vehicles` na `/vehicles/<id>` dotyka kontraktu S-02: test trasy (`src/lib/record-routes.test.ts:409-439`), smoke (`scripts/smoke.mjs:242-251`) i README muszą zostać zaktualizowane w tym samym planie.
- `ilike` w PostgREST traktuje `%` i `_` jako wildcardy; dla semantyki „fragmentu opisu” trzeba je eskejpować (`escapeLikePattern`), inaczej filtr zachowuje się inaczej niż deklaruje UI.
- Data „dziś” musi być liczona w `Europe/Warsaw` (obiekt `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" })`), a nie w UTC — inaczej wieczorne wpisy są fałszywie odrzucane; walidacja daty w bazie nie może używać `current_date` w CHECK, więc ograniczenie przyszłości jest wyłącznie aplikacyjne.
- `createClient` może zwrócić `null` (`src/lib/supabase.ts`); każda nowa strona i trasa musi obsłużyć ten wariant, zanim dotknie `.from()`.

## What We're NOT Doing

- Nie dodajemy edycji ani usuwania usług — to zakres S-05/S-06; kaskada w bazie powstaje tylko na przyszłość.
- Nie dodajemy osi czasu, grupowania, sortowania konfigurowalnego ani wyszukiwania AI/semantycznego — to S-07/S-04.
- Nie dodajemy globalnej strony `/services`, liczników usług na listach aut ani w panelu.
- Nie dodajemy pól tytułu, typu usługi, przebiegu, kosztu ani załączników — wpis to opis + data.
- Nie dodajemy infinite scrolla; listy klientów/aut i historia usług mają paginację po 25 wpisów, filtry i sortowanie opisane w Phase 5 (addendum po pierwotnym zakresie S-03).
- Nie dodajemy nowych wysp React, zależności ani bibliotek UI; formularze i filtr są serwerowe, z natywną walidacją HTML.
- Nie zmieniamy przepływu auth, kontraktu observability, `wrangler.jsonc`, konfiguracji Supabase, joba `deploy` ani seeda.
- Nie dodajemy automatycznych migracji produkcyjnych; produkcja pozostaje ręczna (`supabase link` + `supabase db push`).

## Implementation Approach

Najpierw powstaje model danych i dowód izolacji: addytywna migracja dodaje `unique (id, user_id)` na `vehicles` oraz tabelę `services` z composite FK, indeksami, RLS i czterema politykami; pgTAP dowodzi izolacji, blokady cudzego auta, kaskad i ograniczeń opisu; typy są regenerowane. Druga faza rozszerza czysty moduł `records.ts` o komunikaty, walidację formularza usługi (data w `Europe/Warsaw`), parser filtra i eskejpowanie wzorca LIKE, dodaje trasę `POST /api/services`, przełącza redirect `/api/vehicles` na stronę auta i obejmuje `/api/services` ochroną middleware — wszystko z testami jednostkowymi. Trzecia faza buduje serwerowe ekrany: stronę auta z listą, filtrem i stanami, formularz dodawania usługi oraz linki ze strony klienta i listy aut; middleware dostaje prefiks `/services`. Czwarta faza rozszerza smoke o UUID auta, zapis usługi i filtr, aktualizuje README/AGENTS i uruchamia pełny zestaw kontroli.

## Critical Implementation Details

- **Walidacja daty tylko w aplikacji** — kolumna `service_date` jest typu `date not null`, ale ograniczenie „nie później niż dziś” egzekwuje parser przy pomocy daty warszawskiej. CHECK z `current_date` byłby niestabilny i łamałby pgTAP przy fixture z datami; nie dodawaj go.
- **Eskejpowanie wzorca filtra** — `escapeLikePattern` musi eskejpować backslash jako pierwszy, potem `%` i `_`; inaczej użytkownik wpisujący `%` dostaje „wszystko pasuje”, a `_` staje się wildcardem. Wzór: `value.replace(/[\\%_]/g, "\\$&")`.
- **Zmiana redirectu auta jest częścią planu** — `/api/vehicles` zacznie przekierowywać na `/vehicles/<id>?info=vehicle-created`; bez aktualizacji testu trasy, smoke i README S-02 zgłosi regresję. Nie zostawiaj dwóch różnych zachowań.
- **Composite FK wymaga kolejności** — najpierw `alter table public.vehicles add constraint vehicles_id_user_id_key unique (id, user_id)`, potem `create table public.services ... foreign key (vehicle_id, user_id) references public.vehicles (id, user_id)`; odwrotna kolejność wywali migrację.
- **PII w opisie usługi** — opis może zawierać nazwiska, telefony i inne dane klienta. W logach wyłącznie nazwa operacji i `errorCode`/`errorStatus`; nigdy `message`, `details`, `hint`, `serializeError` ani wartości formularza.
- **Niepoprawny filtr nie może udawać pustej historii** — przy błędnych parametrach `q/from/to` strona pokazuje polski alert i renderuje listę bez filtra; osobny stan „brak usług spełniających filtr” występuje tylko dla poprawnych parametrów.

## Phase 1: Model danych i izolacja

### Overview

Ta faza tworzy trwały model usług wraz z pełną izolacją per konto i wykonywalnym dowodem, że konta nie widzą swoich usług, nie mogą dodać usługi do cudzego auta i że kaskady działają. Po jej zakończeniu baza jest gotowa do zapisów, a typowany klient Supabase zna tabelę `services`.

### Changes Required:

#### 1. Migracja usług i ograniczenia auta

**File**: `supabase/migrations/<timestamp>_services_history.sql` (wygenerowany przez `npx supabase migration new services_history`)

**Intent**: Dodać tabelę usług według szablonu właścicielskiego oraz brakujące ograniczenie na `vehicles`, żeby composite FK gwarantował, że usługa zawsze należy do auta tego samego konta.

**Contract**: Migracja jest addytywna i forward-only; nie zmienia istniejącej migracji ani seeda. Kolejność: najpierw ograniczenie na `vehicles`, potem tabela i polityki:

```sql
alter table public.vehicles
  add constraint vehicles_id_user_id_key unique (id, user_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vehicle_id uuid not null,
  service_date date not null,
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.services
  add constraint services_vehicle_owner_fkey
  foreign key (vehicle_id, user_id)
  references public.vehicles (id, user_id)
  on delete cascade;

create index services_user_id_idx on public.services (user_id);
create index services_vehicle_id_idx on public.services (vehicle_id);
```

RLS: `alter table public.services enable row level security` oraz cztery polityki `services_select_own`, `services_insert_own`, `services_update_own`, `services_delete_own` — dokładnie według szablonu (`supabase/migrations/README.md:35-52`), `to authenticated`, predykat `(select auth.uid()) = user_id`; `insert`/`update` z `with check`.

#### 2. Testy pgTAP izolacji, ograniczeń i kaskad

**File**: `supabase/tests/database/services_test.sql` (nowy)

**Intent**: Udowodnić warunek ochronny PRD na nowej tabeli: konta są odizolowane, cudze auto jest nieosiągalne, opis ma ograniczenia, a kaskady usuwają właściwe wpisy.

**Contract**: Plik otwiera `begin`, deklaruje `plan(11)` i kończy `finish(); rollback`. Fixture wzorowany na `supabase/tests/database/clients_vehicles_test.sql:5-20`: użytkownicy A/B, klienci A1/B1, auta A1/A2 (konto A) i B1 (konto B), usługi: dwie dla auta A1, jedna dla auta A2, jedna dla auta B1. Asercje jako `authenticated` z `set local request.jwt.claims` (`clients_vehicles_test.sql:22-23`), kasowania jako superuser po `reset role`. Zakres jedenastu asercji:

1. A widzi wyłącznie swoje usługi (dokładne `id` posortowane).
2. B widzi wyłącznie swoją usługę.
3. A nie dodaje usługi do auta B → `23503`.
4. A nie wstawia usługi z jawnym `user_id` B → `42501`.
5. Insert bez `user_id` przyjmuje tożsamość A.
6. Pusty opis (spacje) jest odrzucany → `23514`.
7. Opis dłuższy niż 2000 znaków jest odrzucany → `23514`.
8. Ten sam opis i data u innego konta są dozwolone.
9. Usunięcie auta A1 kaskaduje jego usługi, a usługi auta A2 i B zostają.
10. Usunięcie użytkownika B kaskaduje jego usługi.
11. Anon nie widzi żadnych usług.

`rls_guard_test.sql` nie wymaga zmian; jeśli guard zgłosi naruszenie nowej tabeli, popraw migrację, nie guard.

#### 3. Regeneracja typów bazy

**File**: `src/lib/database.types.ts`

**Intent**: Dostarczyć commitowany artefakt z typami `services`, na których oprą się trasa API i strony.

**Contract**: Plik powstaje wyłącznie przez `npm run db:reset`, a następnie `npm run db:types`; zawiera `Row`/`Insert`/`Update` dla `services` i relację composite FK do `vehicles`. Nie edytuj ręcznie; drugie uruchomienie nie może zostawić diffu.

### Success Criteria:

#### Automated Verification:

- Migracja i seed aplikują się od zera bez błędów: `npm run db:reset`.
- Testy pgTAP przechodzą, w tym nowy plik i guard: `npm run db:test`.
- Typy są świeże i idempotentne: `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.

#### Manual Verification:

- Migracja zawiera `vehicles_id_user_id_key`, tabelę `services` z `user_id`, composite FK do `vehicles`, dwa indeksy, RLS i cztery polityki; ograniczenia opisu są zgodne z planem.
- Wyjście `pg_prove` kończy się `Result: PASS`, testy działają w transakcji z rollbackiem i nie zostawiają danych.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że model danych i scenariusze izolacji są zgodne z oczekiwaniami, przed przejściem do API.

---

## Phase 2: API zapisu i filtra

### Overview

Ta faza dodaje jedyną ścieżkę zapisu usługi oraz czystą logikę filtra: walidację formularza z datą warszawską, komunikaty, mapowanie błędów, eskejpowanie wzorca LIKE, trasę `POST /api/services`, zmianę redirectu auta i ochronę tras API. Po jej zakończeniu zapis i filtr są w pełni testowalne niezależnie od UI.

### Changes Required:

#### 1. Rozszerzenie modułu walidacji i komunikatów

**File**: `src/lib/records.ts`

**Intent**: Dodać komunikaty, parser formularza usługi (z datą), parser filtra i pomocniki daty/wzorca do istniejącego czystego modułu, żeby trasa i strony nie duplikowały logiki ani tekstów.

**Contract**: Nowe eksporty:

- `SERVICE_DATE_INVALID_MESSAGE = "Podaj poprawną datę wykonania usługi (nie późniejszą niż dziś)."`
- `VEHICLE_NOT_FOUND_MESSAGE = "Nie znaleziono wybranego auta. Odśwież stronę i spróbuj ponownie."`
- `SERVICE_CREATED_MESSAGE = "Usługa została zapisana."`
- `SERVICE_FILTER_INVALID_MESSAGE = "Nieprawidłowy filtr listy usług. Sprawdź daty i spróbuj ponownie."`
- `interface ServiceFormValues { vehicleId: string; serviceDate: string; description: string }`
- `interface ServiceFilterValues { q: string; from: string; to: string }`
- `parseServiceForm(form: FormData, today?: string): ParseFormResult<ServiceFormValues>` — przycina pola; wymaga UUID auta; `service_date` musi być poprawną datą kalendarzową w formacie `YYYY-MM-DD` i nie późniejszą niż `today` (domyślnie `currentDateInEuropeWarsaw()`); opis 1–2000 znaków po przycięciu. Brak/zły UUID lub opis → `RECORD_INVALID_FORM_MESSAGE`; zła, nieistniejąca lub przyszła data → `SERVICE_DATE_INVALID_MESSAGE`.
- `parseServiceFilter(params: URLSearchParams): ParseFormResult<ServiceFilterValues>` — `q` przycięte, maks. 100 znaków (dłuższe → błąd), `from`/`to` puste albo poprawne daty `YYYY-MM-DD`, a gdy oba podane, `from <= to`; naruszenie → `SERVICE_FILTER_INVALID_MESSAGE`.
- `currentDateInEuropeWarsaw(): string` — bieżąca data `YYYY-MM-DD` w `Europe/Warsaw`; implementacja przez `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date())`.
- `formatServiceDate(isoDate: string): string` — data do wyświetlenia po polsku (`dd.MM.yyyy`), liczona na `Date.UTC` i formatowana z `timeZone: "UTC"`, żeby uniknąć przesunięcia dnia.
- `escapeLikePattern(value: string): string` — eskejpuje `\`, `%`, `_` dla `ilike`; wzór `value.replace(/[\\%_]/g, "\\$&")`.
- `mapRecordError(error, context)` — union rozszerzony o `"service"`; dla usług `23503`/`42501` → `VEHICLE_NOT_FOUND_MESSAGE`, pozostałe → `RECORD_SAVE_FAILED_MESSAGE`; zachowaj dotychczasowe mapowania dla `"client"` i `"vehicle"`.
- Allowlisty: `normalizeRecordErrorMessage` przyjmuje dodatkowo `SERVICE_DATE_INVALID_MESSAGE` i `VEHICLE_NOT_FOUND_MESSAGE`; `normalizeRecordInfoMessage` mapuje `"service-created"` → `SERVICE_CREATED_MESSAGE`.

Walidacja daty kalendarzowej musi odrzucać np. `2026-02-30`: po dopasowaniu `^\d{4}-\d{2}-\d{2}$` zbuduj `new Date(\`${value}T00:00:00Z\`)` i porównaj `toISOString().slice(0, 10) === value`. Parser nie może importować Astro ani Supabase i nie może logować wartości pól.

#### 2. Trasa tworzenia usługi

**File**: `src/pages/api/services.ts` (nowy)

**Intent**: Przyjąć formularz usługi, zapisać go w imieniu zalogowanego właściciela i przekierować na stronę auta z komunikatem sukcesu, zachowując konwencje observability i brak PII w logach.

**Contract**: `POST` działa w `withOperation(logger, { name: "records.service.create" }, ...)`. Kolejność: `context.locals.user` (brak → `/auth/signin`), `formData()` w `try/catch`, `parseServiceForm` z domyślną datą warszawską, `createClient` (brak → warn `records.unavailable` i redirect z `RECORDS_NOT_CONFIGURED_MESSAGE`). Redirect błędów trafia do `/services/new?vehicle=<id>&error=<message>`, gdy z formularza da się odczytać poprawny UUID auta; inaczej `/services/new?error=<message>` — zachowaj auto na każdym błędzie (lekcja z review S-02). Sukces: insert `{ vehicle_id, service_date, description }` do `services` z `.select("vehicle_id").single()` i redirect `/vehicles/<vehicle_id>?info=service-created`. Błąd bazy: zdarzenie `records.service_failed` z `operation` i wyłącznie `errorCode`; `23503`/`42501` loguj jako `warn` (oczekiwane odrzucenie), pozostałe jako `error`; redirect z `mapRecordError(error, "service")`. Nie loguj opisu, daty ani identyfikatorów innych niż w standardowym kontekście.

#### 3. Zmiana redirectu po zapisie auta

**File**: `src/pages/api/vehicles.ts`

**Intent**: Skierować właściciela po zapisie auta na stronę auta, gdzie od razu może dodać usługę; strona auta staje się celem pętli auto → usługa.

**Contract**: Insert auta wybiera `.select("id").single()` zamiast `client_id` i przekierowuje na `/vehicles/<id>?info=vehicle-created`. Guard użytkownika, walidacja, zachowanie `client=<id>` w redirectach błędów i logowanie bez PII pozostają bez zmian.

#### 4. Ochrona trasy API w middleware

**File**: `src/middleware.ts`

**Intent**: Objąć nową trasę API regułą dla zalogowanych, zanim dotknie bazy.

**Contract**: Dodaj `"/api/services"` do `PROTECTED_ROUTES`; nie zmieniaj `AUTH_ROUTE_PREFIX`, `completeRequest` ani kolejności sprawdzeń. Prefiks `/services` dojdzie w fazie 3.

#### 5. Testy jednostkowe walidacji, filtra i tras

**Files**: `src/lib/records.test.ts`, `src/lib/service-routes.test.ts` (nowy), `src/lib/record-routes.test.ts`, `src/middleware.test.ts`

**Intent**: Zabezpieczyć kontrakt zapisu i filtra: poprawność parsowania daty i opisu, semantykę filtra, mapowanie błędów, redirecty, brak PII i ochronę tras.

**Contract**:

- `records.test.ts`: nowe komunikaty; `parseServiceForm` — przycinanie, limity 1/2000, zły UUID, zła data (`2026-02-30`, `15.12.2026`), data przyszła odrzucona przy wstrzykniętym `today`, data dzisiejsza i przeszła akceptowane; `parseServiceFilter` — puste parametry, przycinanie `q`, `q` > 100 znaków, `from > to`, niepoprawne daty, poprawny zakres; `escapeLikePattern` dla `%`, `_`, `\`; `formatServiceDate`; `currentDateInEuropeWarsaw` z zamrożonym czasem (np. `2026-12-15T23:30:00Z` → `2026-12-16`) i przywróceniem zegara; `mapRecordError` dla kontekstu `service`; allowlisty nowych komunikatów i `service-created`.
- `service-routes.test.ts`: wzorzec z `src/lib/record-routes.test.ts:48-167` (fałszywy `redirect`, realny logger, przechwycone `console`, stub `.from().insert().select().single()`); pokrywa: brak użytkownika → `/auth/signin`, zły formularz (z zachowaniem `vehicle` i bez), brak Supabase, sukces (payload bez `user_id`, kolumny `vehicle_id`, redirect na stronę auta), `23503`/`42501` → komunikat o braku auta i log `warn`, nieznany kod → komunikat zapisu i log `error`, brak PII (opis, nazwa klienta, marka, numer rejestracyjny, `"description"`).
- `record-routes.test.ts`: test sukcesu auta oczekuje `.select("id")`, danych `{ id: VEHICLE_ID }` i redirectu `/vehicles/<id>?info=vehicle-created`; pozostałe przypadki bez zmian.
- `middleware.test.ts`: dodaj `"/api/services"` do listy anonimowych POST-ów i przepuszczania zalogowanych.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.

#### Manual Verification:

- Przejście API pokrywa niepoprawny formularz, przyszłą datę, cudze auto i sukces; każdy przypadek kończy się polskim komunikatem i poprawnym redirectem z zachowanym autem.
- Logi żądania nie zawierają opisu usługi, nazwiska, telefonu, marki, modelu ani numeru rejestracyjnego; zawierają tylko nazwę operacji, kody błędów i standardowy kontekst, a odpowiedzi zachowują `X-Request-Id` i `Server-Timing`.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że kontrakt zapisu i komunikaty są akceptowalne, przed budową ekranów.

---

## Phase 3: Ekrany produktu

### Overview

Ta faza zamienia API w widoczną pętlę produktu: strona auta pokazuje historię i filtr, formularz dodaje usługi z preselekcją auta, a lista aut i strona klienta prowadzą do strony auta. Wszystkie strony są serwerowe, po polsku i bez nowych wysp React.

### Changes Required:

#### 1. Strona auta z historią usług i filtrem

**File**: `src/pages/vehicles/[id].astro` (nowy)

**Intent**: Dać właścicielowi jedno miejsce z danymi auta, jego usługami od najnowszej i filtrem tekstowo-datowym, a także punkt startowy dodawania usługi.

**Contract**: `Astro.params.id` walidowany przez `isUuid` (niepoprawny → 404 bez zapytania). Po guardach `user`/`createClient`, w `Promise.all` i `withOperation`: auto `select("id, make, model, registration_number, client_id").eq("id", id).maybeSingle()` (`records.vehicle.view`) oraz usługi `select("id, service_date, description").eq("vehicle_id", id)` (`records.vehicle.services`) z `order("service_date", { ascending: false }).order("created_at", { ascending: false })`; po znalezieniu auta pobierz nazwę właściciela `clients.select("full_name").eq("id", client_id).maybeSingle()` (`records.vehicle.owner`). Filtr: `parseServiceFilter(Astro.url.searchParams)`; przy wyniku `ok` dodaj warunki `ilike("description", \`%${escapeLikePattern(q)}%\`)` gdy `q`, `gte("service_date", from)`, `lte("service_date", to)`; przy błędzie pokaż alert `SERVICE_FILTER_INVALID_MESSAGE` i wykonaj zapytanie bez filtra. Błędy zapytań loguj wyłącznie przez `readRecordErrorCode` (zdarzenia `records.vehicle_view_failed`, `records.vehicle_services_failed`, `records.vehicle_owner_failed`). Brak auta (także cudze ukryte przez RLS) ustawia `Astro.response.status = 404` i renderuje kartę „Nie znaleziono auta” z linkiem do `/vehicles`. Znalezione auto: marka i model, numer rejestracyjny, link do właściciela `/clients/<client_id>` z nazwą, CTA „Dodaj usługę” → `/services/new?vehicle=<id>`. Filtr jako formularz `GET` do bieżącej ścieżki z polami `q` (tekst, etykieta „Szukaj w opisie”, `maxlength="100"`), `from` i `to` (typ `date`, etykiety „Od”/„Do”), przyciskami „Filtruj” i linkiem „Wyczyść”. Lista usług: sformatowana data (`formatServiceDate`) i opis z zachowaniem podziałów linii; puste stany: „To auto nie ma jeszcze zapisanych usług.” z CTA oraz „Brak usług spełniających filtr.” z linkiem czyszczącym filtr; obsługa `?info=service-created` przez allowlistę.

#### 2. Formularz dodawania usługi

**File**: `src/pages/services/new.astro` (nowy)

**Intent**: Pozwolić zapisać usługę dla istniejącego auta, z domyślną dzisiejszą datą, preselekcją auta z parametru i polskimi komunikatami serwera.

**Contract**: Guardy `user`/`createClient`; w `withOperation` równolegle pobierz auta (`id, make, model, registration_number, client_id`, sortowane po marce/modelu/numerze) i klientów (`id, full_name`), połącz w JS po `client_id` (bez embedowania przez composite FK). Gdy aut brak: komunikat „Nie masz jeszcze aut. Dodaj auto, aby zapisać usługę.” i CTA `/vehicles/new`. Formularz `POST /api/services`: `<select name="vehicle_id" required>` z opcjami „marka model — numer (klient)”, preselekcja z `?vehicle=<id>` tylko gdy identyfikator jest na liście; `<input type="date" name="service_date" required>` z wartością domyślną `currentDateInEuropeWarsaw()`; `<textarea name="description" required maxlength="2000" rows="5">` z etykietą „Opis usługi”; przycisk „Zapisz usługę”; link powrotu do `/vehicles/[id]` przy poprawnym `?vehicle`, inaczej `/vehicles`. Obsłuż `?error=` i `?info=` przez allowlisty. Nie dodawaj klientowego JavaScriptu.

#### 3. Linki do strony auta ze strony klienta

**File**: `src/pages/clients/[id].astro`

**Intent**: Umożliwić przejście od klienta do historii konkretnego auta bez zmiany układu strony.

**Contract**: W wierszu auta marka/model (lub nowy link „Historia usług”) prowadzi do `/vehicles/<vehicle.id>`; numer rejestracyjny pozostaje widoczny. Nie zmieniaj zapytań ani pustych stanów.

#### 4. Linki do strony auta z listy aut

**File**: `src/pages/vehicles/index.astro`

**Intent**: Uczynić listę aut wejściem do historii usług.

**Contract**: Marka i model w każdym wierszu stają się linkiem do `/vehicles/<id>`; link do właściciela `/clients/<client_id>` zostaje. Nie dodawaj liczników ani nowych zapytań.

#### 5. Ochrona stron w middleware i testy

**Files**: `src/middleware.ts`, `src/middleware.test.ts`

**Intent**: Objąć nowe strony regułą logowania i udowodnić, że anonim nie zobaczy historii, a zalogowany przechodzi.

**Contract**: Dodaj `"/services"` do `PROTECTED_ROUTES` (prefiks obejmuje `/services/new`; `/vehicles` już obejmuje `/vehicles/[id]`). W `middleware.test.ts` rozszerz `PROTECTED_PAGES` o `/vehicles/<uuid>`, `/services`, `/services/new` i zachowaj istniejące przypadki.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą, w tym nowe przypadki middleware: `npm test`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.

#### Manual Verification:

- Ścieżka auta działa: z listy aut i ze strony klienta dochodzi się do `/vehicles/[id]`, a brak auta lub zły UUID daje 404.
- Ścieżka usługi działa: dodanie usługi z preselekcją auta wraca na stronę auta z komunikatem, a usługa pojawia się na górze listy.
- Filtr działa: tekst zawęża po fragmencie opisu bez wielkości liter, zakres dat jest inkluzywny, oba warunki działają łącznie, a niepoprawne parametry pokazują polski alert i listę bez filtra; puste stany są poprawne i cały interfejs jest po polsku.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że pełna pętla auto → usługa → filtr działa i wygląda poprawnie, przed smoke i dokumentacją.

---

## Phase 4: Smoke, dokumentacja i weryfikacja

### Overview

Ta faza domyka zmianę: smoke pokrywa UUID auta, zapis usługi i filtr na zbudowanej aplikacji, dokumentacja opisuje nowy stan, a pełny zestaw kontroli potwierdza gotowość do przeglądu implementacji.

### Changes Required:

#### 1. Smoke przepływu usług

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić na żywym serwerze, że zapis auta → zapis usługi → lista i filtr działają razem z auth i nagłówkami observability, bez nowych zależności.

**Contract**: Dodaj stan `createdVehicleId`, opis usługi z unikalnym `stamp` oraz daty `todayIso` (`new Date().toISOString().slice(0, 10)` — data UTC nigdy nie wyprzedza daty warszawskiej) i `tomorrowIso`. Dodaj helper `postService()` analogiczny do `postVehicle` (`scripts/smoke.mjs:55-65`) i rozszerz runner o `bodyExcludes` obok `bodyIncludes` (`:301-330`). Zmień krok tworzenia auta: przechwyć UUID z `Location` `/vehicles/<id>` i oczekuj `/vehicles/<id>?info=vehicle-created`; zaktualizuj asercje strony klienta i listy aut. W `allowWrites` dodaj: `GET /vehicles/<id>` → 200 z numerem rejestracyjnym; `GET /services/new?vehicle=<id>` → 200; `POST /api/services` z `vehicle_id`, `service_date=todayIso`, unikalnym opisem → 302 `/vehicles/<id>?info=service-created`; `GET /vehicles/<id>` zawiera opis i komunikat sukcesu; `GET /vehicles/<id>?q=<stamp>` zawiera opis, a `?q=brak-<stamp>` go nie zawiera; `GET /vehicles/<id>?from=<todayIso>&to=<todayIso>` zawiera opis, a `?from=<tomorrowIso>` go nie zawiera. W `anonymousSteps` dodaj redirect `/services/new` i `POST /api/services` → `/auth/signin`; po wylogowaniu dodaj `POST /api/services` → `/auth/signin`. Zachowaj istniejące kroki, zerową liczbę zależności i asercje nagłówków.

#### 2. README

**File**: `README.md`

**Intent**: Opisać rzeczywisty stan po S-03, żeby człowiek i agent nie opierali się na informacji, że usługi są planowane.

**Contract**: W statusie „Zaimplementowane” dodaj usługi (zapis z datą, strona auta, lista z filtrem tekstowo-datowym, izolacja RLS), a w „Planowane” pozostaw edycję/usuwanie, oś czasu, AI i STT. W strukturze projektu dodaj `src/pages/vehicles/[id].astro`, `src/pages/services/new.astro`, `src/pages/api/services.ts`, rozszerzenia `src/lib/records.ts` i `supabase/tests/database/services_test.sql`. W tabeli tras dodaj `/vehicles/[id]`, `/services/new`, `/api/services` i informację o ochronie middleware. W opisie bazy dodaj `public.services` z composite FK do `vehicles` i ograniczeniami opisu; zaktualizuj opis smoke i listę testów; pozostaw procedurę ręcznej migracji produkcyjnej.

#### 3. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Zaktualizować stan projektu i utrwalić reguły, których przyszły agent nie wywnioskuje z kodu: nowe prefiksy chronionych tras oraz to, że opis usługi jest danymi klienta.

**Contract**: W pierwszym akapicie zmień stan na po S-03 (usługi zaimplementowane: zapis i lista z filtrem; edycja/usuwanie, oś czasu, AI i STT planowane). W sekcji o middleware dopisz `/services` i `/api/services` do listy prefiksów. W regule o PII doprecyzuj, że opis usługi również jest danymi klienta i nie wolno go logować. Nie zmieniaj pozostałych reguł.

#### 4. Weryfikacja końcowa

**Files**: brak zmian — uruchomienie zestawu kontroli.

**Intent**: Potwierdzić, że zmiana spełnia kryteria S-03 na poziomie bazy, kodu, builda i rzeczywistego przepływu HTTP.

**Contract**: Uruchom po kolei `npx astro sync`, `npm run lint`, `npm test`, `npx astro check`, `npm run build`, `npm run db:reset`, `npm run db:test`, `npm run db:types` i sprawdź brak diffu typów, a następnie smoke na lokalnym Supabase (zgodnie z lekcją projektu użyj WSL Docker, jeśli Docker nie działa bezpośrednio na Windows). Sprawdź w logach, że nie pojawiają się opisy usług, nazwiska, telefony, marki, modele ani numery rejestracyjne.

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`.
- Testy jednostkowe przechodzą: `npm test`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.
- Pakiet bazy przechodzi bez diffu typów: `npm run db:reset && npm run db:test && npm run db:types`.
- Smoke przechodzi z krokami usług i filtra: `BASE_URL=http://localhost:4321 npm run smoke`.

#### Manual Verification:

- README i AGENTS.md poprawnie opisują usługi, trasę auta, filtr, tabele, testy oraz ręczną migrację produkcyjną.
- Pełny przegląd na preview i w logach potwierdza polski interfejs, brak PII, obecność nagłówków `X-Request-Id`/`Server-Timing` i działający przepływ auto → usługa → filtr.

**Implementation Note**: Po tej fazie zmiana jest gotowa do przeglądu implementacji; zatrzymaj się po akceptację dokumentacji i pełnego przejścia.

---

## Phase 5: Rozszerzenia list, tabel i UX

### Overview

Zakres dodany po ukończeniu faz 1–4 na wyraźną prośbę właściciela. Rozszerza S-03 o listy klientów/aut i UX historii usług, nie zmieniając modelu usług ani izolacji danych. Obejmuje: szukanie, paginację, sortowanie po nagłówkach, tabele, live search, klikalne wiersze, uproszczony formularz usługi oraz poprawki nawigacji i stylów.

### Changes Required:

- Wspólne helpery filtrów, paginacji i sortowań w `src/lib/records.ts` (`parsePage`, `parseListQuery`, `parseClientSort`, `parseVehicleSort`, `parseServiceSort`, `clientSearchFilter`, `vehicleSearchFilter`), z testami jednostkowymi.
- Migracja `20261215203000_list_sort_columns.sql`: `unaccent`, kolumny `full_name_sort`/`make_sort`/`model_sort`/`registration_number_sort`/`description_sort` i indeksy; migracja `20261215213000_list_views_and_description_sort.sql`: widoki `clients_with_counts`/`vehicles_with_owners` (`security_invoker`), `description_sort`, granty i `revoke` dla anon.
- Listy `/clients`, `/vehicles` i auta klienta: wyszukiwanie `q`, paginacja 25, tabele z sortowaniem po nagłówkach (klienci: nazwa/`cars`/daty; auta: `make`/`plate`/`owner`/daty), domyślnie auta po numerze rejestracyjnym A–Z, numer pierwszy, klikalne wiersze i zwarty pasek filtrów.
- Historia usług: sortowanie po dacie, dacie dodania i opisie; ten sam zwarty filtr; blokada listy przy niepoprawnym filtrze; live search.
- `LiveSearch.astro` (debounce 300 ms, abort, zachowanie `sort`, bezpieczna podmiana `#records`, obsługa przekierowań) i `ClickableRows.astro` (bez linków, modyfikatorów i zaznaczania tekstu); przyciski submit ukryte w HTML z fallbackiem `noscript`.
- `/services/new` wymaga `?vehicle=<id>`, pokazuje statyczne auto i ukryte `vehicle_id`, bez wyszukiwania/wyboru; brak parametru → `/vehicles`, nieznane auto → 404.
- E-mail w `RecordsNav` linkuje do `/dashboard`; usunięte zbędne zdanie z panelu; style nagłówków tabel i para numer/marka zamienione.
- Dokumentacja: README (trasy, sortowania, live search, widoki, migracje, smoke) i AGENTS (stan funkcji, brak klikalnych wierszy na historii usług).

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`.
- Testy jednostkowe przechodzą: `npm test`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.
- Baza i typy przechodzą na czystym stanie: `npm run db:reset && npm run db:test && npm run db:types`.
- Smoke przechodzi z krokami list i usług: `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke`.

#### Manual Verification:

- Live search filtruje bez przeładowania, zachowuje sortowanie i nie miga przyciskami; bez JS formularz działa klasycznie.
- Klikalne wiersze, domyślne sortowanie po numerze, numer jako pierwsza kolumna, formularz usługi tylko z auta i link e-mail → panel działają w przeglądarce.

**Implementation Note**: Faza domyka rozszerzenia po review; przy commicie uzupełnić SHA w Progress.

---

## Testing Strategy

### Unit Tests:

- `src/lib/records.test.ts`: walidacja formularza usługi (UUID, data kalendarzowa, przyszłość vs wstrzyknięte „dziś”, limit opisu), parser filtra (`q`, `from`, `to`, `from > to`, długość `q`), eskejpowanie wzorca LIKE, formatowanie daty, data warszawska na granicy doby, mapowanie kodów dla usług, allowlisty komunikatów.
- `src/lib/service-routes.test.ts`: guard użytkownika, błędne formularze z zachowaniem auta, brak konfiguracji Supabase, sukces z redirectem na stronę auta, `23503`/`42501` jako oczekiwane odrzucenie, nieoczekiwany kod jako błąd, brak PII w logach.
- `src/lib/record-routes.test.ts`: zaktualizowany kontrakt sukcesu auta (`.select("id")`, redirect `/vehicles/<id>`).
- `src/middleware.test.ts`: ochrona `/services`, `/services/new`, `/vehicles/[id]` i `/api/services`; zachowanie nagłówków i logów.

### Integration Tests:

- `supabase/tests/database/services_test.sql`: izolacja SELECT, blokada cudzego auta (`23503`), cudzy `user_id` (`42501`), domyślne `user_id`, ograniczenia opisu, ten sam opis u dwóch kont, kaskady auta i użytkownika, brak dostępu dla anon.
- `supabase/tests/database/rls_guard_test.sql`: automatyczna kontrola szablonu nowej tabeli bez zmian w guardzie.
- Smoke HTTP: zapis auta z UUID, zapis usługi, strona auta z opisem i komunikatem, filtr tekstowy i zakres dat, ochrona tras po wylogowaniu, nagłówki observability.

### Manual Testing Steps:

1. Uruchom `npm run db:reset`, `npm run db:test`, `npm run db:types` i potwierdź czysty diff typów.
2. Uruchom `npm run dev` z lokalnym Supabase, zaloguj się i dodaj klienta z autem; potwierdź redirect na stronę auta i wejścia z listy aut oraz strony klienta.
3. Dodaj usługę z datą dzisiejszą i przeszłą; sprawdź komunikat sukcesu i kolejność od najnowszej.
4. Spróbuj zapisać usługę z datą przyszłą; sprawdź polski komunikat i brak zapisu.
5. Sprawdź filtr: fragment opisu bez wielkości liter, zakres dat z granicami, oba warunki łącznie, brak wyników i wyczyszczenie filtra.
6. Wprowadź niepoprawne parametry filtra (np. `from` po `to`); sprawdź alert i listę bez filtra.
7. Sprawdź puste stany: auto bez usług, filtr bez wyników, formularz usługi bez aut.
8. Wyloguj się i spróbuj wejść na `/vehicles/<id>`, `/services/new` oraz wysłać `POST /api/services`; sprawdź redirect na logowanie.
9. Sprawdź logi serwera pod kątem braku opisów usług i innych PII oraz obecności `X-Request-Id`/`Server-Timing`.

## Performance Considerations

- RLS filtruje po `user_id`, dlatego tabela ma obowiązkowy `services_user_id_idx`; `services_vehicle_id_idx` obsługuje listę konkretnego auta i kaskadę FK.
- Lista usług sortuje po `service_date` i `created_at` po stronie bazy; przy `max_rows = 1000` i skali MVP sortowanie jest wystarczające bez dodatkowego indeksu composite. Filtr tekstowy `ilike` skanuje usługi jednego auta, nie całej tabeli.
- Brak paginacji jest świadomą decyzją; przy długiej historii trzeba ją dodać wraz z indeksem wspierającym filtr.
- Strona auta wykonuje dwa zapytania równolegle (auto + usługi) i jedno dodatkowe po nazwę właściciela; formularz usługi wykonuje dwa zapytania równolegle (auta + klienci) i grupuje w JS, jak lista aut w S-02.

## Migration Notes

- Nowa migracja jest addytywna: dodaje ograniczenie do istniejącej tabeli `vehicles` i tworzy `services`; nie zmienia istniejącej migracji, seeda ani konfiguracji Supabase. Ograniczenie `unique (id, user_id)` jest bezpieczne, bo `id` jest już kluczem głównym, a operacja nie wymaga backfillu.
- Kaskady: usunięcie auta usuwa jego usługi (composite FK `on delete cascade`), a usunięcie użytkownika usuwa usługi bezpośrednio (`user_id → auth.users`). Obie ścieżki są zamierzone i pokryte pgTAP.
- Produkcja wymaga ręcznego `npx supabase link --project-ref <ref>` i `npx supabase db push` po zielonym CI; `supabase db reset` działa wyłącznie lokalnie.
- `src/lib/database.types.ts` jest generowany; commit zawiera wynik `npm run db:types` po migracji, a CI odrzuci nieświeże typy.
- Zmiana redirectu `/api/vehicles` jest celową korektą kontraktu S-02 i wymaga zaktualizowanego testu trasy, smoke i dokumentacji w tym samym commicie.

## References

- PRD: `context/foundation/prd.md` — FR-005/FR-006 (`:79-85`), guardrails (`:40-45`), polski interfejs (`:105`), NFR o trwałości historii (`:102-103`).
- Roadmapa: `context/foundation/roadmap.md` — S-03 (`:120-130`), zależności S-02 (`:47`, `:108-118`), kolejność S-04/S-05/S-06/S-07.
- Wzorzec danych: `supabase/migrations/README.md:21-79` (szablon właścicielski i composite FK).
- Poprzedni plan tego samego wzorca: `context/archive/2026-12-15-client-and-vehicle-records/plan.md` — migracja, pgTAP, API, ekrany, smoke.
- Review poprzedniego wycinka: `context/archive/2026-12-15-client-and-vehicle-records/reviews/impl-review.md` — zachowanie parametrów w redirectach błędów (F2), poziom logowania oczekiwanych odrzuceń (F5), jakość asercji smoke (F6).
- Wzorce API i walidacji: `src/lib/records.ts:1-134`, `src/pages/api/clients.ts:12-66`, `src/pages/api/vehicles.ts:13-74`.
- Middleware i trasy chronione: `src/middleware.ts:12,52-89`, `src/middleware.test.ts:15-80`.
- UI i styl: `src/pages/vehicles/new.astro:45-150`, `src/pages/clients/[id].astro:108-175`, `src/components/records/RecordsNav.astro:1-44`.
- Testy i smoke: `supabase/tests/database/clients_vehicles_test.sql:1-140`, `src/lib/record-routes.test.ts:48-167`, `scripts/smoke.mjs:16-19,55-65,216-277,301-330`.
- CI i typy: `.github/workflows/ci.yml:52-67`, `scripts/db-types.mjs`.
- Lekcje projektu: `context/foundation/lessons.md` — polska konwersacja, WSL Docker do testów, mechaniczne weryfikacje po stronie agenta, review przed pushem.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Model danych i izolacja

#### Automated

- [x] 1.1 Migracja i seed aplikują się od zera bez błędów: `npm run db:reset` — 215e066
- [x] 1.2 Testy pgTAP przechodzą, w tym nowy plik i guard: `npm run db:test` — 215e066
- [x] 1.3 Typy są świeże i idempotentne: `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts` — 215e066
- [x] 1.4 Lint przechodzi: `npm run lint` — 215e066
- [x] 1.5 Typecheck przechodzi: `npx astro sync && npx astro check` — 215e066

#### Manual

- [x] 1.6 Migracja zawiera `vehicles_id_user_id_key`, tabelę `services` z `user_id`, composite FK do `vehicles`, dwa indeksy, RLS i cztery polityki; ograniczenia opisu są zgodne z planem — 215e066
- [x] 1.7 Wyjście `pg_prove` kończy się `Result: PASS`, testy działają w transakcji z rollbackiem i nie zostawiają danych — 215e066

### Phase 2: API zapisu i filtra

#### Automated

- [x] 2.1 Testy jednostkowe przechodzą: `npm test` — 7db57ad
- [x] 2.2 Lint przechodzi: `npm run lint` — 7db57ad
- [x] 2.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 7db57ad
- [x] 2.4 Build przechodzi: `npm run build` — 7db57ad

#### Manual

- [x] 2.5 Przejście API pokrywa niepoprawny formularz, przyszłą datę, cudze auto i sukces; każdy przypadek kończy się polskim komunikatem i poprawnym redirectem z zachowanym autem — 7db57ad
- [x] 2.6 Logi żądania nie zawierają opisu usługi, nazwiska, telefonu, marki, modelu ani numeru rejestracyjnego; zawierają tylko nazwę operacji, kody błędów i standardowy kontekst, a odpowiedzi zachowują `X-Request-Id` i `Server-Timing` — 7db57ad

### Phase 3: Ekrany produktu

#### Automated

- [x] 3.1 Testy jednostkowe przechodzą, w tym nowe przypadki middleware: `npm test` — 0fcc289
- [x] 3.2 Lint przechodzi: `npm run lint` — 0fcc289
- [x] 3.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 0fcc289
- [x] 3.4 Build przechodzi: `npm run build` — 0fcc289

#### Manual

- [x] 3.5 Ścieżka auta działa: z listy aut i ze strony klienta dochodzi się do `/vehicles/[id]`, a brak auta lub zły UUID daje 404 — 0fcc289
- [x] 3.6 Ścieżka usługi działa: dodanie usługi z preselekcją auta wraca na stronę auta z komunikatem, a usługa pojawia się na górze listy — 0fcc289
- [x] 3.7 Filtr działa: tekst zawęża po fragmencie opisu bez wielkości liter, zakres dat jest inkluzywny, oba warunki działają łącznie, a niepoprawne parametry pokazują polski alert i listę bez filtra; puste stany są poprawne i cały interfejs jest po polsku — 0fcc289

### Phase 4: Smoke, dokumentacja i weryfikacja

#### Automated

- [x] 4.1 Lint przechodzi: `npm run lint` — d6fe365
- [x] 4.2 Testy jednostkowe przechodzą: `npm test` — d6fe365
- [x] 4.3 Typecheck przechodzi: `npx astro sync && npx astro check` — d6fe365
- [x] 4.4 Build przechodzi: `npm run build` — d6fe365
- [x] 4.5 Pakiet bazy przechodzi bez diffu typów: `npm run db:reset && npm run db:test && npm run db:types` — d6fe365
- [x] 4.6 Smoke przechodzi z krokami usług i filtra: `BASE_URL=http://localhost:4321 npm run smoke` — d6fe365

#### Manual

- [x] 4.7 README i AGENTS.md poprawnie opisują usługi, trasę auta, filtr, tabele, testy oraz ręczną migrację produkcyjną — d6fe365
- [x] 4.8 Pełny przegląd na preview i w logach potwierdza polski interfejs, brak PII, obecność nagłówków `X-Request-Id`/`Server-Timing` i działający przepływ auto → usługa → filtr — d6fe365

### Phase 5: Rozszerzenia list, tabel i UX

#### Automated

- [x] 5.1 Lint przechodzi: `npm run lint` — 1652180
- [x] 5.2 Testy jednostkowe przechodzą: `npm test` — 1652180
- [x] 5.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 1652180
- [x] 5.4 Build przechodzi: `npm run build` — 1652180
- [x] 5.5 Baza i typy przechodzą na czystym stanie: `npm run db:reset && npm run db:test && npm run db:types` — 1652180
- [x] 5.6 Smoke przechodzi z krokami list i usług: `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke` — 1652180

#### Manual

- [x] 5.7 Live search filtruje bez przeładowania, zachowuje sortowanie i nie miga przyciskami; bez JS formularz działa klasycznie — 1652180
- [x] 5.8 Klikalne wiersze, domyślne sortowanie po numerze, numer jako pierwsza kolumna, formularz usługi tylko z auta i link e-mail → panel działają w przeglądarce — 1652180
