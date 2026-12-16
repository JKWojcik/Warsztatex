# Usuwanie zapisanych danych klientów, aut i usług (S-06) — plan implementacji

## Overview

S-06 z roadmapy domyka ostatnią brakującą operację utrzymania danych z FR-008: właściciel może trwale usunąć klienta, auto lub usługę, ale dopiero po jawnym potwierdzeniu na dedykowanej stronie, która pokazuje usuwany rekord i ogólne konsekwencje kaskady. Zmiana dodaje trzy strony potwierdzenia (`/clients/[id]/delete`, `/vehicles/[id]/delete`, `/services/[id]/delete`) z GET i POST, linki „Usuń” wszędzie tam, gdzie istnieje „Edytuj” (łącznie z listami), testowalny moduł `src/lib/record-deletions.ts`, komunikaty `?info=*-deleted` oraz pokrycie w Vitest, pgTAP i smoke. Nie zmienia schematu bazy — polityki `delete` i kaskadowe FK już istnieją.

## Current State Analysis

- FR-008 z PRD (`context/foundation/prd.md:87`) wymaga możliwości usuwania klientów, aut i usług (must-have). Guardraile PRD wymagają braku cichych błędów (`:44`), izolacji danych per konto (`:121`) i ochrony zapisanych usług (`:43`). Roadmapa S-06 (`context/foundation/roadmap.md:155-165`) wskazuje outcome „z jawnym potwierdzeniem” i ryzyko obsługi powiązań klient → auto → usługa; zależności S-02 i S-03 są `done` (`:47-48`, `:202-203`).
- Schemat już wspiera usuwanie. Polityki RLS `delete` istnieją dla `clients` (`supabase/migrations/20261215110307_clients_and_vehicles.sql:29-31`), `vehicles` (`:74-76`) i `services` (`supabase/migrations/20261215142106_services_history.sql:38-40`). Composite FK `vehicles(client_id, user_id) → clients(id, user_id)` (`20261215110307_clients_and_vehicles.sql:43-47`) i `services(vehicle_id, user_id) → vehicles(id, user_id)` (`20261215142106_services_history.sql:13-17`) mają `on delete cascade`, a kaskadowe wyszukiwania wspierają indeksy `vehicles_client_id_idx` (`20261215110307_clients_and_vehicles.sql:51`) i `services_vehicle_id_idx` (`20261215142106_services_history.sql:21`).
- W kodzie aplikacji nie ma jeszcze usuwania: brak wywołań `delete()`, brak UI „Usuń” i brak jakiegokolwiek wzorca potwierdzenia. Middleware już chroni prefiksy `/clients`, `/vehicles`, `/services` (`src/middleware.ts:12-20`) i odrzuca cross-origin żądania `POST`/`DELETE` (`:90-98`), więc nowe trasy `[id]/delete` dziedziczą auth, CSRF i nagłówki observability bez zmian.
- Wzorzec edycji z S-05 jest gotowym szablonem: strony `[id]/edit.astro` obsługują GET i POST, przy sukcesie robią `Astro.redirect(..., 303)` z `?info=*-updated`, przy błędzie wczytania ustawiają `503`, przy nieznanym/cudzym rekordzie `404`, a błąd zapisu `500`. Logika wywołań Supabase i mapowania wyników siedzi w `src/lib/record-updates.ts` i `src/lib/record-edit.ts`, bo stron `.astro` nie da się importować w Vitest (`src/lib/record-updates.ts:14-86`, `src/lib/record-edit.ts:24-98`).
- Komunikaty po akcjach działają przez `RECORD_INFO_MESSAGES` i `normalizeRecordInfoMessage` (`src/lib/records.ts:64-72,375-381`), ale każda strona ma własną allowlistę kodów `info`: klient `src/pages/clients/[id].astro:169-173,272-276`, auto `src/pages/vehicles/[id].astro:281-288,361-365`. Listy `src/pages/clients/index.astro` i `src/pages/vehicles/index.astro` w ogóle nie czytają parametru `info`.
- Miejsca, gdzie dziś jest „Edytuj” i gdzie dojdą linki „Usuń”: lista klientów (`src/pages/clients/index.astro:262,280-284`), strona klienta w nagłówku (`src/pages/clients/[id].astro:257-270`) i wierszu auta (`:368,381-385`), lista aut (`src/pages/vehicles/index.astro:282,300-304`), strona auta w nagłówku (`src/pages/vehicles/[id].astro:346-359`) i wierszu usługi (`:508,521-525`). `ClickableRows` ignoruje kliknięcia w `a, button, input, select, textarea, label` (`src/components/records/ClickableRows.astro:20`), więc linki w klikalnych wierszach nie kolidują z nawigacją wiersza, o ile pozostaną elementami interaktywnymi.
- Semantyka wyniku DELETE przy RLS jest taka sama jak UPDATE: usunięcie cudzego lub nieistniejącego wiersza kończy się 0 wierszy i brakiem błędu (wzorzec w `supabase/tests/database/owner_isolation_test.sql:71-76`); dopiero `.select("id").maybeSingle()` pozwala odróżnić `data === null` (`not_found`) od sukcesu. Reguła PII (`AGENTS.md`) pozwala logować wyłącznie nazwę operacji i `errorCode` z `readRecordErrorCode` (`src/lib/records.ts:343-351`).
- Testy: jednostkowe Vitest stubują łańcuch Supabase (`src/lib/record-updates.test.ts:43-93`); pgTAP buduje fixture i przełącza `request.jwt.claims` (`supabase/tests/database/record_updates_test.sql:5-29,128-136`); smoke ma kroki anonimowe (`scripts/smoke.mjs:108-211`) i blok zapisu za `SMOKE_WRITE_STEPS=1` (`:290-788`), a `request()` wysyła `Origin` i obsługuje formularze (`:57-75`), z asercjami status/location/headers/body (`:817-850`). CI uruchamia lint, `npm test`, `astro check`, build (`ci.yml:10-32`) oraz pgTAP, porównanie typów i smoke zapisowy na preview (`:34-69`).
- Lekcje projektu (`context/foundation/lessons.md`): rozmowa i interfejs po polsku, testy bazy przez WSL Docker, mechaniczne weryfikacje po stronie agenta, review przed pushem.

## Desired End State

Zalogowany właściciel widzi link „Usuń” obok każdego „Edytuj”: na liście klientów, stronie klienta, w tabeli aut klienta, na liście aut, stronie auta i w wierszach usług. Kliknięcie otwiera dedykowaną stronę potwierdzenia z danymi rekordu i polskim ogólnym ostrzeżeniem o kaskadzie; powrót niczego nie zmienia. Potwierdzenie czerwonym przyciskiem trwale usuwa rekord i wraca z allowlistowanym komunikatem: usługa → `/vehicles/<auto>?info=service-deleted` („Usługa została usunięta.”), auto → `/clients/<klient>?info=vehicle-deleted` („Auto zostało usunięte.”, jego usługi znikają kaskadowo), klient → `/clients?info=client-deleted` („Klient został usunięty.”, jego auta i usługi znikają kaskadowo). Usunięty, nieznany lub cudzy identyfikator na stronie potwierdzenia (GET i POST) daje 404 i niczego nie zmienia; błąd usuwania daje 500 z polskim komunikatem i nie udaje sukcesu. Testy jednostkowe, pgTAP, lint, typecheck, build, smoke zapisowy i anonimowy przechodzą, a `database.types.ts` pozostaje bez zmian.

