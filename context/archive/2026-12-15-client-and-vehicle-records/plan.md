# Klient i przypisane auto (S-02) — plan implementacji

## Overview

S-02 z roadmapy dodaje pierwsze trwałe encje produktu: klienta i przypisane do niego auto. Właściciel dodaje klienta, dodaje auto wybranemu klientowi i przegląda oba zbiory na osobnych listach; strona klienta jest łącznikiem w obie strony, a numer rejestracyjny auta jest unikalny w obrębie konta. Zakres obejmuje wyłącznie dodawanie i przeglądanie — edycja i usuwanie należą do S-05/S-06, a usługi do S-03.

## Current State Analysis

- Warstwa produktowa nie istnieje: brak tabel `clients`/`vehicles`, stron, tras API i zapytań `.from()`; `src/lib/database.types.ts:6-9` ma puste `public.Tables`, a jedyna migracja tworzy wyłącznie schemat `private` (`supabase/migrations/20261212200447_baseline_private_schema.sql:5`).
- Fundament danych jest gotowy: `supabase/migrations/README.md:21-53` definiuje szablon tabeli właścicielskiej (`user_id default auth.uid()`, FK do `auth.users` z cascade, indeks, RLS i cztery polityki), a `:64-79` wymaga dla tabeli powiązanej własnego `user_id`, `unique (id, user_id)` na rodzicu i composite FK po obu kolumnach.
- Guard pgTAP wymusza na każdej tabeli w `public`: RLS, cztery polityki `to authenticated`, `user_id not null default auth.uid()`, FK cascade do `auth.users`, indeks na `user_id` i `security_invoker` dla widoków (`supabase/tests/database/rls_guard_test.sql:5-129`). Nowa migracja musi przejść ten guard bez jego modyfikacji.
- CI już uruchamia lokalny Supabase, `db reset`, `db test` i kontrolę świeżości typów w jobie `smoke` (`.github/workflows/ci.yml:52-59`); nowe testy pgTAP nie wymagają zmian w CI, ale po migracji trzeba wygenerować i zacommitować `src/lib/database.types.ts`.
- Konwencje API: `POST` w `src/pages/api/`, `formData()`, `getRequestLogger`, `withOperation`, redirect z `?error=` i brak odpowiedzi JSON (`src/pages/api/auth/signin.ts:6-40`, `AGENTS.md:32`). Testy tras wywołują handler bezpośrednio z zamockowanym `createClient`, fałszywym `redirect` i przechwyconym loggerem (`src/lib/auth-routes.test.ts:48-117`).
- Konwencje UI: preferowane strony `.astro`, wyspa React tylko tam, gdzie wnosi interakcję (`AGENTS.md:29`); istniejące formularze auth to wyspy z walidacją kliencką (`src/components/auth/SignInForm.tsx:36-43`), ale brak jakiegokolwiek wzorca list/CRUD. Styl to karty `bg-cosmic`, `rounded-2xl`, `bg-white/10`, `backdrop-blur-xl` (`src/pages/dashboard.astro:10-11`, `src/pages/auth/signin.astro:11-12`).
- Middleware chroni wyłącznie `/dashboard` przez `PROTECTED_ROUTES` z dopasowaniem prefiksowym (`src/middleware.ts:12,81-87`); nowe strony i trasy API wymagają świadomego dopisania do listy.
- PRD: FR-003 (dodanie klienta), FR-004 (auto przypisane do klienta) i FR-006 (przeglądanie danych) — `context/foundation/prd.md:70-90`; izolacja danych per konto jest warunkiem ochronnym (`:116-122`), a interfejs i komunikaty muszą być po polsku (`:105`). Roadmapa S-02 wskazuje zależności S-01 i F-01 jako zamknięte (`context/foundation/roadmap.md:47,108-118`).

## Desired End State

Zalogowany właściciel widzi w panelu wejścia do list „Klienci” i „Auta”. Dodaje klienta (imię i nazwisko, telefon), po zapisie trafia na stronę klienta, a stamtąd jednym kliknięciem dodaje auto (marka, model, numer rejestracyjny) z już wybranym klientem. Lista klientów pokazuje liczbę aut i prowadzi do strony klienta; lista aut pokazuje właściciela i prowadzi do jego strony. Numer rejestracyjny jest unikalny per konto po pominięciu wielkości liter, spacji i łączników, a duplikat kończy się polskim komunikatem. Przy braku klientów formularz auta pokazuje pusty stan z linkiem do formularza klienta i po zapisie wraca do auta. Wszystkie dane są izolowane przez RLS, logi nie zawierają PII, `npm test`, lint, typecheck, build, pgTAP i smoke przechodzą, a typy z bazy są zacommitowane.

### Key Discoveries:

- Szablon migracji zawiera gotowy przykład relacji `vehicles → clients` z composite FK (`supabase/migrations/README.md:64-79`), więc S-02 nie wymyśla nowego wzorca izolacji.
- Guard RLS jest rygorystyczny (cztery polityki, indeks jednej kolumny na `user_id`), więc każda nowa tabela musi dostać osobny `clients_user_id_idx` / `vehicles_user_id_idx`; indeks composite nie spełnia tego warunku (`rls_guard_test.sql:73-93`).
- Supabase/PostgREST zwraca błędy bazy z polami `code`, `message`, `details`, a `details` przy naruszeniu unikalności zawiera wartości klucza (numer rejestracyjny). Przekazanie takiego błędu do `serializeError` ujawniłoby PII w logach, mimo redakcji w `src/lib/observability.ts:23-31`.
- `createClient` może zwrócić `null` (`src/lib/supabase.ts:6-9`); każda strona i trasa API musi obsłużyć ten wariant, a middleware i tak przekieruje chronione trasy do logowania przy braku konfiguracji.
- Middleware dopasowuje trasy przez `startsWith`, więc dopisanie `/clients` i `/vehicles` automatycznie obejmuje `/clients/new`, `/clients/<id>` i `/vehicles/new` (`src/middleware.ts:81-87`).
- Brak sesji Astro i brak klienta service role: jedyną granicą izolacji jest RLS, a `user_id` w INSERT przyjmuje `auth.uid()` z ciasteczka sesji (`src/lib/supabase.ts:10-20`, `src/middleware.ts:59-67`).
- Smoke jest bezzależnościowy, porównuje `Location` po prefiksie i potrafi sprawdzić treść odpowiedzi (`scripts/smoke.mjs:113-117`), więc da się nim pokryć zapis klienta i auta bez nowych zależności.

