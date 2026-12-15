<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Klient i przypisane auto (S-02)

- **Plan**: `context/changes/client-and-vehicle-records/plan.md`
- **Scope**: Full plan (wszystkie fazy)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-15
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Produkcyjny smoke zapisuje trwałe dane testowe przy każdym deployu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: `.github/workflows/ci.yml:127-138`, `scripts/smoke.mjs:136-179`
- **Detail**: Deploy job uruchamia `npm run smoke` przeciw `PRODUCTION_URL` (do trzech prób), a rozszerzony smoke tworzy konto, klienta i auto. Skrypt tylko się wylogowuje (`scripts/smoke.mjs:190`), więc każdy deploy zostawia w produkcji wiersze z PII (nazwa, telefon, numer rejestracyjny) oraz konto z publicznym, stałym hasłem testowym. Job `smoke` w CI (lokalny Supabase) jest bezpieczny; problem dotyczy wyłącznie joba `deploy`.
- **Fix A ⭐ Recommended**: Gate'ować kroki zapisu w smoke flagą środowiskową (`SMOKE_WRITE_STEPS=1`), ustawianą w lokalnym jobie `smoke` i lokalnych instrukcjach; produkcyjny deploy uruchamia smoke bez zapisów (auth, listy, nagłówki, 404).
  - Strength: Produkcja nie dostaje testowych PII; pełna ścieżka zapisu jest już sprawdzana na tym samym buildzie w jobie `smoke`.
  - Tradeoff: Produkcyjny deploy nie testuje end-to-end zapisu; pokrywa go test lokalny i pgTAP.
  - Confidence: HIGH — zmiana ogranicza się do smoke i jednej zmiennej w CI.
  - Blind spot: Nie sprawdzono, czy `PRODUCTION_URL` jest ustawione w repozytorium; jeśli nie, ryzyko jest uśpione do momentu włączenia zmiennej.
- **Fix B**: Skierować produkcyjny smoke na osobny projekt Supabase przeznaczony do testów, z czyszczeniem danych.
  - Strength: Nadal testuje zapis na infrastrukturze zbliżonej do produkcji.
  - Tradeoff: Wymaga drugiego projektu, sekretów i polityki czyszczenia; większy koszt operacyjny.
  - Confidence: MEDIUM — zależy od dostępnych projektów i sekretów.
  - Blind spot: Nie zweryfikowano kosztów i konfiguracji drugiego projektu.
- **Decision**: FIXED via Fix A + production anonymous mode — local smoke writes only with `SMOKE_WRITE_STEPS=1`; production deploy runs `SMOKE_ANONYMOUS=1`, creates no account and no data.

### F2 — Błąd zapisu auta gubi wybranego klienta i może zapisać auto pod złym klientem

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/api/vehicles.ts:31,56`, `src/pages/vehicles/new.astro:40-41,86-90`
- **Detail**: Każdy błąd (`RECORD_INVALID_FORM_MESSAGE`, `mapRecordError`) przekierowuje do `/vehicles/new?error=...` bez `client`. Formularz preselekcjonuje klienta tylko z `?client=`, więc po duplikacie numeru lub błędzie walidacji przeglądarka wybiera pierwszą opcję. Użytkownik może zapisać poprawione auto pod innym klientem; RLS utrzymuje dane w koncie, ale przypisanie do złego klienta jest ciche.
- **Fix**: Dołączać zwalidowany `client_id` do każdego redirectu błędu (`/vehicles/new?client=<id>&error=...`) i dodać przypadek w `src/lib/record-routes.test.ts`; strona już potrafi preselekcjonować poprawny identyfikator.
  - Strength: Wykorzystuje istniejący mechanizm preselekcji; jedna zmiana w redirectach i teście.
  - Tradeoff: Minus — dodatkowy parametr w URL; brak istotnego kosztu.
  - Confidence: HIGH — strona waliduje `?client` względem listy klientów.
  - Blind spot: None significant.
- **Decision**: FIXED — redirecty błędów zachowują zwalidowany `client_id`; testy tras pokrywają warianty.

### F3 — Lista wyboru klienta nie rozróżnia osób o tym samym imieniu i nazwisku

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/vehicles/new.astro:22,86-90`
- **Detail**: Formularz auta ładuje i wyświetla tylko `full_name`, a nazwy klientów nie są unikalne (świadoma decyzja S-02). Dwie osoby o tej samej nazwie są nierozróżnialne w `<select>`.
- **Fix**: Dodać telefon do etykiety opcji (`full_name — phone`) i do zapytania w formularzu auta.
- **Decision**: FIXED — opcje wyboru pokazują nazwę i telefon.

### F4 — `return=vehicle` ginie przy błędzie formularza klienta

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: `src/pages/api/clients.ts:31,37`, `src/pages/clients/new.astro:6,21`
- **Detail**: Ukryte pole `return=vehicle` jest wysyłane, ale redirecty błędów nie zachowują tej wartości. Po błędzie walidacji użytkownik trafia na `/clients/new?error=...` bez flagi, więc po poprawnym zapisie nie wraca do formularza auta, mimo że README dokumentuje ten przepływ.
- **Fix**: Odczytywać `return` z formularza i dołączać `return=vehicle` do redirectów błędów, gdy został wysłany; pokryć testem.
- **Decision**: FIXED — redirecty błędów zachowują `return=vehicle`; dodano test.

### F5 — Oczekiwany duplikat numeru jest logowany na poziomie `error`

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: `src/pages/api/vehicles.ts:52`, `src/pages/api/auth/signin.ts:35`
- **Detail**: `23505` to normalny wynik użytkownika z mapowanym polskim komunikatem, a logowany jest jako `error`; analogiczne porażki auth używają `warn`. Zawyża to alerty i utrudnia odróżnienie defektów od oczekiwanych odrzuceń.
- **Fix**: Logować `23505` jako `warn`, a `error` rezerwować dla nieoczekiwanych kodów.
- **Decision**: FIXED — duplikat logowany jako `warn`; test potwierdza brak wpisu `error`.

### F6 — Asercja duplikatu w smoke jest zbyt słaba

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: `scripts/smoke.mjs:186-189`
- **Detail**: Krok sprawdza tylko prefiks `Location` `/vehicles/new?error=`; błędny formularz lub brak klienta również pasują, więc złamany unikalny indeks lub złe mapowanie mogą przejść niezauważone.
- **Fix**: Asertować zakodowany komunikat `DUPLICATE_REGISTRATION_MESSAGE` w `Location`, nie sam prefiks.
- **Decision**: FIXED — smoke sprawdza `locationIncludes` z zakodowanym komunikatem duplikatu.

### F7 — Strona klienta wykonuje dwa sekwencyjne zapytania do bazy

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: `src/pages/clients/[id].astro:44-91`
- **Detail**: Zapytanie o auta zależy wyłącznie od zwalidowanego `clientId`, ale jest uruchamiane dopiero po zapytaniu o klienta. To dodaje pełny round-trip do każdego wejścia na stronę klienta.
- **Fix**: Uruchomić oba zapytania równolegle (`Promise.all`) po walidacji UUID i wyliczyć 404 z wyniku klienta.
- **Decision**: FIXED — zapytania klienta i aut działają równolegle.