### Key Discoveries:

- Polityki DELETE i kaskady już istnieją, więc implementacja nie potrzebuje migracji ani zmian schematu; `src/lib/database.types.ts` pozostaje nietknięty.
- Zero usuniętych wierszy przy cudzym lub już usuniętym rekordzie nie jest błędem PostgREST — trzeba użyć `.delete().eq("id", id).select("id").maybeSingle()` i `data === null` traktować jako `not_found` → 404.
- Strony POST muszą najpierw wczytać rekord: auto potrzebuje `client_id`, usługa `vehicle_id` do zbudowania redirectu, a przy nieudanym usunięciu strona odtwarza dane rekordu i ostrzeżenie (wzorzec `services/[id]/edit.astro:87-112`).
- Nowe kody `info` muszą trafić jednocześnie do `RECORD_INFO_MESSAGES` i do allowlisty strony docelowej (`/clients` lista dla `client-deleted`, `clients/[id]` dla `vehicle-deleted`, `vehicles/[id]` dla `service-deleted`), inaczej redirect po cichu gubi komunikat.
- Lista `/clients` nie czyta dziś `?info=`; po usunięciu klienta redirect na `/clients?info=client-deleted` wymaga dodania allowlistowanej obsługi tego parametru.
- `ClickableRows` ignoruje kliknięcia w linki, przyciski i pola formularzy (`src/components/records/ClickableRows.astro:20`), więc linki „Usuń” w klikalnych wierszach mogą współistnieć z `data-href` bez zmian w komponencie — muszą pozostać `<a>` (lub `<button>`), a `data-href` nie może zniknąć z `tr`.
- W repo nie ma `window.confirm()`, modali ani wysp React do CRUD (poza `ClientPicker`); jedynym spójnym wzorcem potwierdzenia jest osobna strona SSR z POST i `303` + `?info=`.

## What We're NOT Doing

- Nie dodajemy miękkiego usuwania, kosza, przywracania, audytu ani historii usunięć — usuwanie jest twarde i nieodwracalne, zgodnie z FR-008 i kaskadowymi FK.
- Nie blokujemy usuwania klienta z autami ani auta z usługami — decyzja: kaskada z ogólnym ostrzeżeniem.
- Nie dodajemy liczników ani list powiązanych rekordów na stronie potwierdzenia — decyzja: tylko ogólne ostrzeżenie, bez zapytań `count`.
- Nie dodajemy checkboxa „Rozumiem...” ani wpisywania nazwy/rejestracji — decyzja: pojedynczy przycisk destrukcyjny na stronie potwierdzenia.
- Nie dodajemy `window.confirm()`, modal/dialogu ani wyspy React do potwierdzania; bez nowych zależności.
- Nie dodajemy inline formularzy POST w tabelach — linki „Usuń” prowadzą do stron potwierdzenia.
- Nie dodajemy tras API `DELETE` ani `POST /api/*/delete`; usuwanie obsługują strony `[id]/delete` analogicznie do `[id]/edit`.
- Nie zmieniamy tworzenia, edycji, wyszukiwania, filtrów, sortowania, paginacji, auth, middleware, observability ani konfiguracji Cloudflare.
- Nie zmieniamy schematu bazy, migracji, seeda, `src/lib/database.types.ts` ani allowlisty błędów `?error=`.
- Nie dodajemy globalnej listy `/services`, strony szczegółów usługi ani usuwania z wyszukiwania AI (S-04).
- Nie dodajemy usuwania zbiorczego.

## Implementation Approach

Najpierw warstwa wspólna: stałe komunikatów i ostrzeżeń w `src/lib/records.ts`, moduł `src/lib/record-deletions.ts` z trzema funkcjami DELETE oraz testy jednostkowe. Potem trzy pionowe wycinki po encjach: usługa (strona potwierdzenia `/services/[id]/delete`, link w historii auta, allowlist `service-deleted`), auto (strona `/vehicles/[id]/delete`, linki na liście aut, stronie auta i w tabeli aut klienta, allowlist `vehicle-deleted`, redirect do `/clients/[client_id]`), klient (strona `/clients/[id]/delete`, linki na liście i stronie klienta, allowlist `client-deleted` na liście `/clients`, redirect `/clients`). Piąta faza dokłada pgTAP DELETE i kaskad, smoke, dokumentację README/AGENTS oraz pełny zestaw kontroli CI.

Każda strona `[id]/delete` powtarza strukturę stron edycji: guard auth/Supabase (`/auth/signin`), walidacja `id` przez `isUuid`, wczytanie rekordu przez `withOperation`, 404 dla nieznanego/cudzego/usuniętego, 503 przy błędzie wczytania, formularz POST z akcją na ten sam URL, sukces `303` z `?info=*-deleted`, błąd usuwania `500` z alertem i zachowanym widokiem rekordu. RLS pozostaje jedyną granicą bezpieczeństwa: DELETE filtruje wyłącznie po `id` z adresu, nigdy nie wysyła `user_id`, a logi zawierają tylko nazwę operacji i `errorCode`.

## Critical Implementation Details

- **Zero wierszy to `not_found`, nie sukces** — `delete().eq("id", id).select("id").maybeSingle()` przy cudzym lub już usuniętym rekordzie zwraca `data: null, error: null`; renderuj 404 i nie pokazuj komunikatu sukcesu.
- **Najpierw wczytaj rekord, potem usuwaj** — strony auta i usługi potrzebują `client_id`/`vehicle_id` do zbudowania adresu redirectu, a każda strona odtwarza dane rekordu po błędzie usuwania; nieudane wczytanie rekordu przy POST daje 503/404 i nie wywołuje DELETE.
- **Linki „Usuń” w tabelach muszą być `<a>` i nie mogą usuwać `data-href`** — `ClickableRows` nawiguje po kliknięciu wiersza poza elementami interaktywnymi (`src/components/records/ClickableRows.astro:20`); zwykły `td` lub `span` zostałby przechwycony.
- **Allowlisty `info` po stronie docelowej** — dodaj kody `client-deleted`, `vehicle-deleted`, `service-deleted` do `RECORD_INFO_MESSAGES` oraz warunków `infoMessage` na stronach docelowych; `normalizeRecordInfoMessage` zwraca `null` dla nieznanych kodów.
- **PII w logach** — loguj wyłącznie nazwę operacji i `errorCode` z `readRecordErrorCode`; nigdy `message`, `details`, `hint`, `serializeError` ani wartości rekordu (nazwisko, telefon, marka, model, numer, opis usługi).
- **Brak migracji** — nie zmieniaj polityk DELETE ani FK; `npm run db:types` po zmianach musi dać pusty diff `src/lib/database.types.ts`.

