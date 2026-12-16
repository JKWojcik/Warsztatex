# Poprawianie zapisanych danych klientów, aut i usług (S-05) — plan implementacji

## Overview

S-05 z roadmapy domyka brakujące ogniwo codziennej pracy: właściciel może poprawić zapisane dane klienta, auta i usługi bez usuwania i ponownego tworzenia rekordów (FR-007). Zmiana dodaje trzy serwerowe strony edycji z zachowaniem wpisanych wartości przy błędzie walidacji, wejścia z list i stron szczegółów oraz testy izolacji UPDATE. Nie zmienia schematu bazy — polityki `update` i ograniczenia już istnieją — i nie obejmuje usuwania (S-06).

## Current State Analysis

- Aplikacja ma pełny przepływ tworzenia dla trzech encji, ale zero UI i logiki edycji. FR-007 z PRD (`context/foundation/prd.md:85-88`) jest niezrealizowany; roadmapa S-05 (`context/foundation/roadmap.md:144-154`) czekała na S-02/S-03, które są `done`.
- Polityki `update` są gotowe i egzekwowane przez RLS, lecz nieużywane: klienci (`supabase/migrations/20261215110307_clients_and_vehicles.sql:24-27`), auta (`:69-72`), usługi (`supabase/migrations/20261215142106_services_history.sql:33-36`). `with check` odrzuca zmianę `user_id` (`42501`), a composite FK pilnuje, by auto nie wskazało cudzego klienta.
- Walidacja i komunikaty są współdzielone: `parseClientForm`, `parseVehicleForm`, `parseServiceForm` (`src/lib/records.ts:117-183`), `mapRecordError` (`:299-311`), allowlisty błędów i info (`:46-61`). Parsery zwracają jednak wyłącznie `ok/error` — nie ma czytników surowych wartości potrzebnych do odtworzenia formularza po błędzie.
- Wzorzec zapisu: trasy `POST` w `src/pages/api/` parsują `formData()` i przekierowują z `?error=` (`src/pages/api/clients.ts:12-66`, `vehicles.ts:13-74`, `services.ts:13-73`). Sesje Astro są wyłączone (`astro.config.mjs:12`), więc redirect nie może bezpiecznie przenieść wpisanych wartości (PII w URL); edycja wymaga innego kontraktu niż create.
- Strony szczegółów pokazują dane i listy zależne: klient (`src/pages/clients/[id].astro:69-160`), auto z historią usług (`src/pages/vehicles/[id].astro:110-248`). Listy mają klikalne wiersze i sortowanie: klienci (`src/pages/clients/index.astro:262-277`), auta (`src/pages/vehicles/index.astro:282-297`); `ClickableRows` ignoruje kliknięcia w `a/button/...` (`src/components/records/ClickableRows.astro:20`), więc link „Edytuj” w wierszu nie koliduje z nawigacją.
- Kolumny `*_sort` są generowane (`supabase/migrations/20261215203000_list_sort_columns.sql:30-36`, `20261215213000_list_views_and_description_sort.sql:37-38`) — zmiana nazwy/marki/opisu automatycznie poprawia sortowanie, ale tych kolumn nie wolno wysyłać w `update`.
- Komunikaty po zapisie działają przez kody `info` i allowlistę w `normalizeRecordInfoMessage` (`src/lib/records.ts:56-61`), a strony szczegółów filtrują dozwolone kody (`clients/[id].astro:168-170`, `vehicles/[id].astro:258-260`).
- Middleware chroni prefiksy `startsWith` (`src/middleware.ts:12-20`), więc nowe trasy `/clients/[id]/edit`, `/vehicles/[id]/edit`, `/services/[id]/edit` są automatycznie chronione; nie trzeba zmieniać `PROTECTED_ROUTES`.
- Testy: Vitest testuje czyste moduły i trasy API przez import handlerów (`src/lib/records.test.ts`, `record-routes.test.ts`, `service-routes.test.ts`), a strony `.astro` nie są importowalne w Vitest — logika update musi więc trafić do modułu `.ts`. pgTAP wzoruje izolację na `supabase/tests/database/owner_isolation_test.sql:44-116`; smoke ma kroki zapisu za `SMOKE_WRITE_STEPS=1` (`scripts/smoke.mjs:5`, `.github/workflows/ci.yml:61-67`).
- Brak `updated_at` i brak wersjonowania — decyzja: bez zmian schematu; edycja jest „ostatni zapis wygrywa” przy jednym właścicielu konta.
- Logowanie podlega regule PII z `AGENTS.md`: dla zapytań produktowych wolno logować wyłącznie nazwę operacji i `errorCode` (`src/lib/records.ts:289-297`); wartości formularzy (nazwisko, telefon, marka, model, numer, opis) nigdy nie trafiają do logów.
- Lekcje projektu (`context/foundation/lessons.md`): rozmowa i interfejs po polsku, testy bazy przez WSL Docker, mechaniczne weryfikacje po stronie agenta, review przed pushem.

## Desired End State

