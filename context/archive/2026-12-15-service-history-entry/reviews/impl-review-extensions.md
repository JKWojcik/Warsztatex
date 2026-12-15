<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Rozszerzenia list (filtr, paging, sortowanie) po S-03

- **Plan**: context/changes/service-history-entry/plan.md (S-03) + niezacommitowane rozszerzenia zakresu
- **Scope**: Working tree (post-review extensions)
- **Reviewed phases**: none (working-tree extensions)
- **Date**: 2026-12-15
- **Verdict**: APPROVED
- **Findings**: 0 critical 1 warning 8 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | WARNING |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Potwierdzenie „Auto zostało dodane” nie pojawia się po zapisie auta

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/vehicles/[id].astro:239-241 vs src/pages/api/vehicles.ts:73
- **Detail**: `/api/vehicles` przekierowuje na `/vehicles/<id>?info=vvehicle-created`, ale strona auta akceptuje wyłącznie `info=service-created`, więc komunikat `VEHICLE_CREATED_MESSAGE` nigdy się nie renderuje. Potwierdzone HTTP: Location zawiera `info=vvehicle-created`, a strona nie zawiera „Auto zostało dodane.”. To regresja widoczna po S-02 (wcześniej komunikat był na stronie klienta).
- **Fix**: Przyjmować oba kody (`vvehicle-created` i `service-created`) na stronie auta i dodać krok smoke sprawdzający komunikat po zapisie auta.
- **Decision**: FIXED (Fix) — vehicle-created i service-created obsługiwane, krok smoke dodany

### F2 — Smoke „znajduje” elementy także wtedy, gdy lista jest pusta, bo echo `q` zawiera szukaną frazę

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: scripts/smoke.mjs:296-299, 326-329, 346-349
- **Detail**: Kroki `bodyIncludes` używają tej samej frazy, którą strona wpisuje w `value={filterQuery}` (np. nazwa klienta lub numer rejestracyjny), więc asercja przechodzi nawet gdy filtr zwróci zero wierszy. Test chroni renderowanie, nie działanie filtra.
- **Fix**: Dodać `bodyExcludes: "Brak … pasujących do frazy."` do kroków „finds” lub asertować wartość nieechowaną w input (np. telefon).
- **Decision**: FIXED (Fix) — smoke „finds” wymaga braku komunikatu o pustych wynikach

### F3 — README nie opisuje w pełni nowych sortowań i kroków smoke

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: README.md:217 (wiersz `/clients` bez `sort`), README.md:273 (opis smoke bez nowych kroków)
- **Detail**: Tabela `/clients` nie wymienia `sort` (opis tylko w akapicie), a sekcja smoke nie wspomina sortowań, stron poza zakresem ani odrzucania `*` na listach.
- **Fix**: Uzupełnić wiersz `/clients` o `sort` i zaktualizować opis smoke o nowe kroki.
- **Decision**: FIXED (Fix) — README uzupełnione o sortowanie i nowe kroki smoke

### F4 — Powielone bloki count + data + sort w czterech stronach

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architecture
- **Location**: src/pages/clients/index.astro:51-89, src/pages/vehicles/index.astro:53-99, src/pages/clients/[id].astro:88-137, src/pages/vehicles/[id].astro:123-196
- **Detail**: Każda strona dwukrotnie buduje identyczne warunki filtra (count i data) oraz duplikuje etykiety sortowań względem allowlist w `records.ts`. Rozjazd filtra count/data daje fałszywe `totalPages` (phantom „Następna”, błędna strona poza zakresem), a smoke z jednym rekordem tego nie wykryje.
- **Fix**: Wydzielić budowanie filtra/sortu do testowalnych helperów w `records.ts` (jedno źródło dla count i data) i wyprowadzić etykiety z allowlist; opcjonalnie wspólny helper paginacji.
- **Decision**: FIXED (Fix A) — wspólne buildery clientSearchFilter/vehicleSearchFilter w count+data, testy jednostkowe

### F5 — Niepoprawny `q` pokazuje pełną listę pod alertem

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/clients/index.astro:31-33,138-140; src/pages/vehicles/index.astro:31-33; src/pages/clients/[id].astro:42-44,303-309; src/pages/vehicles/[id].astro:43-45,405-411
- **Detail**: Fraza ze znakiem odrzuconym (przecinek, cudzysłów, nawias) ustawia `filterActive=false`, więc pod komunikatem o błędzie renderuje się cała lista bez filtra. Użytkownik może odczytać te wiersze jako wyniki wyszukiwania.
- **Fix**: Przy błędzie filtra renderować pustą listę/stan „popraw filtr” zamiast pełnej listy (spójnie z błędnym zakresem dat).
- **Decision**: FIXED (Fix A+usługi) — błędny filtr blokuje listę na czterech widokach

### F6 — Liczniki aut na stronie klientów i opcje formularza usługi są ograniczone przez `max_rows`

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/clients/index.astro:103-118; src/pages/services/new.astro:28-36; supabase/config.toml:18
- **Detail**: `.in("client_id", clientIds)` bez limitu może zostać ucięty przy `max_rows=1000`, zaniżając „Auta: N” bez błędu. Podobnie formularz usługi pobiera wszystkie auta/klientów (pre-existing) i powyżej 1000 opcji ucięłby listę.
- **Fix**: Dla liczników użyć agregatu/RPC albo świadomie udokumentować limit; dla formularza rozważyć wyszukiwany wybór auta w przyszłości.
- **Decision**: FIXED (Fix A) — liczniki aut partiami po 1000; formularz usługi z wyszukiwaniem aut (limit 100)

### F7 — Martwa gałąź `info` na formularzu usługi

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/services/new.astro:68-69
- **Detail**: Po zawężeniu do `service-created` żaden redirect nie trafia na `/services/new?info=service-created` (sukces idzie na stronę auta, błędy przez `?error=`), więc gałąź jest nieosiągalna.
- **Fix**: Usunąć obsługę `info` z formularza albo zaplanować producenta tego kodu.
- **Decision**: FIXED (Fix) — usunięta nieosiągalna gałąź info

### F8 — Duplikacja walidacji UUID na stronie klienta

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/clients/[id].astro:30
- **Detail**: Strona klienta deklaruje lokalny `UUID_PATTERN`, podczas gdy strona auta używa `isUuid` z `records.ts`.
- **Fix**: Użyć `isUuid` z `records.ts` i usunąć lokalny wzorzec.
- **Decision**: FIXED (Fix) — isUuid zamiast lokalnego wzorca UUID

### F9 — Sortowania „A–Z” zależą od collation bazy

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/clients/index.astro:82-87; src/pages/vehicles/index.astro:84-89; src/pages/clients/[id].astro:119-124
- **Detail**: Przy typowej collation `C` polskie znaki sortują się bajtowo (np. „Łukasz” po „Zbigniew”), więc etykiety „Nazwa A–Z”/„Numer A–Z” mogą wyglądać nietypowo. Kolejność jest deterministyczna — to kosmetyka.
- **Fix**: Zaakceptować i udokumentować albo sortować po znormalizowanej kolumnie (`lower`/`unaccent` + indeks).
- **Decision**: FIXED (Fix A) — kolumny *_sort (lower+unaccent), migracja i pgTAP