## Phase 1: Wspólna warstwa usuwania i komunikaty

### Overview

Ta faza dostarcza fundament bez widocznej zmiany UI: stałe komunikatów i ostrzeżeń, testowalny moduł wywołujący DELETE na trzech tabelach oraz testy jednostkowe. Po jej zakończeniu strony potwierdzenia są cienką warstwą prezentacji.

### Changes Required:

#### 1. Komunikaty i allowlisty w module rekordów

**File**: `src/lib/records.ts`
**Intent**: Udostępnić polskie komunikaty sukcesu usuwania, komunikat błędu usuwania i stałe ostrzeżeń kaskady używane przez strony potwierdzenia, oraz allowlistować kody `info` po usunięciu.
**Contract**:
- Dodaj eksportowane stałe:
  - `CLIENT_DELETED_MESSAGE = "Klient został usunięty."`
  - `VEHICLE_DELETED_MESSAGE = "Auto zostało usunięte."`
  - `SERVICE_DELETED_MESSAGE = "Usługa została usunięta."`
  - `RECORD_DELETE_FAILED_MESSAGE = "Nie udało się usunąć danych. Spróbuj ponownie."`
  - `CLIENT_DELETE_WARNING = "Usunięcie klienta usunie także wszystkie jego auta oraz historię ich usług. Tej operacji nie można cofnąć."`
  - `VEHICLE_DELETE_WARNING = "Usunięcie auta usunie także całą jego historię usług. Tej operacji nie można cofnąć."`
  - `SERVICE_DELETE_WARNING = "Usunięcie usługi jest nieodwracalne."`
- Dodaj do `RECORD_INFO_MESSAGES` wpisy `["client-deleted", CLIENT_DELETED_MESSAGE]`, `["vehicle-deleted", VEHICLE_DELETED_MESSAGE]`, `["service-deleted", SERVICE_DELETED_MESSAGE]`.
- Nie zmieniaj `RECORD_ERROR_MESSAGES`, istniejących komunikatów ani parserów; `normalizeRecordInfoMessage("deleted")` nadal zwraca `null`.

#### 2. Moduł usuwania rekordów

**File**: `src/lib/record-deletions.ts` (nowy)
**Intent**: Odizolować wywołania DELETE i mapowanie wyników od stron `.astro`, żeby kontrakt usuwania był testowalny w Vitest i równoległy do `record-updates.ts`.
**Contract**:
- Eksportuj `type RecordDeleteResult = { status: "deleted" } | { status: "not_found" } | { status: "failed"; message: string; errorCode?: string }`.
- Trzy funkcje przyjmujące typowanego klienta (`SupabaseClient<Database>` importowany wyłącznie jako typ) i `id: string`:
  - `deleteClientRecord(supabase, id)` → `from("clients").delete().eq("id", id).select("id").maybeSingle()`;
  - `deleteVehicleRecord(supabase, id)` → `from("vehicles").delete().eq("id", id).select("id").maybeSingle()`;
  - `deleteServiceRecord(supabase, id)` → `from("services").delete().eq("id", id).select("id").maybeSingle()`.
- `error` → `{ status: "failed", message: RECORD_DELETE_FAILED_MESSAGE, errorCode: readRecordErrorCode(error) ?? undefined }`; `data === null` → `{ status: "not_found" }`; w przeciwnym razie `{ status: "deleted" }`.
- Żadnych pól `user_id` ani kolumn `*_sort` w zapytaniu; filtr zawsze po `id`.

#### 3. Testy jednostkowe modułu usuwania

**File**: `src/lib/record-deletions.test.ts` (nowy)
**Intent**: Zablokować kontrakt DELETE: tabela, filtr `id`, wybór `id`, rozpoznanie zera wierszy i mapowanie błędów bez PII.
**Contract**: Stub łańcucha `delete().eq().select().maybeSingle()` jak stub `update()` w `src/lib/record-updates.test.ts:43-93`, z przechwyceniem `table`, wywołania `delete` (np. flaga `deleteCalled`), kolumny/wartości `eq` i wybranych kolumn. Dla każdej encji (klient, auto, usługa): sukces (`status: "deleted"`, poprawna tabela, `.eq("id", id)`, `select("id")`, `delete()` wywołane); `data: null` → `not_found`; błąd np. `XX000` (oraz wariant `42501`/`23503`) → `failed` z `RECORD_DELETE_FAILED_MESSAGE` i zachowanym `errorCode`, bez `details` w wyniku.

#### 4. Testy komunikatów usuwania

**File**: `src/lib/records.test.ts`
**Intent**: Pokryć nowe stałe i allowlisting kodów `info` bez zmiany istniejących oczekiwań.
**Contract**: Dodaj asercje dokładnych polskich treści nowych stałych (`*-deleted`, `RECORD_DELETE_FAILED_MESSAGE`, `*_DELETE_WARNING`); mapowanie `client-deleted`/`vehicle-deleted`/`service-deleted` w `normalizeRecordInfoMessage`; zachowaj istniejącą asercję, że `"deleted"` zwraca `null`.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/records.test.ts src/lib/record-deletions.test.ts`
- Pełny zestaw testów przechodzi: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`

**Implementation Note**: Po tej fazie nie ma jeszcze zmian UI; przejdź dalej po zielonych kontrolach automatycznych.

---

## Phase 2: Usuwanie usługi

### Overview

Pierwszy wycinek widoczny dla użytkownika: strona potwierdzenia usługi `/services/[id]/delete`, wejście z wiersza historii auta i komunikat `service-deleted` po powrocie na stronę auta.

### Changes Required:

#### 1. Strona usuwania usługi