## What We're NOT Doing

- Nie dodajemy edycji ani usuwania klientów i aut — to zakres S-05/S-06; kaskada w bazie istnieje tylko na przyszłość.
- Nie dodajemy usług, osi czasu ani wyszukiwania AI — to S-03/S-04/S-07.
- Nie dodajemy pól roku produkcji, VIN, e-maila, adresu ani notatek; klient ma imię i nazwisko oraz telefon, auto markę, model i numer rejestracyjny.
- Nie dodajemy wyszukiwania, filtrowania, paginacji ani sortowania konfigurowalnego przez użytkownika; listy mają stałą kolejność.
- Nie tworzymy klienta inline w formularzu auta ani kreatora dwustopniowego — wybrana opcja to pusty stan z linkiem i powrotem.
- Nie dodajemy nowych wysp React, zależności, bibliotek UI ani klientowego routingu; formularze są serwerowe z natywną walidacją HTML.
- Nie zmieniamy przepływu auth, kontraktu observability, `wrangler.jsonc`, konfiguracji Supabase, joba `deploy` ani seeda.
- Nie dodajemy twardej unikalności klientów (telefon może się powtarzać) ani unikalności numeru rejestracyjnego poza kontem.
- Nie dodajemy automatycznych migracji produkcyjnych; produkcja pozostaje ręczna (`supabase link` + `supabase db push`).

## Implementation Approach

Najpierw powstaje schemat i dowód izolacji: migracja dwóch tabel według szablonu właścicielskiego, composite FK auta do klienta i unikalny indeks numeru rejestracyjnego, a następnie testy pgTAP i regeneracja typów. Potem dodajemy zapis: czysty moduł walidacji i komunikatów, dwie trasy API z logowaniem bez PII i testy jednostkowe. Trzecia faza buduje serwerowe strony Astro: listy, formularze i stronę klienta, z zapytaniami Supabase w frontmatterze i bez wysp React. Na końcu rozszerzamy smoke o pełny zapis klienta i auta, aktualizujemy dokumentację i uruchamiamy cały zestaw kontroli. Odczyt list wykonujemy dwoma zapytaniami i grupujemy w JS zamiast polegać na embedowaniu przez composite FK; przy skali MVP to prostsze i mniej kruche niż zależność od kształtu relacji w PostgREST.

## Critical Implementation Details

- **Normalizacja numeru rejestracyjnego** — unikalność wymusza indeks wyrażeniowy `upper(regexp_replace(registration_number, '[[:space:]-]', '', 'g'))`; aplikacja zapisuje numer przycięty, ale bez wymuszania formatu, więc `WX 1234A`, `wx-1234a` i `WX1234A` to ten sam klucz. Test pgTAP musi udowodnić duplikat między formatami; zmiana wyrażenia w migracji wymaga zmiany oczekiwań testu.
- **Composite FK + RLS** — `vehicles` ma własny `user_id` z `default auth.uid()` oraz FK `(client_id, user_id) → clients(id, user_id)`; klient innego konta daje `23503`, a jawne wstawienie cudzego `user_id` daje `42501`. Nie przenoś warunku właściciela do polityki z `join`.
- **PII w błędach PostgREST** — dla błędów zapytań produktowych loguj wyłącznie `errorCode`/`errorStatus` i nazwę operacji. Nie loguj `message`, `details`, `hint` ani `serializeError`, bo szczegóły naruszenia unikalności zawierają numer rejestracyjny, a błędy formularza mogą zawierać inne dane klienta.
- **Ochrona tras** — `PROTECTED_ROUTES` dopasowuje prefiksy; dodaj `/clients`, `/vehicles`, `/api/clients`, `/api/vehicles`. Handlery API dodatkowo sprawdzają `context.locals.user`, bo testy jednostkowe wywołują je z pominięciem middleware.
- **Semantyka braku rekordu** — strona `/clients/[id]` używa `.maybeSingle()`; brak wiersza (także cudzy klient ukryty przez RLS) renderuje kartę 404 i ustawia `Astro.response.status = 404`, a nie błąd 500.
- **Brak konfiguracji Supabase** — każda strona sprawdza wynik `createClient` przed `.from()`; przy `null` przekierowuje do `/auth/signin` (middleware robi to wcześniej), a trasy API zwracają polski komunikat o braku konfiguracji. Nigdy nie wywołuj `.from` na `null`.
- **Typy generowane** — po migracji uruchom `npm run db:reset`, potem `npm run db:types`; plik jest artefaktem CLI i nie wolno go edytować ręcznie. CI odrzuci nieświeże typy (`ci.yml:56-59`).

## Phase 1: Model danych i izolacja

### Overview

Ta faza tworzy trwały model klientów i aut wraz z pełną izolacją per konto oraz wykonywalnym dowodem, że konta nie widzą danych innych kont i nie mogą przypisać auta do cudzego klienta. Po jej zakończeniu baza jest gotowa do zapisów, a typowany klient Supabase zna nowe tabele.

### Changes Required:

#### 1. Migracja klientów i aut

**File**: `supabase/migrations/<timestamp>_clients_and_vehicles.sql` (wygenerowany przez `npx supabase migration new clients_and_vehicles`)