Zalogowany właściciel może wejść w edycję klienta z listy klientów, strony klienta, listy aut (dla auta), strony auta (także z wiersza usługi) i w każdej z trzech encji zobaczyć formularz wypełniony zapisanymi danymi. Po zapisie wraca na stronę szczegółów z polskim komunikatem („Dane klienta zostały zaktualizowane.”, „Dane auta zostały zaktualizowane.”, „Usługa została zaktualizowana.”) i widzi nowe wartości. Błędne dane (za długie pole, przyszła data, duplikat numeru rejestracyjnego) pokazują polski komunikat i zachowują wpisane wartości — nic nie ginie i nic nie zapisuje się po cichu. Auto można przepisać do innego klienta wraz z całą historią usług; usługa zmienia wyłącznie datę i opis. Nieznany lub cudzy identyfikator daje 404 i nie zmienia danych. Nie zmienia się schemat bazy, typy pozostają świeże, a testy jednostkowe, pgTAP, lint, typecheck, build i smoke przechodzą.

### Key Discoveries:

- Polityki `update` i composite FK już egzekwują izolację — implementacja nie potrzebuje migracji; trzeba natomiast sprawdzić zwracany wiersz, bo RLS przy cudzym rekordzie kończy `update` sukcesem z zerem wierszy, a nie błędem (`owner_isolation_test.sql:63-69`).
- Zachowanie wartości przy błędzie wymaga obsługi `POST` w samej stronie edycji: sesje są wyłączone, a redirect z `?error=` przeniósłby tylko komunikat, nie dane. Create-flow pozostaje w `/api/*`; edycja świadomie odbiega od tego wzorca.
- `ClickableRows` nie przechwytuje kliknięć w linki (`ClickableRows.astro:20`), więc kolumna „Edytuj” może współistnieć z klikalnym wierszem bez zmian w komponencie.
- Generowane kolumny `*_sort` mają w typach `Update.*?: never` (`src/lib/database.types.ts:16-18,30-32,56-58`); wysłanie ich w payloadzie byłoby błędem typów, a baza i tak je przelicza.
- `parseServiceForm` wymaga `vehicle_id`, którego edycja usługi nie zmienia. Rozdzielenie walidacji na `parseServiceFields` (data + opis) i złożenie z powrotem w `parseServiceForm` pozwala uniknąć ukrytego pola `vehicle_id`, które i tak nie może być zaufane.
- Testy stron `.astro` nie istnieją w repo; nowe funkcje update trafiają do `src/lib/record-updates.ts`, testowanego jak trasy API (stub łańcucha Supabase), a pełny przepływ pokrywa smoke.
- `info` po zapisie jest allowlistowany po stronie strony szczegółów; nowe kody `client-updated`/`vehicle-updated`/`service-updated` muszą zostać dodane zarówno do mapy w `records.ts`, jak i do warunków w dwóch stronach szczegółów.

## What We're NOT Doing

- Nie dodajemy usuwania rekordów ani potwierdzeń usuwania — to S-06.
- Nie dodajemy przenoszenia usługi do innego auta; edycja usługi obejmuje wyłącznie datę i opis.
- Nie dodajemy `updated_at`, audytu zmian, historii wersji ani wskaźnika „Edytowano” — decyzja: bez zmian schematu.
- Nie dodajemy blokad optymistycznych ani wykrywania konfliktów; przy jednym właścicielu konta obowiązuje ostatni zapis.
- Nie dodajemy edycji inline, modali ani wysp React; wyłącznie osobne strony SSR.
- Nie dodajemy tras API dla update; create-flow w `src/pages/api/` zostaje bez zmian.
- Nie dodajemy nowych stron szczegółów usługi ani globalnej listy `/services`.
- Nie zmieniamy schematu bazy, migracji, seeda, `database.types.ts`, `wrangler.jsonc`, konfiguracji auth/observability ani middleware.
- Nie dodajemy nowych zależności ani bibliotek UI.
- Nie dodajemy edycji z poziomu wyszukiwania AI ani osi czasu (S-04/S-07).

## Implementation Approach

Najpierw powstaje testowalna warstwa wspólna: czytniki surowych wartości formularzy, trzy komunikaty sukcesu i moduł `record-updates.ts` z trzema funkcjami update (payload, filtr `id`, mapowanie błędów, zero wierszy = not found). Druga, trzecia i czwarta faza to pionowe wycinki po jednej encji: strona `[id]/edit` obsługująca GET i POST, linki wejścia w istniejących listach i stronach szczegółów oraz komunikat po zapisie. Piąta faza dokłada pgTAP dla UPDATE, rozszerza smoke o edycję i zachowanie wartości przy błędzie, aktualizuje README/AGENTS i uruchamia pełny zestaw kontroli. RLS pozostaje jedyną granicą bezpieczeństwa — update zawsze filtruje po `id` z adresu, nigdy po danych z formularza, a `user_id` nie jest wysyłany.

## Critical Implementation Details