**File**: `src/pages/services/[id]/delete.astro` (nowy)
**Intent**: Umożliwić jawne, nieodwracalne usunięcie usługi z kontekstem auta po potwierdzeniu na dedykowanej stronie.
**Contract**:
- Guard: brak `user` lub `createClient(...) === null` → `Astro.redirect("/auth/signin")`; `serviceId = Astro.params.id ?? ""`, `isValidId = isUuid(serviceId)`, `isDelete = Astro.request.method === "POST"`.
- Wczytanie rekordu (zawsze, także przy POST): `withOperation(logger, { name: "records.service_delete.view" })` → `.from("services").select("id, vehicle_id, service_date, description").eq("id", serviceId).maybeSingle()`; błąd → `logger.error("records.service_delete_view_failed", { operation: "records.service_delete.view", errorCode })`, `loadFailed`; `null` → `notFound`; sukces → zapisz rekord i wczytaj kontekst auta (kosmetyczny) pod `records.service_delete.vehicle` (auto `id, make, model, registration_number, client_id`, potem właściciel `full_name`, jak w `services/[id]/edit.astro:49-85`; błąd → `logger.error("records.service_delete_vehicle_failed", ...)`, `vehicleFailed`, bez blokowania usuwania).
- POST (gdy rekord wczytany): `withOperation(logger, { name: "records.service.delete" })` → `deleteServiceRecord(supabase, serviceId)`. `deleted` → `return Astro.redirect(`/vehicles/${record.vehicle_id}?info=service-deleted`, 303)`. `not_found` → `logger.warn("records.service_delete_not_found", { operation: "records.service.delete" })`, `notFound = true`. `failed` → `logger.error("records.service_delete_failed", { operation: "records.service.delete", errorCode: result.errorCode })`, `deleteError = result.message`, `Astro.response.status = 500`.
- Statusy: `notFound` → 404; w przeciwnym razie `loadFailed` → 503 (błąd usuwania ustawia 500 w gałęzi POST).
- UI: `Layout title="Usuń usługę — Warsztatex"`, `RecordsNav`, karta jak w `services/[id]/edit.astro:186-204`; 404 z tekstami „Nie znaleziono usługi”, „Usługa nie istnieje lub nie masz do niej dostępu.” i linkiem „Wróć do listy aut” → `/vehicles`. H1 „Usuń usługę”. Alerty: `loadFailed` czerwony „Nie udało się pobrać danych usługi. Spróbuj ponownie.”; `vehicleFailed` bursztynowy „Nie udało się pobrać danych auta. Możesz mimo to usunąć usługę.”; `deleteError` czerwony. Karta potwierdzenia pokazuje datę (`formatServiceDate`), opis (`whitespace-pre-line`) oraz kontekst auta (numer, marka/model, właściciel) jak w edycji. Bursztynowe ostrzeżenie `SERVICE_DELETE_WARNING`. Gdy `!loadFailed`: `<form method="POST" action={Astro.url.pathname}>` z czerwonym przyciskiem „Usuń usługę” (`w-full rounded-lg bg-red-600 px-4 py-2 font-medium text-white transition-colors hover:bg-red-500`). Link powrotny „Wróć do auta” → `/vehicles/${service.vehicle_id}` (lub `/vehicles`, gdy brak rekordu).
- Logowanie wyłącznie nazw operacji i `errorCode`; żadnych danych usługi.

#### 2. Link i komunikat w historii auta

**File**: `src/pages/vehicles/[id].astro`
**Intent**: Dać wejście do usuwania z każdego wiersza usługi i pokazać potwierdzenie po powrocie.
**Contract**:
- Rozszerz warunek `infoMessage` (`:281-288`) o `infoCode === "service-deleted"`.
- W tabeli usług nagłówek kolumny „Edycja” (`:508`) zmień na „Akcje”; w komórce akcji (`:521-525`) dodaj obok „Edytuj” link `<a href={`/services/${service.id}/delete`} class="text-red-300 hover:underline">Usuń</a>` (kontener `inline-flex items-center gap-3`), zachowując „Edytuj” i pozostałe kolumny, filtry, sortowanie i paginację.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:
- Ze strony auta link „Usuń” w wierszu usług otwiera `/services/[id]/delete` z datą, opisem, kontekstem auta i ostrzeżeniem; „Wróć do auta” wraca bez usuwania, a nagłówek „Akcje” i oba linki są czytelne w tabeli.
- Potwierdzenie usuwa usługę i wraca na stronę auta z komunikatem „Usługa została usunięta.”, a usługa znika z historii; ponowne otwarcie `/services/[id]/delete` po usunięciu oraz nieznany lub cudzy UUID dają 404; „Edytuj” w innych wierszach nadal działa.

**Implementation Note**: Po zielonych kontrolach automatycznych zatrzymaj się po potwierdzenie manualne tej fazy.

---

## Phase 3: Usuwanie auta

### Overview

Dodaje stronę potwierdzenia auta `/vehicles/[id]/delete`, wejścia z listy aut, strony auta i tabeli aut klienta oraz komunikat `vehicle-deleted` na stronie klienta. Usunięcie auta kaskadowo usuwa jego usługi.

### Changes Required:

#### 1. Strona usuwania auta

**File**: `src/pages/vehicles/[id]/delete.astro` (nowy)
**Intent**: Umożliwić jawne usunięcie auta z ogólnym ostrzeżeniem, że zniknie cała jego historia usług.
**Contract**:
- Guard auth/Supabase jak w edycji; `vehicleId = Astro.params.id ?? ""`, `isValidId = isUuid(vehicleId)`, `isDelete = Astro.request.method === "POST"`.
- Wczytanie rekordu (zawsze, także przy POST): `withOperation(logger, { name: "records.vehicle_delete.view" })` → `.from("vehicles").select("id, client_id, make, model, registration_number").eq("id", vehicleId).maybeSingle()`; błąd → `logger.error("records.vehicle_delete_view_failed", { operation: "records.vehicle_delete.view", errorCode })`, `loadFailed`; `null` → `notFound`; sukces → zapisz rekord (w tym `client_id` do redirectu).
- POST (gdy rekord wczytany): `withOperation(logger, { name: "records.vehicle.delete" })` → `deleteVehicleRecord(supabase, vehicleId)`. `deleted` → `return Astro.redirect(`/clients/${record.client_id}?info=vehicle-deleted`, 303)`. `not_found` → `logger.warn("records.vehicle_delete_not_found", { operation: "records.vehicle.delete" })`, `notFound = true`. `failed` → `logger.error("records.vehicle_delete_failed", { operation: "records.vehicle.delete", errorCode: result.errorCode })`, `deleteError`, status 500.
- Statusy: `notFound` → 404, inaczej `loadFailed` → 503 (błąd usuwania → 500).
- UI: `Layout title="Usuń auto — Warsztatex"`; karta/tła jak w `vehicles/[id]/edit.astro:200-214`; 404 „Nie znaleziono auta”, „Auto nie istnieje lub nie masz do niego dostępu.”, link „Wróć do listy aut” → `/vehicles`. H1 „Usuń auto”. Alerty: `loadFailed` czerwony „Nie udało się pobrać danych auta. Spróbuj ponownie.”; `deleteError` czerwony. Karta rekordu: numer rejestracyjny (mono) i marka/model. Bursztynowe ostrzeżenie `VEHICLE_DELETE_WARNING`. Formularz POST z czerwonym przyciskiem „Usuń auto” (te same klasy co w fazie 2); link „Wróć do auta” → `/vehicles/${vehicleId}`.
- Logowanie tylko nazwa operacji i `errorCode`.

#### 2. Wejście na liście aut

**File**: `src/pages/vehicles/index.astro`
**Intent**: Dać dostęp do usuwania auta bez wchodzenia w szczegóły, spójnie z edycją.
**Contract**: Nagłówek „Edycja” (`:282`) zmień na „Akcje”; w komórce akcji (`:300-304`) dodaj obok „Edytuj” link `<a href={`/vehicles/${vehicle.id}/delete`} class="text-red-300 hover:underline">Usuń</a>` (kontener `inline-flex items-center gap-3`); zachowaj `data-href`, link do właściciela, sortowanie i paginację.