**Intent**: Dodać dwie pierwsze tabele produktowe dokładnie według szablonu właścicielskiego, z relacją auto → klient zabezpieczoną na poziomie bazy i unikalnym numerem rejestracyjnym per konto.

**Contract**: `public.clients` ma `id uuid primary key default gen_random_uuid()`, `user_id uuid not null default auth.uid() references auth.users (id) on delete cascade`, `full_name text not null check (char_length(btrim(full_name)) between 1 and 120)`, `phone text not null check (char_length(btrim(phone)) between 1 and 40)` i `created_at timestamptz not null default now()`. Tabela dostaje ograniczenie `clients_id_user_id_key unique (id, user_id)`, indeks `clients_user_id_idx (user_id)`, RLS i cztery polityki `clients_select_own`, `clients_insert_own`, `clients_update_own`, `clients_delete_own` zgodne z szablonem.

`public.vehicles` ma `id`, `user_id` (jak wyżej), `client_id uuid not null`, `make text not null check (char_length(btrim(make)) between 1 and 80)`, `model text not null check (char_length(btrim(model)) between 1 and 80)`, `registration_number text not null check (char_length(btrim(registration_number)) between 1 and 16)` i `created_at`. Tabela dostaje indeks `vehicles_user_id_idx (user_id)`, indeks `vehicles_client_id_idx (client_id)`, RLS, cztery polityki `vehicles_select_own`, `vehicles_insert_own`, `vehicles_update_own`, `vehicles_delete_own` oraz poniższe ograniczenia:

```sql
alter table public.clients
  add constraint clients_id_user_id_key unique (id, user_id);

alter table public.vehicles
  add constraint vehicles_client_owner_fkey
  foreign key (client_id, user_id)
  references public.clients (id, user_id)
  on delete cascade;

create unique index vehicles_user_registration_key
  on public.vehicles (
    user_id,
    upper(regexp_replace(registration_number, '[[:space:]-]', '', 'g'))
  );
```

Nie zmieniaj `supabase/config.toml`, `supabase/seed.sql` ani istniejącej migracji bazowej; migracja jest addytywna i forward-only.

#### 2. Testy pgTAP izolacji i ograniczeń

**File**: `supabase/tests/database/clients_vehicles_test.sql` (nowy)

**Intent**: Udowodnić, że model spełnia warunek ochronny PRD: konta są odizolowane, cudzy klient jest nieosiągalny, numer rejestracyjny jest unikalny per konto, a kaskady działają.

**Contract**: Plik otwiera `begin`, deklaruje `plan(12)` i kończy `rollback`; fixture tworzy dwóch użytkowników `auth.users` (A i B), klientów A1/A2/B1 oraz auta, a asercje wykonuje jako `authenticated` z `set local request.jwt.claims` (wzór: `supabase/tests/database/owner_isolation_test.sql:44-61`). Zakres dwunastu asercji:

1. A widzi wyłącznie swoich klientów.
2. B widzi wyłącznie swojego klienta.
3. A widzi wyłącznie swoje auta.
4. B widzi wyłącznie swoje auto.
5. Insert auta wskazującego klienta B jako A kończy się `23503`.
6. Insert z jawnym `user_id` B kończy się `42501`.
7. Duplikat numeru rejestracyjnego w innym formacie (`WX 1234A` vs `wx-1234a`) kończy się `23505`.
8. Ten sam numer rejestracyjny u innego konta jest dozwolony.
9. Insert auta bez `user_id` przyjmuje tożsamość A.
10. Usunięcie klienta A1 kaskaduje jego auta, a auto A2 i B zostaje.
11. Usunięcie użytkownika B kaskaduje jego klienta i auto.
12. Anon nie widzi żadnych klientów ani aut.

`rls_guard_test.sql` nie wymaga zmian; jeśli guard zgłosi naruszenie nowej tabeli, popraw migrację, a nie guard.

#### 3. Regeneracja typów bazy

**File**: `src/lib/database.types.ts`

**Intent**: Dostarczyć commitowany artefakt z typami `clients` i `vehicles`, na których oprą się trasy API i strony.

**Contract**: Plik powstaje wyłącznie przez `npm run db:types` po `npm run db:reset`; zawiera typy `Row`/`Insert`/`Update` dla obu tabel i nie jest edytowany ręcznie. Regeneracja musi być idempotentna: drugie uruchomienie nie zostawia diffu.

### Success Criteria:

#### Automated Verification:

- Migracja i seed aplikują się od zera bez błędów: `npm run db:reset`.
- Testy pgTAP przechodzą, w tym nowy plik i guard: `npm run db:test`.
- Typy są świeże i idempotentne: `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.

#### Manual Verification:

- Migracja zawiera obie tabele z `user_id`, FK cascade, indeksami, RLS i czterema politykami; `vehicles` ma composite FK i unikalny indeks numeru rejestracyjnego.
- Wyjście `pg_prove` kończy się `Result: PASS`, a testy działają w transakcji z rollbackiem i nie zostawiają danych.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że model danych i scenariusze izolacji są zgodne z oczekiwaniami, przed przejściem do API.

---

## Phase 2: API zapisu klienta i auta

### Overview

Ta faza dodaje jedyną ścieżkę zapisu danych: dwie trasy `POST`, wspólną walidację i polskie komunikaty, logowanie bez PII oraz ochronę tras. Po jej zakończeniu zapis klienta i auta jest w pełni testowalny niezależnie od UI.

### Changes Required:

#### 1. Moduł walidacji i komunikatów

**File**: `src/lib/records.ts` (nowy)

**Intent**: Zebrać w czystym module (bez importów Astro i Supabase) walidację wejścia, mapowanie błędów bazy na polskie komunikaty i allowlistę komunikatów przekazywanych w `?error=`/`?info=`, żeby trasy i strony nie duplikowały tekstów.

**Contract**: Eksportuje:

- `RECORDS_NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — zapisywanie danych jest wyłączone."`
- `RECORD_INVALID_FORM_MESSAGE = "Nieprawidłowe dane formularza."`
- `RECORD_SAVE_FAILED_MESSAGE = "Nie udało się zapisać danych. Spróbuj ponownie."`
- `DUPLICATE_REGISTRATION_MESSAGE = "Auto z tym numerem rejestracyjnym już istnieje na koncie."`
- `CLIENT_NOT_FOUND_MESSAGE = "Nie znaleziono wybranego klienta. Odśwież stronę i spróbuj ponownie."`
- `CLIENT_CREATED_MESSAGE = "Klient został dodany."`
- `VEHICLE_CREATED_MESSAGE = "Auto zostało dodane."`
- `CLIENT_CREATED_FOR_VEHICLE_MESSAGE = "Klient został dodany. Teraz dodaj jego auto."`
- `parseClientForm(form: FormData)` → `{ ok: true, value: { fullName, phone } } | { ok: false, error }`; przycina wartości, wymaga niepustych pól i limitów 120/40 znaków.
- `parseVehicleForm(form: FormData)` → `{ ok: true, value: { clientId, make, model, registrationNumber } } | { ok: false, error }`; wymaga poprawnego UUID `client_id`, niepustych pól i limitów 80/80/16 znaków.
- `mapRecordError(error: unknown, context: "client" | "vehicle")` — `23505` → `DUPLICATE_REGISTRATION_MESSAGE` (tylko auta), `23503`/`42501` → `CLIENT_NOT_FOUND_MESSAGE`, pozostałe → `RECORD_SAVE_FAILED_MESSAGE`; czyta wyłącznie `code`.
- `normalizeRecordErrorMessage(value)` i `normalizeRecordInfoMessage(value)` — zwracają znany komunikat albo `null`, żeby strony nie renderowały dowolnego tekstu z URL-a. Mapowanie informacji: `created` → `CLIENT_CREATED_MESSAGE`, `vehicle-created` → `VEHICLE_CREATED_MESSAGE`, `client-created` → `CLIENT_CREATED_FOR_VEHICLE_MESSAGE`.

Nie zapisuj w module danych wejściowych ani nie importuj `@/lib/supabase`; moduł musi być testowalny w Node bez Astro.

#### 2. Trasa tworzenia klienta

**File**: `src/pages/api/clients.ts` (nowy)

**Intent**: Przyjąć formularz klienta, zapisać go w imieniu zalogowanego właściciela i przekierować na stronę nowego klienta, zachowując konwencje observability.

**Contract**: `POST` działa w `withOperation(logger, { name: "records.client.create" }, ...)`. Kolejność: sprawdzenie `context.locals.user` (brak → redirect `/auth/signin`), `formData()` w `try/catch` (błąd → `/clients/new?error=<RECORD_INVALID_FORM_MESSAGE>`), walidacja `parseClientForm` (błąd → `/clients/new?error=...`), `createClient` (brak → `/clients/new?error=<RECORDS_NOT_CONFIGURED_MESSAGE>` i log `records.unavailable`), insert `{ full_name, phone }` do `clients` z `.select("id").single()`. Sukces: redirect `/clients/<id>?info=created`; gdy formularz zawiera `return=vehicle`, redirect `/vehicles/new?client=<id>&info=client-created`. Błąd bazy: log `records.client_failed` z `operation` i wyłącznie `errorCode`, potem redirect `/clients/new?error=<mapRecordError(error, "client")>`.

#### 3. Trasa tworzenia auta

**File**: `src/pages/api/vehicles.ts` (nowy)

**Intent**: Przyjąć formularz auta, zapisać je dla wybranego klienta i przekierować na stronę klienta, gdzie auto jest od razu widoczne.

**Contract**: Ten sam schemat co klient: `withOperation(logger, { name: "records.vehicle.create" }, ...)`, guard użytkownika, `formData()`, `parseVehicleForm`, `createClient`, insert `{ client_id, make, model, registration_number }` z `.select("client_id").single()`. Sukces → `/clients/<client_id>?info=vehicle-created`. Błędy: log `records.vehicle_failed` z `operation` i `errorCode`; redirect `/vehicles/new?error=<mapRecordError(error, "vehicle")>`. Nie loguj marki, modelu, numeru rejestracyjnego ani nazwy klienta.

#### 4. Ochrona tras API w middleware

**File**: `src/middleware.ts`

**Intent**: Objąć nowe trasy API regułą dla zalogowanych, zanim dotkną bazy.

**Contract**: Dodaj `"/api/clients"` i `"/api/vehicles"` do `PROTECTED_ROUTES`; nie zmieniaj `AUTH_ROUTE_PREFIX`, `completeRequest` ani kolejności sprawdzeń. Strony `/clients` i `/vehicles` dochodzą w fazie 3.

#### 5. Testy jednostkowe walidacji i tras

**Files**: `src/lib/records.test.ts` (nowy), `src/lib/record-routes.test.ts` (nowy), `src/middleware.test.ts`

**Intent**: Zabezpieczyć kontrakt zapisu: poprawność mapowania formularzy, komunikaty błędów, redirecty, brak PII w logach i ochronę tras.