- **POST w stronie edycji, nie w API** — przy błędzie walidacji strona renderuje się ponownie z wartościami z formularza i statusem 400 (błąd zapisu 500); przy sukcesie kończy `Astro.redirect(..., 303)`. Nie przenoś tego do `/api/*`, bo redirect zgubiłby wpisane dane, a sesje są wyłączone.
- **Zero wierszy to nie błąd** — `update(...).eq("id", id).select("id").maybeSingle()` przy cudzym lub usuniętym rekordzie zwraca `data: null, error: null`. Traktuj to jako not found i renderuj 404; nie pokazuj formularza dla rekordu, którego nie ma.
- **Payload bez kolumn technicznych** — nigdy nie wysyłaj `user_id` ani `*_sort`; RLS i composite FK same dopilnują właściciela, a kolumny sortowania są generowane.
- **Linki edycji muszą być `<a>`** — `ClickableRows` reaguje na klik w `tr[data-href]` i ignoruje tylko elementy interaktywne; przycisk/span z `onclick` zostałby przechwycony albo wymagał nowego JS.
- **PII** — loguj wyłącznie `operation` i `errorCode`; nigdy `message`, `details`, `hint`, `serializeError` ani wartości formularza. Dotyczy to także komunikatu o duplikacie rejestracji, który w `details` zawiera numer.
- **Kontekst formularza** — strona edycji auta ładuje listę klientów (jak `/vehicles/new`), a strona edycji usługi ładuje rekord usługi i kontekst auta także przy POST, bo z nich bierze `vehicle_id` do redirectu; wartości z formularza nie są zaufane poza walidacją.
- **Komunikaty po zapisie** — dodaj kody do mapy info i do warunków `infoMessage` na stronach szczegółów; bez tego redirect z `?info=...-updated` zostanie po cichu zignorowany.
- **Parse precedence** — `parseServiceFields` waliduje opis przed datą, a `parseServiceForm` najpierw auto; zachowuje to dotychczasowe komunikaty (pusty opis → „Nieprawidłowe dane formularza.”, przyszła data → komunikat daty).

## Phase 1: Wspólna warstwa edycji i komunikaty

### Overview

Ta faza dostarcza fundament bez widocznej zmiany UI: czytniki wartości formularzy (także niepoprawnych), komunikaty sukcesu i testowalny moduł aktualizacji dla trzech encji. Po jej zakończeniu strony edycji są cienką warstwą prezentacji.

### Changes Required:

#### 1. Czytniki wartości i komunikaty w module rekordów

**File**: `src/lib/records.ts`

**Intent**: Udostępnić surowe, przycięte wartości formularza do ponownego renderowania po błędzie oraz dodać polskie komunikaty potwierdzenia edycji.

**Contract**:

- Wyeksportuj interfejsy `ClientFormValues` i `VehicleFormValues` (`ServiceFormValues` już jest eksportowany).
- Dodaj eksportowane czytniki: `readClientInput(form)`, `readVehicleInput(form)`, `readServiceFieldsInput(form)` zwracający `{ serviceDate, description }` oraz `readServiceInput(form)` składający `vehicle_id` z polami. Czytniki przycinają spacje i zwracają puste stringi dla brakujących pól — nie walidują.
- Przebuduj `parseClientForm`, `parseVehicleForm` i `parseServiceForm` tak, aby walidowały wynik czytników (zachowanie i komunikaty bez zmian). Dodaj `parseServiceFields(form, today)`: najpierw opis (długość), potem data (kalendarz, nie później niż `today`); `parseServiceForm` = walidacja UUID auta + `parseServiceFields`.
- Dodaj stałe `CLIENT_UPDATED_MESSAGE` („Dane klienta zostały zaktualizowane.”), `VEHICLE_UPDATED_MESSAGE` („Dane auta zostały zaktualizowane.”), `SERVICE_UPDATED_MESSAGE` („Usługa została zaktualizowana.”) i wpisy `client-updated`, `vehicle-updated`, `service-updated` w `RECORD_INFO_MESSAGES`. Nie zmieniaj istniejących allowlist błędów.

#### 2. Moduł aktualizacji rekordów

**File**: `src/lib/record-updates.ts` (nowy)

**Intent**: Odizolować wywołania Supabase i mapowanie błędów od stron `.astro`, żeby kontrakt update był testowalny w Vitest.

**Contract**:

- Eksportuj `type RecordUpdateResult = { status: "updated" } | { status: "not_found" } | { status: "failed"; message: string }`.
- Trzy funkcje przyjmujące typowanego klienta (`SupabaseClient<Database>` z `@supabase/supabase-js` — import wyłącznie typu), `id` i wartości formularza:
  - `updateClientRecord` → `update({ full_name, phone }).eq("id", id).select("id").maybeSingle()`;
  - `updateVehicleRecord` → payload `{ client_id, make, model, registration_number }`;
  - `updateServiceRecord` → payload `{ service_date, description }` (bez `vehicle_id`).
- `error` → `{ status: "failed", message: mapRecordError(error, "client" | "vehicle" | "service") }`; `data === null` → `not_found`; w przeciwnym razie `updated`.
- Payload nigdy nie zawiera `user_id` ani kolumn `*_sort`.

#### 3. Testy jednostkowe warstwy edycji

**File**: `src/lib/record-updates.test.ts` (nowy)

**Intent**: Zablokować kontrakt update: poprawny payload, filtr po `id`, rozpoznanie zera wierszy i mapowanie kodów błędów.

**Contract**: Stub łańcucha `update().eq().select().maybeSingle()` jak w `src/lib/record-routes.test.ts:50-81`. Przypadki: sukces każdej encji (przechwycone `table`, `values`, kolumna i wartość `eq`, wybrane kolumny); `data: null` → `not_found`; dla auta `23505` → komunikat duplikatu; `23503`/`42501` → komunikat brakującego klienta/auta; `XX000` → „Nie udało się zapisać danych…”; brak `user_id` i `*_sort` w payloadzie.

#### 4. Testy czytników i komunikatów