#### 3. Wejście na stronie auta

**File**: `src/pages/vehicles/[id].astro`
**Intent**: Udostępnić usunięcie auta z jego strony głównej obok edycji i dodawania usługi.
**Contract**: W grupie akcji nagłówka (`:346-359`) dodaj link „Usuń” → `/vehicles/${vehicle.id}/delete` (czerwony wariant przycisku obrysowego: `inline-flex items-center justify-center rounded-lg border border-red-400/40 bg-red-900/30 px-4 py-2 text-sm font-medium text-red-200 transition-colors hover:bg-red-900/50`), zachowując „Edytuj” i „Dodaj usługę”.

#### 4. Wejście i komunikat w tabeli aut klienta

**File**: `src/pages/clients/[id].astro`
**Intent**: Pokazać potwierdzenie po usunięciu auta z jego strony i udostępnić usuwanie auta z tabeli klienta.
**Contract**: Rozszerz warunek `infoMessage` (`:169-173`) o `infoCode === "vehicle-deleted"`. W tabeli aut nagłówek „Edycja” (`:368`) zmień na „Akcje”; w komórce akcji (`:381-385`) dodaj obok „Edytuj” link `<a href={`/vehicles/${vehicle.id}/delete`} class="text-red-300 hover:underline">Usuń</a>`; zachowaj `data-href`, sortowanie i paginację.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:
- Z listy aut, strony auta i tabeli aut klienta link „Usuń” otwiera `/vehicles/[id]/delete` z numerem, marką/model i ostrzeżeniem o usunięciu historii usług; „Wróć do auta” wraca bez usuwania.
- Potwierdzenie usuwa auto wraz z usługami i wraca na stronę klienta z komunikatem „Auto zostało usunięte.”; auto znika z listy aut i tabeli klienta, a strona usuniętego auta daje 404; nieznany lub cudzy UUID daje 404.
- Linki „Usuń” w klikalnych wierszach listy aut i tabeli klienta otwierają potwierdzenie, nie stronę rekordu; nagłówek „Akcje” i układ tabeli pozostają czytelne.

**Implementation Note**: Po fazie potwierdź kaskadę auto → usługi: po usunięciu auta strona usuniętego auta i strony usuniętych usług dają 404.

---

## Phase 4: Usuwanie klienta

### Overview

Dodaje stronę potwierdzenia klienta `/clients/[id]/delete`, wejścia z listy i strony klienta oraz allowlistowaną obsługę `client-deleted` na liście `/clients`. Usunięcie klienta kaskadowo usuwa jego auta i ich usługi.

### Changes Required:

#### 1. Strona usuwania klienta

**File**: `src/pages/clients/[id]/delete.astro` (nowy)
**Intent**: Umożliwić jawne usunięcie klienta z ostrzeżeniem, że znikną jego auta i historia usług.
**Contract**:
- Guard auth/Supabase; `clientId = Astro.params.id ?? ""`, `isValidId = isUuid(clientId)`, `isDelete = Astro.request.method === "POST"`.
- Wczytanie rekordu (zawsze, także przy POST): `withOperation(logger, { name: "records.client_delete.view" })` → `.from("clients").select("id, full_name, phone").eq("id", clientId).maybeSingle()`; błąd → `logger.error("records.client_delete_view_failed", { operation: "records.client_delete.view", errorCode })`, `loadFailed`; `null` → `notFound`.
- POST (gdy rekord wczytany): `withOperation(logger, { name: "records.client.delete" })` → `deleteClientRecord(supabase, clientId)`. `deleted` → `return Astro.redirect("/clients?info=client-deleted", 303)`. `not_found` → `logger.warn("records.client_delete_not_found", { operation: "records.client.delete" })`, `notFound = true`. `failed` → `logger.error("records.client_delete_failed", { operation: "records.client.delete", errorCode: result.errorCode })`, `deleteError`, status 500.
- Statusy: `notFound` → 404, inaczej `loadFailed` → 503 (błąd usuwania → 500).
- UI: `Layout title="Usuń klienta — Warsztatex"`, karta jak w `clients/[id]/edit.astro:106-119`; 404 „Nie znaleziono klienta”, „Klient nie istnieje lub nie masz do niego dostępu.”, link „Wróć do listy klientów” → `/clients`. H1 „Usuń klienta”. Alerty: `loadFailed` czerwony „Nie udało się pobrać danych klienta. Spróbuj ponownie.”; `deleteError` czerwony. Karta rekordu: nazwa i telefon. Bursztynowe ostrzeżenie `CLIENT_DELETE_WARNING`. Formularz POST z czerwonym przyciskiem „Usuń klienta”; link „Wróć do klienta” → `/clients/${clientId}`.
- Logowanie tylko nazwa operacji i `errorCode`.

#### 2. Lista klientów: komunikat i link Usuń

**File**: `src/pages/clients/index.astro`
**Intent**: Pokazać komunikat po usunięciu klienta (lista jest celem redirectu) i udostępnić wejście do usuwania z listy.
**Contract**:
- Zaimportuj `normalizeRecordInfoMessage`; dodaj `const infoCode = Astro.url.searchParams.get("info"); const infoMessage = infoCode === "client-deleted" ? normalizeRecordInfoMessage(infoCode) : null;` i wyrenderuj emerald alert (klasy jak na stronach szczegółów: `mb-4 rounded-lg border border-emerald-500/30 bg-emerald-900/30 px-3 py-2 text-sm text-emerald-300`) pod nagłówkiem, nad formularzem wyszukiwania.
- Nagłówek kolumny „Edycja” (`:262`, `text-right`) zmień na „Akcje”; w prawo wyrównanej komórce akcji (`:280-284`) dodaj obok „Edytuj” link `<a href={`/clients/${client.id}/delete`} class="text-red-300 hover:underline">Usuń</a>` (kontener `inline-flex items-center gap-3`); zachowaj `data-href`, wyszukiwanie, sortowanie i paginację.

#### 3. Wejście na stronie klienta

**File**: `src/pages/clients/[id].astro`
**Intent**: Udostępnić usunięcie klienta z jego strony obok edycji i dodawania auta.
**Contract**: W grupie akcji nagłówka (`:257-270`) dodaj link „Usuń” → `/clients/${client.id}/delete` (czerwony wariant przycisku obrysowego jak w fazie 3), zachowując „Edytuj” i „Dodaj auto”.

### Success Criteria:

#### Automated Verification:
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`

#### Manual Verification:
- Z listy klientów i strony klienta link „Usuń” otwiera `/clients/[id]/delete` z nazwą, telefonem i ostrzeżeniem o usunięciu aut i historii usług; „Wróć do klienta” wraca bez usuwania.
- Potwierdzenie usuwa klienta i wraca na `/clients` z komunikatem „Klient został usunięty.” na zielonym banerze; klient znika z listy, a jego auta i usługi są usunięte; nieznany lub cudzy UUID daje 404.
- Link „Usuń” w klikalnym wierszu listy klientów otwiera potwierdzenie, nie stronę klienta; wyszukiwarka, sortowanie i paginacja listy klientów działają po zmianach.

**Implementation Note**: Po fazie potwierdź pełną kaskadę klient → auto → usługa na stronie usuniętego auta (404 po usunięciu klienta).

---

## Phase 5: Izolacja w bazie, smoke, dokumentacja i pełna weryfikacja

### Overview

Dowodzi, że DELETE respektuje izolację kont i kaskady, rozszerza smoke o pełny przepływ usuwania (również anonimowy), aktualizuje dokumentację i uruchamia wszystkie kontrole CI.

### Changes Required:

#### 1. Testy pgTAP dla DELETE i kaskad

**File**: `supabase/tests/database/record_deletions_test.sql` (nowy)
**Intent**: Udowodnić warunek ochronny PRD na operacji usuwania: konto usuwa wyłącznie własne rekordy, cudze dane zostają nietknięte, kaskady działają zgodnie ze schematem, anon nic nie usuwa.
**Contract**: `begin; select plan(15); ... select * from finish(); rollback;`. Fixture jak w `record_updates_test.sql:5-26` z dodatkową drugą usługą na tym samym aucie: użytkownicy A/B; klienci A1 (`aaaaaaaa-0000-0000-0000-000000000001`), A2 (`aaaaaaaa-0000-0000-0000-000000000002`), B1 (`bbbbbbbb-0000-0000-0000-000000000001`); auta A1 (`cccccccc-0000-0000-0000-000000000001`), A2 (`cccccccc-0000-0000-0000-000000000002`), B1 (`dddddddd-0000-0000-0000-000000000001`); usługi S1 (`eeeeeeee-0000-0000-0000-000000000001`, auto A1), S2 (`eeeeeeee-0000-0000-0000-000000000002`, auto A1), S3 (`eeeeeeee-0000-0000-0000-000000000003`, auto A2), SB (`ffffffff-0000-0000-0000-000000000001`, auto B1). Rola `authenticated` + `set local request.jwt.claims` dla A (jak `record_updates_test.sql:28-29`). Piętnaście asercji:
1. A usuwa własną usługę S1 → 1 wiersz.
2. S1 nie istnieje (count 0 dla A).
3. S2 na tym samym aucie zostaje.
4. A nie usuwa usługi B (SB) → 0 wierszy.
5. Po przełączeniu claims na B: SB nadal istnieje.
6. A usuwa własne auto A1 → 1 wiersz.
7. Usługa S2 jest usunięta kaskadowo (A widzi 0 wierszy S2).
8. Auto A2 zostaje.
9. Usługa S3 na A2 zostaje.
10. A nie usuwa auta B (B1) → 0 wierszy.
11. A usuwa własnego klienta A2 → 1 wiersz.
12. Auto A2 i usługa S3 są usunięte kaskadowo (A widzi 0 wierszy).
13. A nie usuwa klienta B (B1) → 0 wierszy.
14. Anon nie usuwa żadnego wiersza (wspólny `with` z `delete` na `clients`/`vehicles`/`services` zwraca sumę 0; `set local role anon; set local request.jwt.claims = '{}'`).
15. Po `reset role`: dane B (klient B1, auto B1, usługa SB) nadal istnieją (count 3).
W asercjach 5 i po powrocie do A przełączaj `set local request.jwt.claims` między kontami.

#### 2. Smoke usuwania

**File**: `scripts/smoke.mjs`
**Intent**: Pokryć pełny przepływ usuwania przez HTTP: anonimowe przekierowania, potwierdzenia, usunięcie i kaskadę, komunikaty oraz 404 po usunięciu, bez psucia istniejących kroków.
**Contract**:
- Dodaj stałe komunikatów i ostrzeżeń: `clientDeletedMessage = "Klient został usunięty."`, `vehicleDeletedMessage = "Auto zostało usunięte."`, `serviceDeletedMessage = "Usługa została usunięta."`, `clientDeleteWarning`, `vehicleDeleteWarning`, `serviceDeleteWarning` (dokładne treści z `records.ts`).
- W `anonymousSteps` po krokach edycji (`:147-166`) dodaj trzy kroki: `GET /clients/00000000-0000-4000-8000-000000000000/delete`, `/vehicles/.../delete`, `/services/.../delete` → `302` na `/auth/signin` z `OBSERVABILITY_HEADERS`.
- W bloku `allowWrites`, **na końcu listy** (po kroku „vehicle edit keeps the typed model on a duplicate registration”, `:774-786`), dodaj kroki w tej kolejności (żeby nie unieważnić wcześniejszych asercji):
  1. `GET /services/${createdServiceId}/delete` → 200, nagłówki, `bodyIncludes: updatedServiceDescription` i `serviceDeleteWarning`.
  2. `POST /services/${createdServiceId}/delete` → 303, `location: /vehicles/${createdVehicleId}?info=service-deleted`.
  3. `GET /vehicles/${createdVehicleId}?info=service-deleted` → 200, nagłówki, `bodyIncludes: serviceDeletedMessage`, `bodyExcludes: updatedServiceDescription`.
  4. `GET /services/${createdServiceId}/delete` po usunięciu → 404.
  5. `GET /vehicles/${secondVehicleId}/delete` → 200, nagłówki, `bodyIncludes: secondRegistrationNumber` i `vehicleDeleteWarning`.
  6. `POST /vehicles/${secondVehicleId}/delete` → 303, `location: /clients/${createdClientId}?info=vehicle-deleted`.
  7. `GET /clients/${createdClientId}?info=vehicle-deleted` → 200, nagłówki, `bodyIncludes: vehicleDeletedMessage`, `bodyExcludes: secondRegistrationNumber`.
  8. `GET /clients/${createdClientId}/delete` → 200, nagłówki, `bodyIncludes: updatedClientName` i `clientDeleteWarning`.
  9. `POST /clients/${createdClientId}/delete` → 303, `location: /clients?info=client-deleted`.
  10. `GET /clients?info=client-deleted` → 200, nagłówki, `bodyIncludes: clientDeletedMessage`, `bodyExcludes: updatedClientName`.
  11. `GET /clients/${createdClientId}/delete` po usunięciu → 404.
  12. `GET /vehicles/${createdVehicleId}` po usunięciu klienta → 404 (kaskada klient → auto → usługa).
- Nie zmieniaj istniejących kroków ani kolejności; nowe kroki muszą używać istniejących zmiennych (`createdServiceId`, `secondVehicleId`, `createdVehicleId`, `createdClientId`).

#### 3. Dokumentacja

**File**: `README.md`, `AGENTS.md`
**Intent**: Opisać nowe trasy usuwania, kaskady, komunikaty i wzorzec potwierdzenia, żeby dokumentacja nie opisywała już usuwania jako planowanego.
**Contract**:
- README: w `## Status projektu` przenieś usuwanie z `Planowane` do `Zaimplementowane` (bullet o stronach `[id]/delete`, kaskadach i komunikatach); w tabelach tras dodaj `/clients/[id]/delete` (GET/POST, `303` → `/clients?info=client-deleted`), `/vehicles/[id]/delete` (`303` → `/clients/<client_id>?info=vehicle-deleted`), `/services/[id]/delete` (`303` → `/vehicles/<vehicle_id>?info=service-deleted`) z opisem 404/500/503 i ogólnego ostrzeżenia kaskady; zaktualizuj `GET /clients` o `info=client-deleted`; dopisz do prozy `Klienci i auta` (`:229-231`) wzorzec potwierdzenia i linki „Usuń” obok „Edytuj”; zaktualizuj sekcję testów jednostkowych (`:259`) o `record-deletions.test.ts`, pgTAP (`:271`) o `record_deletions_test.sql`, smoke (`:275-285`) o kroki usuwania; w tabeli skryptów (`:152`), drzewie projektu (`:164,170,178-180,191`) i opisie smoke uwzględnij usuwanie.
- AGENTS.md: w akapicie otwierającym opisz usuwanie jako zrealizowane (planowane zostają AI search i speech-to-text); w `Architecture and style` dopisz jedno zdanie, że strony `[id]/delete` obsługują GET (potwierdzenie z ogólnym ostrzeżeniem kaskady) i POST (`303` z `?info=*-deleted`), linki „Usuń” są obok „Edytuj” łącznie z listami, kaskady realizują FK `on delete cascade`, a lista `/clients` allowlistuje `client-deleted`; w opisie `npm run smoke` uwzględnij usuwanie.
- Nie zmieniaj `wrangler.jsonc`, konfiguracji CI ani sekcji o migracjach produkcyjnych (poza ewentualnym opisem smoke, jeśli wymienia tylko zapis i edycję).