**Contract**: `records.test.ts` pokrywa przycinanie i limity obu parserów, odrzucenie złego UUID, mapowanie `23505`/`23503`/`42501`/nieznanego błędu oraz allowlisty komunikatów. `record-routes.test.ts` używa wzorca z `src/lib/auth-routes.test.ts:48-117` (fałszywy `redirect`, realny logger, przechwycone `console`) i rozszerza stub Supabase o łańcuch `.from(...).insert(...).select(...).single()`; pokrywa: brak użytkownika → `/auth/signin`, zły formularz, brak klienta Supabase, sukces klienta (payload bez `user_id`, redirect na stronę klienta i wariant `return=vehicle`), sukces auta, `23505` → duplikat numeru, `23503`/`42501` → brak klienta, brak danych PII w logach i obecność `operation.completed` na sukcesie. `middleware.test.ts` dostaje przypadki anonimowego `GET`/`POST` na `/api/clients` i `/api/vehicles` → 302 `/auth/signin` z nagłówkami oraz przepuszczenie zalogowanego.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.

#### Manual Verification:

- Przejście API pokrywa niepoprawny formularz, duplikat numeru, cudzego klienta i sukces; każdy przypadek kończy się polskim komunikatem i poprawnym redirectem.
- Logi żądania nie zawierają imion, telefonów, marek, modeli ani numerów rejestracyjnych; zawierają tylko nazwę operacji, kody błędów i identyfikatory UUID, a odpowiedzi zachowują `X-Request-Id` i `Server-Timing`.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że kontrakt zapisu i komunikaty są akceptowalne, przed budową ekranów.

---

## Phase 3: Ekrany produktu

### Overview

Ta faza zamienia API w widoczną pętlę produktu: panel prowadzi do list, formularze tworzą dane, a strona klienta łączy klienta z jego autami w obie strony. Wszystkie strony są serwerowe, po polsku i bez nowych wysp React.

### Changes Required:

#### 1. Lista klientów

**File**: `src/pages/clients/index.astro` (nowy)

**Intent**: Pokazać wszystkich klientów właściciela z liczbą aut i wejściem w stronę klienta.

**Contract**: Strona czyta `Astro.locals.user`, tworzy klienta Supabase i w `withOperation(logger, { name: "records.clients.list" }, ...)` pobiera `clients` (`id`, `full_name`, `phone`) posortowane po `full_name` oraz `vehicles` (`client_id`) do policzenia aut. Przy błędzie zapytania loguje tylko `errorCode` i renderuje polski alert. Renderuje `<Layout title="Klienci — Warsztatex">`, nagłówek „Klienci”, link „Dodaj klienta” do `/clients/new`, listę kart z nazwą, telefonem i linkiem „Auta: N” do `/clients/<id>` oraz pusty stan „Nie masz jeszcze klientów.” z CTA.

#### 2. Formularz klienta

**File**: `src/pages/clients/new.astro` (nowy)

**Intent**: Pozwolić dodać klienta bez klientowego JavaScriptu, z natywną walidacją i polskimi komunikatami serwera.

**Contract**: `<Layout title="Dodaj klienta — Warsztatex">`; formularz `POST /api/clients` z polami `full_name` (etykieta „Imię i nazwisko”, `required`, `maxlength="120"`, `autocomplete="name"`) i `phone` („Telefon”, `required`, `maxlength="40"`, `inputmode="tel"`, `autocomplete="tel"`), ukrytym `return` równym `vehicle`, gdy `Astro.url.searchParams.get("return") === "vehicle"`, przyciskiem „Zapisz klienta” i linkiem powrotu do `/clients`. Błąd z `?error=` przechodzi przez `normalizeRecordErrorMessage` i renderuje się jako `role="alert"`.

#### 3. Strona klienta

**File**: `src/pages/clients/[id].astro` (nowy)

**Intent**: Dać jedno miejsce łączące klienta z jego autami i punkt startowy dodawania auta z preselekcją.

**Contract**: `Astro.params.id` jest walidowany jako UUID (niepoprawny format kończy się 404 bez zapytania); strona pobiera klienta `.eq("id", id).maybeSingle()` i jego auta `.eq("client_id", id)` posortowane po `make`, `model`, `registration_number`, każde w `withOperation`. Brak klienta (także cudzy ukryty przez RLS) ustawia `Astro.response.status = 404` i renderuje kartę „Nie znaleziono klienta” z linkiem do `/clients`. Znaleziony klient: nazwa, telefon, link „Dodaj auto” do `/vehicles/new?client=<id>`, lista aut (marka, model, numer rejestracyjny) i pusty stan „Ten klient nie ma jeszcze aut.”; obsługa `?info=created` i `?info=vehicle-created` przez allowlistę.

#### 4. Lista aut

**File**: `src/pages/vehicles/index.astro` (nowy)

**Intent**: Pokazać wszystkie auta właściciela z jednoznacznym przejściem do właściciela.

**Contract**: Pobiera auta (`id`, `make`, `model`, `registration_number`, `client_id`) posortowane po `make`, `model`, `registration_number` oraz klientów (`id`, `full_name`), łączy je w JS po `client_id` (bez embedowania przez composite FK). Każdy wiersz pokazuje markę i model, numer rejestracyjny oraz link do właściciela `/clients/<client_id>`; CTA „Dodaj auto” do `/vehicles/new`; pusty stan „Nie masz jeszcze aut.”; błędy zapytań logowane po `errorCode` i pokazywane jako polski alert.

#### 5. Formularz auta

**File**: `src/pages/vehicles/new.astro` (nowy)

**Intent**: Pozwolić dodać auto do istniejącego klienta, z pustym stanem i powrotem do formularza po utworzeniu pierwszego klienta.

**Contract**: Pobiera klientów posortowanych po `full_name`. Gdy lista jest pusta, renderuje komunikat i link `/clients/new?return=vehicle` zamiast formularza. Formularz `POST /api/vehicles` ma `<select name="client_id" required>` z etykietą „Klient”, opcje `full_name`, preselekcję z `?client=<id>` tylko gdy identyfikator występuje na liście, pola `make` („Marka”, `maxlength="80"`), `model` („Model”, `maxlength="80"`) i `registration_number` („Numer rejestracyjny”, `maxlength="16"`, `autocomplete="off"`), przycisk „Zapisz auto” i link powrotu. Obsługuje `?error=` i `?info=client-created` przez allowlisty.