**File**: `src/lib/records.test.ts`

**Intent**: Pokryć nowe API modułu bez zmiany istniejących zachowań parserów.

**Contract**: Testy `readClientInput`/`readVehicleInput`/`readServiceInput`/`readServiceFieldsInput` (przycinanie, brakujące pola → `""`, zachowanie niepoprawnej daty w surowej wartości); `parseServiceFields` (opis pusty → invalid form, przyszła data → data invalid, poprawna data + opis → ok); mapowanie nowych kodów info i odrzucanie nieznanych; istniejące testy parserów przechodzą bez modyfikacji oczekiwań.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/records.test.ts src/lib/record-updates.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`

**Implementation Note**: Po tej fazie nie ma jeszcze zmian UI; przejdź dalej po zielonych kontrolach automatycznych.

---

## Phase 2: Edycja klienta

### Overview

Ta faza dodaje pierwszą widoczną edycję: stronę `/clients/[id]/edit` z zachowaniem wpisanych wartości przy błędzie i wejściami z listy klientów oraz ze strony klienta.

### Changes Required:

#### 1. Strona edycji klienta

**File**: `src/pages/clients/[id]/edit.astro` (nowy)

**Intent**: Umożliwić poprawę imienia/nazwiska i telefonu klienta z pełną walidacją serwerową i bez utraty wpisanych danych.

**Contract**:

- Parametr `id` walidowany przez `isUuid`; niepoprawny → stan 404 z linkiem do `/clients`.
- Brak `user`/`createClient` → redirect `/auth/signin` (jak w istniejących stronach).
- GET: `withOperation(logger, { name: "records.client_edit.view" })` pobiera `id, full_name, phone` po `id` przez `maybeSingle`; błąd → alert „Nie udało się pobrać danych klienta…”, `null` → 404, sukces → formularz wypełniony.
- POST: `await Astro.request.formData()` w try/catch; `readClientInput` → wartości do re-renderu; `parseClientForm`; błąd → `Astro.response.status = 400`, alert i formularz z wpisanymi wartościami; sukces → `withOperation(logger, { name: "records.client.update" })` i `updateClientRecord`; `updated` → `Astro.redirect(`/clients/${id}?info=client-updated`, 303)`; `not_found` → 404; `failed` → status 500, alert i wartości.
- Logowanie: `warn("records.invalid_form", { operation: "records.client.update" })`, `warn("records.client_update_not_found", { operation })`, `error("records.client_update_failed", { operation, errorCode: readRecordErrorCode(error) ?? undefined })`; nigdy wartości formularza.
- UI: karta jak `src/pages/clients/new.astro` (te same klasy i pola `full_name`, `phone` z `maxlength`), przycisk „Zapisz zmiany”, link „Wróć do klienta” → `/clients/${id}`, tytuł „Edytuj klienta — Warsztatex”.

#### 2. Wejście z listy klientów

**File**: `src/pages/clients/index.astro`

**Intent**: Dać szybki dostęp do edycji bez wchodzenia w szczegóły.

**Contract**: Dodaj ostatnią kolumnę nagłówka „Edycja” (`text-right`) i w każdym wierszu `<a href={`/clients/${client.id}/edit`}>Edytuj</a>`; nie usuwaj `data-href` ani istniejących linków.

#### 3. Wejście i komunikat na stronie klienta

**File**: `src/pages/clients/[id].astro`

**Intent**: Udostępnić edycję z detalu i pokazać potwierdzenie po zapisie.

**Contract**: Dodaj link „Edytuj” obok „Dodaj auto” (`href={`/clients/${client.id}/edit`}`) oraz rozszerz warunek `infoMessage` o kod `client-updated`. Nie dodawaj tu jeszcze linków edycji aut — należą do fazy 3.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:

- Z listy klientów i ze strony klienta dochodzi się do `/clients/[id]/edit`; formularz jest wypełniony, a zapis wraca na stronę klienta z komunikatem „Dane klienta zostały zaktualizowane.” i nowymi danymi.
- Błędne dane (puste pole przez obejście HTML, za długie wartości) pokazują polski komunikat, zachowują wpisane wartości i nie zmieniają zapisu; nieznany lub cudzy UUID daje 404.
- Link „Edytuj” w tabeli klientów nie koliduje z klikalnym wierszem — otwiera edycję, nie stronę klienta.

**Implementation Note**: Po zielonych kontrolach automatycznych zatrzymaj się po potwierdzenie manualne tej fazy.

---

## Phase 3: Edycja auta

### Overview

Ta faza dodaje edycję auta wraz z możliwością przepisania go do innego klienta. Historia usług pozostaje przy aucie, a wejścia pojawiają się na liście aut, stronie auta i w tabeli aut klienta.

### Changes Required:

#### 1. Strona edycji auta

**File**: `src/pages/vehicles/[id]/edit.astro` (nowy)

**Intent**: Pozwolić poprawić markę, model, numer rejestracyjny i właściciela auta, z czytelnym ostrzeżeniem, że zmiana właściciela przenosi historię.

**Contract**:

- `id` przez `isUuid`; brak `user`/klienta Supabase → `/auth/signin`; niepoprawny/nieistniejący/cudzy → 404 z linkiem do `/vehicles`.
- GET: `withOperation(logger, { name: "records.vehicle_edit.view" })` pobiera `id, client_id, make, model, registration_number`; osobno `withOperation(logger, { name: "records.vehicle_edit.clients" })` pobiera `id, full_name, phone` z `clients` uporządkowane po `full_name_sort`. Błąd listy klientów → alert i brak formularza (wzorzec `vehicles/new.astro:62-75`); błąd auta → alert, `null` → 404.
- POST: `readVehicleInput` + `parseVehicleForm`; błąd → 400, alert i wartości; sukces → `withOperation(logger, { name: "records.vehicle.update" })` + `updateVehicleRecord`; `updated` → 303 `/vehicles/${id}?info=vehicle-updated`; `not_found` → 404; `failed` → komunikat z `mapRecordError` (duplikat rejestracji, brak klienta, błąd zapisu) i wartości; status 400 dla duplikatu/brakującego klienta, 500 dla ogólnego błędu zapisu.
- Lista klientów musi być dostępna także przy POST (select); przy błędzie listy pokaż alert zamiast formularza.
- UI: select klienta (opcje „Imię i nazwisko — telefon”, zaznaczony bieżący właściciel), pola `make`/`model`/`registration_number` z limitami jak w `/vehicles/new`, widoczna informacja „Zmiana klienta przeniesie auto wraz z historią usług.”, przycisk „Zapisz zmiany”, link „Wróć do auta”, tytuł „Edytuj auto — Warsztatex”.
- Logowanie: `records.invalid_form`, `records.vehicle_update_not_found`, `records.vehicle_update_failed` (tylko `errorCode`); operacje `records.vehicle_edit.*`, `records.vehicle.update`.

#### 2. Wejście z listy aut

**File**: `src/pages/vehicles/index.astro`

**Intent**: Udostępnić edycję bezpośrednio z listy aut.

**Contract**: Ostatnia kolumna „Edycja” z linkiem `/vehicles/${vehicle.id}/edit` w każdym wierszu; zachowaj `data-href`, link do właściciela i sortowanie.

#### 3. Wejście w tabeli aut klienta i na stronie auta

**File**: `src/pages/clients/[id].astro`, `src/pages/vehicles/[id].astro`

**Intent**: Dodać edycję auta w miejscach, gdzie auto już się pojawia.

**Contract**: W tabeli aut na stronie klienta dodaj kolumnę „Edycja” z linkiem `/vehicles/${vehicle.id}/edit` (nagłówek i każdy wiersz). Na stronie auta dodaj link „Edytuj” obok „Dodaj usługę” (`/vehicles/${vehicle.id}/edit`) i rozszerz `infoMessage` o kod `vehicle-updated` (kod `service-updated` dojdzie w fazie 4).

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:

- Edycja auta działa z listy aut, strony auta i tabeli aut klienta; formularz jest wypełniony, a zapis wraca z komunikatem „Dane auta zostały zaktualizowane.”.
- Zmiana właściciela przenosi auto z całą historią usług do nowego klienta; informacja o tym jest widoczna w formularzu, a po zapisie auto znika z listy starego klienta i pojawia się u nowego.
- Duplikat numeru rejestracyjnego pokazuje polski komunikat, zachowuje wpisane wartości i nie zmienia danych; nieznany lub cudzy UUID daje 404; zmiana marki/modelu poprawnie przestawia auto w sortowaniu.

**Implementation Note**: Po zielonych kontrolach automatycznych zatrzymaj się po potwierdzenie manualne tej fazy.

---

## Phase 4: Edycja usługi

### Overview

Ta faza dodaje edycję daty i opisu usługi z poziomu historii auta. Usługa pozostaje przypisana do tego samego auta; formularz pokazuje kontekst auta i właściciela.

### Changes Required:

#### 1. Strona edycji usługi

**File**: `src/pages/services/[id]/edit.astro` (nowy)

**Intent**: Pozwolić poprawić datę wykonania i opis usługi bez ryzyka przeniesienia jej pod inne auto.

**Contract**:

- `id` przez `isUuid`; brak `user`/klienta Supabase → `/auth/signin`; niepoprawny/nieistniejący/cudzy → 404 z linkiem do `/vehicles`.
- GET: `withOperation(logger, { name: "records.service_edit.view" })` pobiera `id, vehicle_id, service_date, description`; następnie `withOperation(logger, { name: "records.service_edit.vehicle" })` pobiera kontekst auta (`make, model, registration_number`) i właściciela (`full_name`) analogicznie do `services/new.astro:42-85`. Błąd rekordu → alert/404; błąd kontekstu auta → formularz nadal działa, z ostrzeżeniem (kontekst jest kosmetyczny).
- POST: najpierw pobierz rekord usługi po `id` (potrzebny `vehicle_id` do redirectu i kontekstu; brak → 404), potem `readServiceFieldsInput` + `parseServiceFields`; błąd → 400, alert i wpisane wartości; sukces → `withOperation(logger, { name: "records.service.update" })` + `updateServiceRecord`; `updated` → 303 `/vehicles/${record.vehicle_id}?info=service-updated`; `not_found` → 404; `failed` → 500, alert i wartości.
- UI: karta kontekstu auta (numer, marka/model, właściciel), pole `service_date` z `max` = dzisiejsza data w `Europe/Warsaw` i wartością zapisaną, `textarea description` z `maxlength="2000"`, przycisk „Zapisz zmiany”, link „Wróć do auta” → `/vehicles/${record.vehicle_id}`, tytuł „Edytuj usługę — Warsztatex”.
- Brak pola wyboru auta i brak `vehicle_id` w payloadzie update. Logowanie: `records.invalid_form`, `records.service_update_not_found`, `records.service_update_failed` (tylko `errorCode`).

#### 2. Wejście i komunikat w historii auta

**File**: `src/pages/vehicles/[id].astro`

**Intent**: Udostępnić edycję każdej usługi z jej wiersza i pokazać potwierdzenie po zapisie.

**Contract**: Dodaj kolumnę „Edycja” do tabeli usług z linkiem `/services/${service.id}/edit` w każdym wierszu oraz rozszerz `infoMessage` o kod `service-updated`. Nie zmieniaj filtrów, sortowania ani paginacji.

### Success Criteria:

#### Automated Verification:

- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:

- Link „Edytuj” w każdym wierszu usług otwiera formularz z zapisaną datą i opisem; zapis wraca na stronę auta z komunikatem „Usługa została zaktualizowana.” i nowymi wartościami.
- Przyszła data pokazuje polski błąd, zachowuje wpisany opis i nie zmienia zapisu; zmiana daty poprawnie przestawia usługę w sortowaniu; w formularzu nie ma możliwości zmiany auta.

**Implementation Note**: Po zielonych kontrolach automatycznych zatrzymaj się po potwierdzenie manualne tej fazy.

---

## Phase 5: Izolacja w bazie, smoke, dokumentacja i pełna weryfikacja

### Overview

Ta faza dowodzi, że UPDATE respektuje izolację kont, rozszerza smoke o pełny przepływ edycji i zachowanie wartości przy błędzie, aktualizuje dokumentację i uruchamia wszystkie kontrole CI.

### Changes Required:

#### 1. Testy pgTAP dla UPDATE

**File**: `supabase/tests/database/record_updates_test.sql` (nowy)

**Intent**: Udowodnić warunek ochronny PRD na operacji edycji: konto zmienia wyłącznie własne rekordy, nie może przepisać auta do cudzego klienta ani podmienić właściciela.

**Contract**: `begin`, `plan(12)`, `finish(); rollback`. Fixture jak w `services_test.sql:5-26` (użytkownicy A/B, klienci A1/A2/B1, auta A1/A2/B1, usługi A/B), asercje jako `authenticated` z `set local request.jwt.claims` (`owner_isolation_test.sql:44-45`). Dwanaście asercji:

1. A aktualizuje własnego klienta → 1 wiersz i nowa nazwa.
2. `full_name_sort` po zmianie nazwy jest przeliczony (lower/unaccent).
3. A nie aktualizuje klienta B → 0 wierszy.
4. Nazwa klienta B pozostaje bez zmian.
5. A aktualizuje własne auto → 1 wiersz; `make_sort` przeliczony.
6. A nie aktualizuje auta B → 0 wierszy.
7. A nie przepisuje własnego auta do klienta B → `23503`.
8. A aktualizuje własną usługę (data + opis) → 1 wiersz i nowy opis.
9. A nie aktualizuje usługi B → 0 wierszy.
10. A nie zmienia `user_id` własnego klienta na B → `42501`.
11. Anon nie aktualizuje żadnego wiersza → 0 wierszy.
12. Usunięcie użytkownika B kaskaduje jego dane, a dane A zostają (kontrola nienaruszalności).

#### 2. Smoke edycji

**File**: `scripts/smoke.mjs`

**Intent**: Pokryć pełny przepływ edycji przez HTTP, w tym zachowanie wpisanych wartości przy błędzie i komunikaty PL.

**Contract**: Dodaj stałe nowych wartości (np. `updatedClientName`, `updatedPhone`, `updatedRegistration`, `updatedServiceDescription`) i komunikaty. W trybie anonimowym dodaj trzy kroki: `/clients/<uuid>/edit`, `/vehicles/<uuid>/edit`, `/services/<uuid>/edit` → 302 `/auth/signin` z nagłówkami observability. W bloku `allowWrites`, po istniejących krokach (żeby nie zmieniać ich oczekiwań), dodaj: edycję klienta → 303 i `location` `/clients/<id>?info=client-updated`, stronę klienta z nowym nazwiskiem i komunikatem; edycję auta → 303 i nowa rejestracja/marka na stronie auta; edycję usługi → 303 i nowy opis na stronie auta; niepoprawną przyszłą datę → 400 i `bodyIncludes` wpisanego opisu (dane zachowane); duplikat rejestracji przy edycji auta → 400 i komunikat duplikatu z zachowanym modelem.

#### 3. Dokumentacja

**File**: `README.md`, `AGENTS.md`

**Intent**: Opisać nowe trasy, wzorzec POST w stronie edycji i komunikaty, żeby dokumentacja nie opisywała już edycji jako przyszłej funkcji.

**Contract**: README: przenieś edycję z listy planowanych do zrealizowanych, dodaj `/clients/[id]/edit`, `/vehicles/[id]/edit`, `/services/[id]/edit` (GET+POST w stronie) do tabel tras, opisz zachowanie przy błędzie i przepisanie auta z historią, zaktualizuj sekcję testów/smoke. AGENTS.md: jedno zdanie w „Architecture and style”, że trasy create pozostają w `/api/*` z `?error=`, a strony edycji obsługują POST, by przy błędzie odtworzyć wpisane wartości i użyć 303 po sukcesie.

### Success Criteria:

#### Automated Verification:

- Baza i pgTAP przechodzą na czystym stanie: `npm run db:reset && npm run db:test`
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`
- Smoke z edycją przechodzi: uruchom `npm run preview`, następnie `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke`
- Typy pozostają bez zmian (brak migracji): `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts`

#### Manual Verification:

- Dwa konta: próba edycji zasobu drugiego konta przez URL daje 404 i nie zmienia danych; logi nie zawierają nazwisk, telefonów, marek, modeli, numerów ani opisów — tylko nazwy operacji i kody błędów.
- README i AGENTS.md poprawnie opisują edycję, nowe trasy i różnicę między create (`/api/*`) a edit (POST w stronie).
- Pełny przepływ na preview: lista → edycja → zapis → detal, polskie komunikaty, nagłówki `X-Request-Id`/`Server-Timing`, brak regresji list, filtrów i sortowania.

**Implementation Note**: To faza domykająca; po zielonych kontrolach automatycznych i potwierdzeniu manualnym zmiana jest gotowa do review przed pushem.

---

## Testing Strategy

### Unit Tests:

- Czytniki surowych wartości: przycinanie, brakujące pola, zachowanie niepoprawnej daty.
- `parseServiceFields`: kolejność walidacji (opis → data), granice długości, przyszła data vs `Europe/Warsaw`.
- `record-updates`: payload każdej encji, filtr `id`, zero wierszy → `not_found`, mapowanie `23505`/`23503`/`42501`/nieznany kod, brak `user_id` i `*_sort`.
- Komunikaty `*-updated` i ich allowlisting.

### Integration Tests:

- pgTAP UPDATE: własne/cudze wiersze dla trzech tabel, podmiana `user_id` → `42501`, przepisanie auta do cudzego klienta → `23503`, przeliczanie `*_sort`, anon bez dostępu, kaskady.
- Smoke: anonimowe redirecty tras edycji, edycja trzech encji, duplikat rejestracji, przyszła data z zachowanym opisem.

### Manual Testing Steps:

1. Z listy klientów wejdź w edycję, zmień nazwisko i telefon, zapisz; sprawdź komunikat i nowe dane na stronie klienta i liście.
2. Wyślij formularz z niepoprawnymi danymi (np. przyszła data usługi, duplikat rejestracji auta); sprawdź polski komunikat i zachowanie wpisanych wartości.
3. Zmień właściciela auta; sprawdź, że auto z historią usług zniknęło u starego klienta i pojawiło się u nowego.
4. Edytuj usługę z wiersza historii; sprawdź komunikat, nową datę/opis i sortowanie.
5. Otwórz edycję z URL-a z UUID innego konta; sprawdź 404 i brak zmian danych.
6. Sprawdź w logach, że nie ma PII, a odpowiedzi mają `X-Request-Id` i `Server-Timing`.

## Performance Considerations

Brak nowych hotspotów: update po kluczu głównym korzysta z indeksu, a RLS filtruje po `user_id`. Strona edycji auta pobiera pełną listę klientów — tak samo jak istniejący `/vehicles/new`; przy obecnej skali MVP to akceptowalne, ale przy dużych kontach select wymagałby wyszukiwania/paginacji (poza zakresem). Listy i historia zachowują dotychczasowe zapytania; zmiana nazwiska/marki nie dodaje zapytań, bo sort-kolumny przelicza baza.

## Migration Notes

Brak migracji i zmian schematu. Polityki `update`, indeksy i composite FK już istnieją; `src/lib/database.types.ts` nie wymaga regeneracji, a kontrola `git diff` po `npm run db:types` musi być pusta. Wdrożenie produkcyjne nie wymaga `supabase db push`.

## References

- PRD: `context/foundation/prd.md` — FR-007 (`:85-88`), guardrails o braku cichych błędów i trwałości wpisów (`:39-45`), interfejs po polsku (`:104`).
- Roadmapa: `context/foundation/roadmap.md` — S-05 (`:144-154`), zależności S-02/S-03 (`:47-51`).
- Wzorce create-flow: `src/pages/api/clients.ts`, `src/pages/api/vehicles.ts`, `src/pages/api/services.ts`; `src/lib/records.ts:117-183,299-311`.
- Polityki i schemat: `supabase/migrations/20261215110307_clients_and_vehicles.sql:24-27,69-72`, `20261215142106_services_history.sql:33-36`, `20261215203000_list_sort_columns.sql:30-36`.
- UI i listy: `src/pages/clients/index.astro`, `src/pages/clients/[id].astro`, `src/pages/vehicles/index.astro`, `src/pages/vehicles/[id].astro`, `src/components/records/ClickableRows.astro:20`.
- Testy: `src/lib/record-routes.test.ts:50-167`, `src/lib/service-routes.test.ts:50-166`, `supabase/tests/database/owner_isolation_test.sql:44-116`, `supabase/tests/database/services_test.sql:5-26`.
- Smoke i CI: `scripts/smoke.mjs:5,41-82,240-299,613-646`, `.github/workflows/ci.yml:61-67`.
- Lekcje projektu: `context/foundation/lessons.md` — polska konwersacja, WSL Docker do testów bazy, mechaniczne weryfikacje, review przed pushem.

## Follow-up Addendum (2026-12-16)

Po zamknięciu planu użytkownik zlecił follow-up poza pierwotnym zakresem: edycja auta używa React island `ClientPicker` z wyszukiwaniem klientów przez `GET /api/clients/search` (zamiast `<select>`), a search bary list mają `x` (`SearchClear`) widoczny tylko przy niepustej frazie. Szczegóły i decyzje: `reviews/impl-review-followups.md`. Zmiana właściciela wymaga JavaScriptu; bez JS SSR-owany hidden `client_id` zachowuje bieżącego właściciela.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Wspólna warstwa edycji i komunikaty

#### Automated

- [x] 1.1 Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/records.test.ts src/lib/record-updates.test.ts` — 4194f73
- [x] 1.2 Pełny zestaw testów przechodzi: `npm test` — 4194f73
- [x] 1.3 Lint przechodzi: `npm run lint` — 4194f73
- [x] 1.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 4194f73

### Phase 2: Edycja klienta

#### Automated

- [x] 2.1 Testy jednostkowe przechodzą: `npm test` — 096a067
- [x] 2.2 Lint przechodzi: `npm run lint` — 096a067
- [x] 2.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 096a067
- [x] 2.4 Build przechodzi: `npm run build` — 096a067

#### Manual

- [x] 2.5 Z listy klientów i ze strony klienta dochodzi się do `/clients/[id]/edit`; formularz jest wypełniony, a zapis wraca na stronę klienta z komunikatem „Dane klienta zostały zaktualizowane.” i nowymi danymi. — 096a067
- [x] 2.6 Błędne dane pokazują polski komunikat, zachowują wpisane wartości i nie zmieniają zapisu; nieznany lub cudzy UUID daje 404. — 096a067
- [x] 2.7 Link „Edytuj” w tabeli klientów nie koliduje z klikalnym wierszem — otwiera edycję, nie stronę klienta. — 096a067

### Phase 3: Edycja auta

#### Automated

- [x] 3.1 Testy jednostkowe przechodzą: `npm test` — f6679e2
- [x] 3.2 Lint przechodzi: `npm run lint` — f6679e2
- [x] 3.3 Typecheck przechodzi: `npx astro sync && npx astro check` — f6679e2
- [x] 3.4 Build przechodzi: `npm run build` — f6679e2

#### Manual

- [x] 3.5 Edycja auta działa z listy aut, strony auta i tabeli aut klienta; formularz jest wypełniony, a zapis wraca z komunikatem „Dane auta zostały zaktualizowane.”. — f6679e2
- [x] 3.6 Zmiana właściciela przenosi auto z całą historią usług do nowego klienta; informacja o tym jest widoczna w formularzu, a po zapisie auto znika z listy starego klienta i pojawia się u nowego. — f6679e2
- [x] 3.7 Duplikat numeru rejestracyjnego pokazuje polski komunikat, zachowuje wpisane wartości i nie zmienia danych; nieznany lub cudzy UUID daje 404; zmiana marki/modelu poprawnie przestawia auto w sortowaniu. — f6679e2

### Phase 4: Edycja usługi

#### Automated

- [x] 4.1 Testy jednostkowe przechodzą: `npm test` — 1a1554d
- [x] 4.2 Lint przechodzi: `npm run lint` — 1a1554d
- [x] 4.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 1a1554d
- [x] 4.4 Build przechodzi: `npm run build` — 1a1554d

#### Manual

- [x] 4.5 Link „Edytuj” w każdym wierszu usług otwiera formularz z zapisaną datą i opisem; zapis wraca na stronę auta z komunikatem „Usługa została zaktualizowana.” i nowymi wartościami. — 1a1554d
- [x] 4.6 Przyszła data pokazuje polski błąd, zachowuje wpisany opis i nie zmienia zapisu; zmiana daty poprawnie przestawia usługę w sortowaniu; w formularzu nie ma możliwości zmiany auta. — 1a1554d

### Phase 5: Izolacja w bazie, smoke, dokumentacja i pełna weryfikacja

#### Automated

- [x] 5.1 Baza i pgTAP przechodzą na czystym stanie: `npm run db:reset && npm run db:test` — a02062a
- [x] 5.2 Testy jednostkowe przechodzą: `npm test` — a02062a
- [x] 5.3 Lint przechodzi: `npm run lint` — a02062a
- [x] 5.4 Typecheck przechodzi: `npx astro sync && npx astro check` — a02062a
- [x] 5.5 Build przechodzi: `npm run build` — a02062a
- [x] 5.6 Smoke z edycją przechodzi: `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke` — a02062a
- [x] 5.7 Typy pozostają bez zmian: `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts` — a02062a

#### Manual

- [x] 5.8 Dwa konta: próba edycji zasobu drugiego konta przez URL daje 404 i nie zmienia danych; logi nie zawierają PII — tylko nazwy operacji i kody błędów. — a02062a
- [x] 5.9 README i AGENTS.md poprawnie opisują edycję, nowe trasy i różnicę między create a edit. — a02062a
- [x] 5.10 Pełny przepływ na preview: lista → edycja → zapis → detal, polskie komunikaty, nagłówki `X-Request-Id`/`Server-Timing`, brak regresji list, filtrów i sortowania. — a02062a