### Success Criteria:

#### Automated Verification:
- Baza i pgTAP przechodzą na czystym stanie: `npm run db:reset && npm run db:test`
- Testy jednostkowe przechodzą: `npm test`
- Lint przechodzi: `npm run lint`
- Typecheck przechodzi: `npx astro sync && npx astro check`
- Build przechodzi: `npm run build`
- Smoke z usuwaniem przechodzi: uruchom `npm run preview`, następnie `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke`
- Smoke anonimowy przechodzi: `SMOKE_ANONYMOUS=1 BASE_URL=http://localhost:4321 npm run smoke`
- Typy pozostają bez zmian (brak migracji): `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts`

#### Manual Verification:
- Dwa konta: próba usunięcia klienta/auta/usługi drugiego konta przez GET i POST daje 404 i nie usuwa danych; logi zawierają tylko nazwy operacji i kody błędów, bez nazwisk, telefonów, marek, modeli, numerów ani opisów.
- README i AGENTS.md poprawnie opisują usuwanie, nowe trasy, kaskady, komunikaty i różnicę względem create/edycji.
- Pełny przepływ na preview: potwierdzenia i usuwanie trzech encji, polskie komunikaty, kaskady klient → auto → usługa, nagłówki `X-Request-Id`/`Server-Timing`, brak regresji list, filtrów, sortowania i edycji.

**Implementation Note**: To faza domykająca; po zielonych kontrolach automatycznych i potwierdzeniu manualnym zmiana jest gotowa do review przed pushem.

---

## Testing Strategy

### Unit Tests:

- `src/lib/record-deletions.test.ts`: tabela, wywołanie `delete()`, filtr `id`, `select("id")`, sukces, `not_found` dla `data: null`, błąd z generycznym komunikatem i zachowanym `errorCode`; brak pól technicznych i PII w wyniku.
- `src/lib/records.test.ts`: dokładne treści `CLIENT_DELETED_MESSAGE`/`VEHICLE_DELETED_MESSAGE`/`SERVICE_DELETED_MESSAGE`/`RECORD_DELETE_FAILED_MESSAGE`/`*_DELETE_WARNING`, mapowanie `client-deleted`/`vehicle-deleted`/`service-deleted`, `"deleted"` nadal nieznany.

### Integration Tests:

- pgTAP `supabase/tests/database/record_deletions_test.sql`: własne/cudze usługi, auta i klienta; kaskady usługa → auto → klient; anon; dane drugiego konta nietknięte.
- Smoke `scripts/smoke.mjs`: anonimowe redirecty nowych tras, potwierdzenia GET, usunięcie POST z komunikatami `?info=*-deleted`, 404 po usunięciu, kaskada klient → auto → usługa.

### Manual Testing Steps:

1. Z listy klientów i strony klienta otwórz potwierdzenie usunięcia klienta; sprawdź dane, ostrzeżenie i powrót „Wróć do klienta” bez usuwania.
2. Usuń usługę z historii auta; sprawdź komunikat sukcesu i brak usługi na stronie auta.
3. Usuń auto z listy, strony auta i tabeli klienta; sprawdź komunikat na stronie klienta, zniknięcie auta i 404 jego strony.
4. Usuń klienta z listy; sprawdź komunikat na liście oraz zniknięcie jego aut i usług (strona auta 404).
5. Otwórz strony potwierdzenia z UUID innego konta oraz wyślij POST na cudzy rekord; sprawdź 404 i brak zmian w danych.
6. Sprawdź logi (tylko operacje i `errorCode`, bez PII) oraz nagłówki `X-Request-Id` i `Server-Timing`.

## Performance Considerations

- DELETE filtruje po kluczu głównym `id` z RLS `auth.uid()`; kaskady używają indeksów `vehicles_client_id_idx` (`supabase/migrations/20261215110307_clients_and_vehicles.sql:51`) i `services_vehicle_id_idx` (`supabase/migrations/20261215142106_services_history.sql:21`).
- Brak dodatkowych zapytań `count` na stronach potwierdzenia (decyzja: ogólne ostrzeżenie); strona usługi dokłada tylko wczytanie kontekstu auta i właściciela jak w edycji, a strony auta i klienta wykonują jedno `maybeSingle` rekordu i DELETE.
- Listy nie zyskują nowych zapytań; lista klientów dostaje wyłącznie allowlisting `?info=`.
- Logi nie zawierają danych rekordu, więc długość wpisów nie rośnie z rozmiarem opisu usługi.

## Migration Notes

Brak migracji i zmian schematu. Polityki `delete` (`clients_delete_own`, `vehicles_delete_own`, `services_delete_own`) oraz composite FK z `on delete cascade` już istnieją w migracjach `20261215110307_clients_and_vehicles.sql` i `20261215142106_services_history.sql`. Po zmianach `npm run db:types` musi wygenerować identyczny `src/lib/database.types.ts` (pusty diff); wdrożenie produkcyjne nie wymaga `supabase db push`.

## References