#### 6. Panel jako hub

**File**: `src/pages/dashboard.astro`

**Intent**: Zastąpić placeholder wejściem do dwóch list, zachowując e-mail i wylogowanie.

**Contract**: Dodaj linki „Klienci” → `/clients` i „Auta” → `/vehicles` w stylu istniejących przycisków (primary/secondary), z krótkim opisem; nie dodawaj list ani formularzy do panelu. Zachowaj obsługę `?error=` i formularz wylogowania.

#### 7. Ochrona stron w middleware

**File**: `src/middleware.ts`

**Intent**: Objąć nowe strony regułą logowania razem z ich podtrasami.

**Contract**: Dodaj `"/clients"` i `"/vehicles"` do `PROTECTED_ROUTES`; prefiks obejmuje `/clients/new`, `/clients/<id>`, `/vehicles/new`. Nie zmieniaj zachowania `/dashboard` ani `/auth/*`.

#### 8. Testy middleware dla nowych stron

**File**: `src/middleware.test.ts`

**Intent**: Udowodnić, że anonimowy użytkownik nie zobaczy list ani formularzy, a zalogowany przechodzi.

**Contract**: Dodaj przypadki anonimowego `GET /clients`, `/clients/new`, `/clients/<uuid>`, `/vehicles`, `/vehicles/new` → 302 `/auth/signin` z `X-Request-Id` i `Server-Timing`, oraz zalogowanego → `next` wołane i odpowiedź 200. Zachowaj istniejące testy.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą, w tym nowe przypadki middleware: `npm test`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.

#### Manual Verification:

- Ścieżka klienta działa: dodanie klienta prowadzi na jego stronę, lista klientów pokazuje wpis z liczbą aut, a panel linkuje do obu list.
- Ścieżka auta działa: dodanie auta z preselekcją klienta, duplikat numeru pokazuje polski komunikat, lista aut pokazuje właściciela, a przejścia klient ↔ auto działają w obie strony.
- Puste stany i polski interfejs są poprawne: brak klientów pokazuje pusty stan z powrotem do formularza auta, nieznany identyfikator klienta daje 404, a etykiety i tytuły są po polsku.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że pełna pętla klient → auto → listy działa i wygląda poprawnie, przed smoke i dokumentacją.

---

## Phase 4: Smoke, dokumentacja i weryfikacja

### Overview

Ta faza domyka zmianę: smoke pokrywa zapis klienta i auta na zbudowanej aplikacji, dokumentacja opisuje nowy stan, a pełny zestaw kontroli potwierdza gotowość do przeglądu implementacji.

### Changes Required:

#### 1. Smoke przepływu klientów i aut

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić na żywym serwerze, że zapis klienta i auta, unikalność numeru i ochrona API działają razem z auth i nagłówkami observability, bez nowych zależności.

**Contract**: Po krokach logowania dodaj: `GET /clients`, `/vehicles`, `/clients/new`, `/vehicles/new` → 200 z nagłówkami; `POST /api/clients` z unikalną nazwą i telefonem → 302 z `Location` zaczynającym się `/clients/`; odczytaj UUID z `Location` i sprawdź `GET /clients/<id>` → 200 z nazwą klienta; `POST /api/vehicles` z `client_id`, marką, modelem i unikalnym numerem → 302 `/clients/<id>?info=vehicle-created`; `GET /clients/<id>` zawiera numer, a `GET /vehicles` zawiera numer i nazwę właściciela; ponowny `POST /api/vehicles` z tym samym numerem w innym formacie → 302 `/vehicles/new?error=`; po wylogowaniu `POST /api/clients` → 302 `/auth/signin`. Zachowaj istniejące kroki, zerową liczbę zależności i asercje nagłówków.

#### 2. README

**File**: `README.md`

**Intent**: Opisać rzeczywisty stan po S-02, żeby człowiek i agent nie opierali się na informacji, że klienci i auta są planowani.

**Contract**: W statusie „Zaimplementowane” dodaj klientów i auta (dodawanie, listy, strona klienta, izolacja RLS); w „Planowane” pozostaw usługi, edycję/usuwanie, AI i STT. W sekcji zakresu opisz dodawanie i przeglądanie klientów/aut. W strukturze projektu dodaj strony `src/pages/clients/**`, `src/pages/vehicles/**`, trasy `src/pages/api/clients.ts` i `vehicles.ts`, moduł `src/lib/records.ts` i nowy plik pgTAP. W tabeli tras dodaj `/clients`, `/clients/new`, `/clients/[id]`, `/vehicles`, `/vehicles/new`, `/api/clients`, `/api/vehicles` i informację o ochronie middleware. W opisie bazy dodaj `public.clients` i `public.vehicles` z composite FK i unikalnym numerem rejestracyjnym; w testach dopisz nowe pliki i kroki smoke; pozostaw procedurę ręcznej migracji produkcyjnej.

#### 3. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Zaktualizować stan projektu i dopisać regułę, której przyszły agent nie wywnioskuje z kodu: błędy PostgREST przy danych produktowych mogą zawierać PII i nie wolno logować ich w całości.

**Contract**: W pierwszym akapicie zmień „clients, vehicles, services, AI search and speech-to-text are still planned” na stan po S-02 (klienci i auta zaimplementowani; usługi, edycja/usuwanie, AI i STT planowane). W `Critical rules` dopisz zasadę logowania błędów zapytań produktowych wyłącznie przez kody (`errorCode`/`errorStatus`), bez `message`/`details`/`serializeError`. W sekcji o middleware wymień nowe chronione prefiksy (`/clients`, `/vehicles`, `/api/clients`, `/api/vehicles`). Nie zmieniaj pozostałych reguł.

#### 4. Weryfikacja końcowa

