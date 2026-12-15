<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Rozszerzenia list, tabel i UX (S-03, Phase 5)

- **Plan**: context/changes/service-history-entry/plan.md
- **Scope**: Working tree po fazach 1–4 (HEAD 6bfd221) + Phase 5 / Addendum
- **Reviewed phases**: 5
- **Date**: 2026-12-15
- **Verdict**: APPROVED
- **Findings**: 0 critical 3 warnings 12 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | WARNING |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Live search gubi aktywne sortowanie

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Plan Adherence
- **Location**: src/components/records/LiveSearch.astro:20-44, formularze list
- **Detail**: `refresh()` budował URL tylko z pól formularza; `sort` nie było polem, więc wyszukiwanie resetowało sortowanie i usuwało je z URL (także w klasycznym GET).
- **Fix**: Ukryte pole `sort` w formularzach czterech widoków + krok smoke (`name="sort" value="owner"`).
- **Decision**: FIXED

### F2 — Przerwane żądanie gasiło `aria-busy` nowszego żądania

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Location**: src/components/records/LiveSearch.astro:45-95
- **Detail**: `finally` starszego abortowanego żądania usuwało wskaźnik ładowania, gdy nowsze żądanie było w locie.
- **Fix**: token `requestId`; stan busy czyszczony tylko przez aktualne żądanie.
- **Decision**: FIXED

### F3 — Kolejność migracji a automatyczny deploy

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM
- **Dimension**: Safety & Quality
- **Location**: README.md (Migracje produkcyjne), src/pages/clients/index.astro, src/pages/vehicles/index.astro
- **Detail**: deploy startuje z pushem na `master`, a `db push` jest ręczny; bez migracji widoków listy zwracają błąd.
- **Fix**: README wymaga `db push` przed push/merge na `master`, opisuje blokady `ALTER TABLE`/indeksów.
- **Decision**: DOCUMENTED (kolejność migracji w README)

### F4 — Założenie schematu `unaccent` i EXECUTE funkcji

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261215203000_list_sort_columns.sql
- **Detail**: `if not exists` nie przenosi istniejącej extensji do `extensions`, a wrapper wymaga `extensions.unaccent`; brak jawnego grantu EXECUTE dla authenticated.
- **Fix**: `DO` przenoszący relokowalną extensję do `extensions`, `create schema if not exists`, `grant execute ... to authenticated`.
- **Decision**: FIXED

### F5 — Podmiana DOM i obsługa przekierowań

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Location**: src/components/records/LiveSearch.astro:56-90
- **Detail**: `innerHTML` i `history.replaceState` przed potwierdzeniem podmiany; przekierowanie na logowanie zostawiało starą listę.
- **Fix**: `replaceChildren`, brak historii bez `#records`, `response.redirected → location.assign`.
- **Decision**: FIXED

### F6 — Alert filtra poza podmienianym regionem

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Pattern Consistency
- **Location**: strony list
- **Detail**: live search podmieniał `#records`, a alert `filterError` był nad formularzem i się nie aktualizował.
- **Fix**: alert przeniesiony do `#records` na czterech widokach.
- **Decision**: FIXED

### F7 — Klikalne wiersze a modyfikatory i zaznaczanie tekstu

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Pattern Consistency
- **Location**: src/components/records/ClickableRows.astro
- **Detail**: Ctrl/Cmd-klik i zaznaczanie tekstu nawigowały wiersz.
- **Fix**: pomijanie `button !== 0`, modyfikatorów i niepustej selekcji.
- **Decision**: FIXED

### F8 — Uprawnienia widoków

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261215213000_list_views_and_description_sort.sql
- **Detail**: widoki mają `security_invoker`, ale domyślne granty zostawiały SELECT dla `anon`.
- **Fix**: `revoke all ... from anon`; `user_id` pozostaje dla relacji PostgREST.
- **Decision**: FIXED

### F9 — Luki testowe

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Success Criteria
- **Location**: supabase/tests/database/list_views_test.sql, scripts/smoke.mjs
- **Detail**: brak przypadku klienta bez aut i anon w widoku; brak asercji zachowania sortu w formularzu.
- **Fix**: dodane asercje zero-aut, anon i `sort` w formularzu smoke.
- **Decision**: FIXED (DOM live search pozostaje manualny — brak frameworka przeglądarkowego)

### F10 — Dokumentacja

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Pattern Consistency
- **Location**: README.md, AGENTS.md
- **Detail**: AGENTS twierdził, że historia usług ma klikalne wiersze; README przypisywał liście aut klienta kody `owner`; opis smoke sugerował pełne pokrycie w trybie anonimowym.
- **Fix**: dokumentacja poprawiona; plan/brief uzupełnione o Phase 5.
- **Decision**: FIXED

### F11 — Wydajność live search i count

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🔎 MEDIUM
- **Dimension**: Architecture
- **Location**: LiveSearch.astro, strony list
- **Detail**: każde wyszukanie to pełny SSR + count + data; `count: exact` osobno; `%q%` nie korzysta z indeksu.
- **Decision**: ACCEPTED (MVP; ewentualny partial/JSON endpoint w kolejnym wycinku)

### F12 — `aria-live` dla wyników

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Detail**: `aria-busy` jest, ale zmiana liczby wyników nie jest ogłaszana.
- **Decision**: FIXED (aria-live)

### F13 — PII w URL wyszukiwania

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Detail**: telefon/fraza trafia do historii przeglądarki i logów proxy; aplikacja loguje tylko `pathname`.
- **Decision**: ACCEPTED (Cache-Control/Referrer-Policy do rozważenia przy publicznym deployu)

### F14 — Brak widocznego przycisku przy awarii JS

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Pattern Consistency
- **Detail**: przycisk ukryty w HTML; przy zablokowanym module live search Enter nadal wysyła formularz, ale brak widocznej akcji.
- **Decision**: ACCEPTED (świadomy kompromis przeciw mignięciu)

### F15 — API usług gubi komunikat przy braku auta

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Safety & Quality
- **Detail**: `POST /api/services` bez poprawnego `vehicle` przekierowuje `?error=`, ale strona bez auta od razu wraca na `/vehicles`.
- **Decision**: FIXED (komunikat i stan bez auta na /services/new)

### F16 — `owner` na liście aut klienta

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW
- **Dimension**: Pattern Consistency
- **Detail**: `parseVehicleSort` przyjmuje `owner`, ale strona klienta nie ma kolumny właściciela; sort cicho spada do `make`.
- **Fix**: README zawężone do `make`/`plate`/`newest`/`oldest`; fallback bez błędu.
- **Decision**: FIXED (zawężone sortowania strony klienta)