- PRD v4: FR-008 (`context/foundation/prd.md:87`), guardraile (`:43-44`), Access Control (`:121`), Non-Goals (`:123-129`).
- Roadmapa: S-06 (`context/foundation/roadmap.md:155-165`), tabela `At a glance` (`:51`), done S-02/S-03 (`:202-203`).
- Schemat: `supabase/migrations/20261215110307_clients_and_vehicles.sql` (polityki `delete`, FK kaskadowe, indeksy), `supabase/migrations/20261215142106_services_history.sql` (polityka `delete`, FK kaskadowa, indeks).
- Wzorce edycji/wyjątków: `src/lib/records.ts`, `src/lib/record-updates.ts`, `src/lib/record-edit.ts`, `src/pages/clients/[id]/edit.astro`, `src/pages/vehicles/[id]/edit.astro`, `src/pages/services/[id]/edit.astro`, `src/pages/vehicles/[id].astro`, `src/pages/clients/[id].astro`, `src/pages/clients/index.astro`, `src/pages/vehicles/index.astro`.
- Middleware i UI: `src/middleware.ts`, `src/components/records/ClickableRows.astro`, `src/components/records/RecordsNav.astro`, `src/layouts/Layout.astro`.
- Testy: `src/lib/record-updates.test.ts`, `src/lib/records.test.ts`, `supabase/tests/database/record_updates_test.sql`, `supabase/tests/database/owner_isolation_test.sql`, `scripts/smoke.mjs`, `.github/workflows/ci.yml`.
- Dokumentacja i lekcje: `README.md`, `AGENTS.md`, `context/foundation/lessons.md`.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Wspólna warstwa usuwania i komunikaty

#### Automated

- [x] 1.1 Testy jednostkowe nowych modułów przechodzą: `npx vitest run src/lib/records.test.ts src/lib/record-deletions.test.ts` — b6678da
- [x] 1.2 Pełny zestaw testów przechodzi: `npm test` — b6678da
- [x] 1.3 Lint przechodzi: `npm run lint` — b6678da
- [x] 1.4 Typecheck przechodzi: `npx astro sync && npx astro check` — b6678da

### Phase 2: Usuwanie usługi

#### Automated

- [x] 2.1 Testy jednostkowe przechodzą: `npm test` — 2bdc839
- [x] 2.2 Lint przechodzi: `npm run lint` — 2bdc839
- [x] 2.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 2bdc839
- [x] 2.4 Build przechodzi: `npm run build` — 2bdc839

#### Manual

- [x] 2.5 Ze strony auta link „Usuń” w wierszu usług otwiera `/services/[id]/delete` z datą, opisem, kontekstem auta i ostrzeżeniem; „Wróć do auta” wraca bez usuwania, a nagłówek „Akcje” i oba linki są czytelne w tabeli. — 2bdc839
- [x] 2.6 Potwierdzenie usuwa usługę i wraca na stronę auta z komunikatem „Usługa została usunięta.”, a usługa znika z historii; ponowne otwarcie `/services/[id]/delete` po usunięciu oraz nieznany lub cudzy UUID dają 404; „Edytuj” w innych wierszach nadal działa. — 2bdc839

### Phase 3: Usuwanie auta

#### Automated

- [x] 3.1 Testy jednostkowe przechodzą: `npm test` — 69eaf15
- [x] 3.2 Lint przechodzi: `npm run lint` — 69eaf15
- [x] 3.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 69eaf15
- [x] 3.4 Build przechodzi: `npm run build` — 69eaf15

#### Manual

- [x] 3.5 Z listy aut, strony auta i tabeli aut klienta link „Usuń” otwiera `/vehicles/[id]/delete` z numerem, marką/model i ostrzeżeniem o usunięciu historii usług; „Wróć do auta” wraca bez usuwania. — 69eaf15
- [x] 3.6 Potwierdzenie usuwa auto wraz z usługami i wraca na stronę klienta z komunikatem „Auto zostało usunięte.”; auto znika z listy aut i tabeli klienta, a strona usuniętego auta daje 404; nieznany lub cudzy UUID daje 404. — 69eaf15
- [x] 3.7 Linki „Usuń” w klikalnych wierszach listy aut i tabeli klienta otwierają potwierdzenie, nie stronę rekordu; nagłówek „Akcje” i układ tabeli pozostają czytelne. — 69eaf15

### Phase 4: Usuwanie klienta

#### Automated

- [x] 4.1 Testy jednostkowe przechodzą: `npm test` — 9473e37
- [x] 4.2 Lint przechodzi: `npm run lint` — 9473e37
- [x] 4.3 Typecheck przechodzi: `npx astro sync && npx astro check` — 9473e37
- [x] 4.4 Build przechodzi: `npm run build` — 9473e37

#### Manual

- [x] 4.5 Z listy klientów i strony klienta link „Usuń” otwiera `/clients/[id]/delete` z nazwą, telefonem i ostrzeżeniem o usunięciu aut i historii usług; „Wróć do klienta” wraca bez usuwania. — 9473e37
- [x] 4.6 Potwierdzenie usuwa klienta i wraca na `/clients` z komunikatem „Klient został usunięty.” na zielonym banerze; klient znika z listy, a jego auta i usługi są usunięte; nieznany lub cudzy UUID daje 404. — 9473e37
- [x] 4.7 Link „Usuń” w klikalnym wierszu listy klientów otwiera potwierdzenie, nie stronę klienta; wyszukiwarka, sortowanie i paginacja listy klientów działają po zmianach. — 9473e37

### Phase 5: Izolacja w bazie, smoke, dokumentacja i pełna weryfikacja

#### Automated

- [x] 5.1 Baza i pgTAP przechodzą na czystym stanie: `npm run db:reset && npm run db:test` — 12225b2
- [x] 5.2 Testy jednostkowe przechodzą: `npm test` — 12225b2
- [x] 5.3 Lint przechodzi: `npm run lint` — 12225b2
- [x] 5.4 Typecheck przechodzi: `npx astro sync && npx astro check` — 12225b2
- [x] 5.5 Build przechodzi: `npm run build` — 12225b2
- [x] 5.6 Smoke z usuwaniem przechodzi: uruchom `npm run preview`, następnie `SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke` — 12225b2
- [x] 5.7 Smoke anonimowy przechodzi: `SMOKE_ANONYMOUS=1 BASE_URL=http://localhost:4321 npm run smoke` — 12225b2
- [x] 5.8 Typy pozostają bez zmian (brak migracji): `npm run db:types`, następnie `git diff --exit-code -- src/lib/database.types.ts` — 12225b2

#### Manual

- [x] 5.9 Dwa konta: próba usunięcia klienta/auta/usługi drugiego konta przez GET i POST daje 404 i nie usuwa danych; logi zawierają tylko nazwy operacji i kody błędów, bez nazwisk, telefonów, marek, modeli, numerów ani opisów. — 12225b2
- [x] 5.10 README i AGENTS.md poprawnie opisują usuwanie, nowe trasy, kaskady, komunikaty i różnicę względem create/edycji. — 12225b2
- [x] 5.11 Pełny przepływ na preview: potwierdzenia i usuwanie trzech encji, polskie komunikaty, kaskady klient → auto → usługa, nagłówki `X-Request-Id`/`Server-Timing`, brak regresji list, filtrów, sortowania i edycji. — 12225b2