**Files**: brak zmian — uruchomienie zestawu kontroli.

**Intent**: Potwierdzić, że zmiana spełnia kryteria S-02 na poziomie bazy, kodu, builda i rzeczywistego przepływu HTTP.

**Contract**: Uruchom po kolei `npx astro sync`, `npm run lint`, `npm test`, `npx astro check`, `npm run build`, `npm run db:reset`, `npm run db:test`, `npm run db:types` i sprawdź brak diffu typów, a następnie smoke na lokalnym Supabase (zgodnie z lekcją projektu użyj WSL Docker, jeśli Docker nie działa bezpośrednio na Windows). Sprawdź w logach, że nie pojawiają się nazwiska, telefony, marki, modele ani numery rejestracyjne.

### Success Criteria:

#### Automated Verification:

- Lint przechodzi: `npm run lint`.
- Testy jednostkowe przechodzą: `npm test`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.
- Build przechodzi: `npm run build`.
- Pakiet bazy przechodzi bez diffu typów: `npm run db:reset && npm run db:test && npm run db:types`.
- Smoke przechodzi z krokami CRUD: `BASE_URL=http://localhost:4321 npm run smoke`.

#### Manual Verification:

- README i AGENTS.md poprawnie opisują klientów i auta, trasy, tabele, testy oraz ręczną migrację produkcyjną.
- Pełny przegląd na preview i w logach potwierdza polski interfejs, brak PII, obecność nagłówków `X-Request-Id`/`Server-Timing` i działający przepływ klient → auto → listy.

**Implementation Note**: Po tej fazie zmiana jest gotowa do przeglądu implementacji; zatrzymaj się po akceptację dokumentacji i pełnego przejścia.

---

## Testing Strategy

### Unit Tests:

- `src/lib/records.test.ts`: przycinanie i limity pól klienta/auta, walidacja UUID klienta, mapowanie kodów `23505`/`23503`/`42501`, allowlisty komunikatów błędu i informacji.
- `src/lib/record-routes.test.ts`: guard użytkownika, brak konfiguracji Supabase, błędne formularze, sukcesy z poprawnymi redirectami i payloadami, duplikat numeru, cudzy klient, brak PII w logach, `operation.completed`.
- `src/middleware.test.ts`: ochrona `/clients`, `/clients/new`, `/clients/[id]`, `/vehicles`, `/vehicles/new`, `/api/clients`, `/api/vehicles`; zachowanie nagłówków i logów.

### Integration Tests:

- `supabase/tests/database/clients_vehicles_test.sql`: izolacja SELECT, blokada cudzego klienta (`23503`) i cudzego `user_id` (`42501`), duplikat numeru między formatami (`23505`), ten sam numer na innym koncie, domyślne `user_id`, kaskady klienta i użytkownika, brak dostępu dla anon.
- `supabase/tests/database/rls_guard_test.sql`: automatyczna kontrola szablonu nowych tabel (RLS, polityki, `user_id`, FK, indeks) bez zmian w guardzie.
- Smoke HTTP: zapis klienta i auta, odczyt list i strony klienta, duplikat numeru, ochrona API po wylogowaniu, nagłówki observability.

### Manual Testing Steps:

1. Uruchom `npm run db:reset`, `npm run db:test`, `npm run db:types` i potwierdź czysty diff typów.
2. Uruchom `npm run dev` z lokalnym Supabase i zaloguj się; sprawdź linki „Klienci” i „Auta” w panelu.
3. Dodaj klienta bez auta; sprawdź redirect na stronę klienta, listę klientów i pusty stan aut.
4. Z pustego stanu `/vehicles/new` przejdź do formularza klienta z `return=vehicle`, zapisz klienta i sprawdź powrót do formularza auta z preselekcją.
5. Dodaj auto; sprawdź listę aut, link do właściciela i przejście z powrotem na stronę klienta.
6. Spróbuj dodać drugie auto z tym samym numerem w innym formacie; sprawdź polski komunikat i brak zapisu.
7. Wyloguj się i spróbuj wejść na `/clients`, `/vehicles` oraz wysłać `POST /api/clients`; sprawdź redirect na logowanie.
8. Sprawdź logi serwera pod kątem braku nazwisk, telefonów, marek, modeli i numerów rejestracyjnych oraz obecności `X-Request-Id`/`Server-Timing`.

## Performance Considerations

- Każda tabela ma indeks na `user_id`, a `vehicles` dodatkowo na `client_id`; RLS filtruje po `user_id`, a widok klienta pobiera auta po `client_id`.
- Unikalny indeks numeru rejestracyjnego jest wyrażeniowy i obejmuje `user_id`, więc walidacja duplikatu jest po stronie bazy i nie wymaga dodatkowego zapytania.
- Listy wykonują dwa zapytania (klienci + auta lub auta + klienci) i grupują w JS, unikając N+1 i kruchego embedowania przez composite FK; przy limicie `max_rows = 1000` jest to wystarczające dla MVP.
- Brak paginacji w S-02 jest świadomą decyzją; przy większej historii trzeba ją dodać wraz z sortowaniem po stronie bazy.

## Migration Notes

- Migracja jest addytywna i forward-only; nie zmienia istniejącej migracji bazowej ani seeda. Produkcja wymaga ręcznego `npx supabase link --project-ref <ref>` i `npx supabase db push` po zielonym CI.
- Nowe tabele nie mają danych do backfillu; `supabase db reset` odtwarza je wyłącznie z migracji, a testy pgTAP działają w transakcjach i rollbackują fixture.
- `vehicles` ma dwie ścieżki kaskady: bezpośrednią `user_id → auth.users` i pośrednią przez `clients`; obie są zamierzone i sprawdzone testem.
- Zmiana numeru rejestracyjnego w przyszłej edycji (S-05) musi respektować unikalny indeks; usunięcie klienta (S-06) kaskaduje jego auta, co jest zgodne z relacją, ale wymaga potwierdzenia w UI w tamtym wycinku.
- `src/lib/database.types.ts` jest generowany; commit zawiera wynik `npm run db:types` po migracji.

## References

- PRD: `context/foundation/prd.md` — FR-003/FR-004/FR-006 (`:70-90`), warunki ochronne (`:40-45`), izolacja danych (`:116-122`), NFR o polskim interfejsie (`:105`).
- Roadmapa: `context/foundation/roadmap.md` — S-02 (`:47`, `:108-118`), zależności S-01/F-01 i kolejność S-03.
- Wzorzec danych: `supabase/migrations/README.md:21-53` (szablon właścicielski) i `:64-79` (composite FK dla tabel powiązanych).
- Poprzedni plan fundamentu: `context/archive/2026-12-12-owner-scoped-data-baseline/plan.md` — testy pgTAP i guard RLS.
- Wzorce API i logowania: `src/pages/api/auth/signin.ts:6-40`, `src/lib/observability.ts:195-223`, `src/lib/auth-routes.test.ts:48-117`.
- Middleware i trasy chronione: `src/middleware.ts:12,52-89`, `src/middleware.test.ts:15-80`.
- UI i styl: `src/pages/dashboard.astro:9-32`, `src/pages/auth/signin.astro:10-28`, `src/components/auth/FormField.tsx:5-66`.
- CI i typy: `.github/workflows/ci.yml:52-59`, `scripts/db-types.mjs:8-25`.
- Smoke: `scripts/smoke.mjs:23-133`.
- Lekcje projektu: `context/foundation/lessons.md` — polska konwersacja, WSL Docker do testów, mechaniczne weryfikacje po stronie agenta.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Model danych i izolacja

#### Automated

- [x] 1.1 Migracja i seed aplikują się od zera bez błędów: `npm run db:reset` — ab040e2
- [x] 1.2 Testy pgTAP przechodzą, w tym nowy plik i guard: `npm run db:test` — ab040e2
- [x] 1.3 Typy są świeże i idempotentne: `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts` — ab040e2
- [x] 1.4 Lint przechodzi: `npm run lint` — ab040e2
- [x] 1.5 Typecheck przechodzi: `npx astro sync && npx astro check` — ab040e2

#### Manual

- [x] 1.6 Migracja zawiera obie tabele z `user_id`, FK cascade, indeksami, RLS i czterema politykami; `vehicles` ma composite FK i unikalny indeks numeru rejestracyjnego — ab040e2
- [x] 1.7 Wyjście `pg_prove` kończy się `Result: PASS`, a testy działają w transakcji z rollbackiem i nie zostawiają danych — ab040e2

### Phase 2: API zapisu klienta i auta

#### Automated

- [x] 2.1 Testy jednostkowe przechodzą: `npm test` — d69f8e2
- [x] 2.2 Lint przechodzi: `npm run lint` — d69f8e2
- [x] 2.3 Typecheck przechodzi: `npx astro sync && npx astro check` — d69f8e2
- [x] 2.4 Build przechodzi: `npm run build` — d69f8e2

#### Manual

- [x] 2.5 Przejście API pokrywa niepoprawny formularz, duplikat numeru, cudzego klienta i sukces; każdy przypadek kończy się polskim komunikatem i poprawnym redirectem — d69f8e2
- [x] 2.6 Logi żądania nie zawierają imion, telefonów, marek, modeli ani numerów rejestracyjnych; zawierają tylko nazwę operacji, kody błędów i identyfikatory UUID, a odpowiedzi zachowują `X-Request-Id` i `Server-Timing` — d69f8e2

### Phase 3: Ekrany produktu

#### Automated

- [x] 3.1 Testy jednostkowe przechodzą, w tym nowe przypadki middleware: `npm test` — 2df8eb3
- [x] 3.2 Lint przechodzi: `npm run lint` — 2df8eb3
- [x] 3.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 2df8eb3
- [x] 3.4 Build przechodzi: `npm run build` — 2df8eb3

#### Manual

- [x] 3.5 Ścieżka klienta działa: dodanie klienta prowadzi na jego stronę, lista klientów pokazuje wpis z liczbą aut, a panel linkuje do obu list — 2df8eb3
- [x] 3.6 Ścieżka auta działa: dodanie auta z preselekcją klienta, duplikat numeru pokazuje polski komunikat, lista aut pokazuje właściciela, a przejścia klient ↔ auto działają w obie strony — 2df8eb3
- [x] 3.7 Puste stany i polski interfejs są poprawne: brak klientów pokazuje pusty stan z powrotem do formularza auta, nieznany identyfikator klienta daje 404, a etykiety i tytuły są po polsku — 2df8eb3

### Phase 4: Smoke, dokumentacja i weryfikacja

#### Automated

- [x] 4.1 Lint przechodzi: `npm run lint` — 9a69ead
- [x] 4.2 Testy jednostkowe przechodzą: `npm test` — 9a69ead
- [x] 4.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 9a69ead
- [x] 4.4 Build przechodzi: `npm run build` — 9a69ead
- [x] 4.5 Pakiet bazy przechodzi bez diffu typów: `npm run db:reset && npm run db:test && npm run db:types` — 9a69ead
- [x] 4.6 Smoke przechodzi z krokami CRUD: `BASE_URL=http://localhost:4321 npm run smoke` — 9a69ead

#### Manual

- [x] 4.7 README i AGENTS.md poprawnie opisują klientów i auta, trasy, tabele, testy oraz ręczną migrację produkcyjną — 9a69ead
- [x] 4.8 Pełny przegląd na preview i w logach potwierdza polski interfejs, brak PII, obecność nagłówków `X-Request-Id`/`Server-Timing` i działający przepływ klient → auto → listy — 9a69ead
