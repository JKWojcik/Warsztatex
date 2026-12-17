<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Cross-account and data-integrity HTTP coverage

- **Plan**: context/changes/testing-cross-account-data-integrity/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-17
- **Verdict**: APPROVED
- **Findings**: 0 critical 0 warnings 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Success Criteria Verification

- **Static + unit + typecheck + build**: `npx astro sync && npm run lint && npm test && npx astro check && npm run build` → PASS (20 plików / 520 testów, astro check 0 błędów, build ukończony). Uruchomione ponownie podczas przeglądu.
- **pgTAP**: `npm run db:reset && npm run db:test` → odpowiednik przez lokalny Supabase CLI 2.122.0 w WSL (`supabase db reset --yes && supabase test db`; CLI na Windows nie widzi Dockera z WSL) → PASS, 8 plików / 88 testów.
- **Typy DB**: `npm run db:types` (z tymczasowym shimem `docker.cmd` → WSL Docker) → PASS, `src/lib/database.types.ts` bez zmian (`git status` pusty).
- **Walidacja env**: `node scripts/http-integration.mjs` bez wymaganych zmiennych → PASS (exit 1, `Missing required environment variable(s): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY`, bez sekretów).
- **HTTP integration**: `npm run test:http` + `SMOKE_WRITE_STEPS=1 npm run smoke` na lokalnym Supabase i zbudowanym `preview` → PASS (wszystkie kroki HTTP i smoke, exit 0), ponownie uruchomione podczas przeglądu.
- **Dokumentacja**: brak „TBD — see §3 Phase 1” w §6.2/§6.4/§6.5; wiersz Phase 1 ma Status `complete`; `AGENTS.md` zawiera wpis `npm run test:http`.
- **Kryteria ręczne**: w `## Progress` wszystkie 5 pozycji Manual (1.4, 1.5, 3.5, 4.4, 5.5) są `[x]` i mają obserwowalne dowody (mechaniczne sprawdzenie 503 przez zatrzymanie PostgREST, diff CI, skan wyjścia `test:http` bez klucza/cookies, potwierdzenia użytkownika); brak oczekujących pozycji.

## Findings

### F1 — Failure diagnostics echo synthetic fixture fragments

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/http-integration.mjs:139-149, 332-345
- **Detail**: `assertResponse` serializuje oczekiwane fragmenty przez `JSON.stringify(text)`, a `bodyExcludes` zawiera tokeny syntetycznych danych B (`bLeakTokens`: e-mail/nazwa/telefon/tablica/opis). To wyłącznie fixture `example.com`, nie prawdziwe PII, ale przy nieudanym biegu diagnostyka wypisuje te wartości — co przy ścisłej lekturze „brak PII w wyniku" może budzić wątpliwość; skrypt nie wypisuje klucza service-role ani cookies.
- **Fix**: Opisz oczekiwane fragmenty etykietą kroku/pola albo redaguj wartości fixture w diagnostyce błędów, zachowując pełny status/lokalizację.
- **Decision**: FIXED — `assertResponse` raportuje numer i długość oczekiwanego fragmentu zamiast literału (scripts/http-integration.mjs:139-153); diagnostyka nie wypisuje tokenów fixture.

### F2 — No fetch timeout in the HTTP integration harness

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/http-integration.mjs:243-252, 266-272
- **Detail**: Oba miejsca `fetch` (żądania sesji i odczyt service-role REST) nie mają limitu czasu (`AbortSignal`). Zawieszony `preview` lub PostgREST może blokować krok CI `smoke` do limitu joba; skrypt wykonuje ponad 100 sekwencyjnych żądań. Wzorzec jest identyczny z `scripts/smoke.mjs` (stan istniejący, nie regresja).
- **Fix**: Dodaj `signal: AbortSignal.timeout(10000)` (lub 15000 ms) do obu wywołań `fetch` i/lub `timeout-minutes` na jobie `smoke`.
- **Decision**: FIXED — dodano `AbortSignal.timeout(10000)` do wywołań fetch sesji i odczytu service-role (scripts/http-integration.mjs:242-253, 267-275) oraz globalne `URL`/`AbortSignal` w `scriptsConfig` (`eslint.config.js:81`).

### F3 — No local-target guard in the destructive HTTP integration

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/http-integration.mjs:4-15, 265-281
- **Detail**: Skrypt zapisuje fixture (2 konta, klienci/auta/usługi, usunięcia) do celu wskazanego przez `BASE_URL`/`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`, bez strażnika, że cel jest lokalny. Zapytania używają stałych/własnych identyfikatorów, wszystkie zapisy idą przez HTTP, a skrypt jest udokumentowany jako lokalny i nie jest podpięty do deployu; błędna konfiguracja env zanieczyściłaby jednak zdalną bazę.
- **Fix**: Zatrzymaj skrypt przed żądaniami, gdy `BASE_URL`/`SUPABASE_URL` nie wskazują loopbacku lub hosta lokalnego, chyba że ustawiono jawne `ALLOW_REMOTE_HTTP_IT=1`.
- **Decision**: FIXED — dodano guard `isLocalHost` dla `BASE_URL`/`SUPABASE_URL` przed żądaniami z jawnym `ALLOW_REMOTE_HTTP_IT=1` (scripts/http-integration.mjs:17-55) oraz globalne `URL` w `scriptsConfig` (`eslint.config.js:81`).

### F4 — services/new owner lookup failure silently dropped

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/services/new.astro:70-94
- **Detail**: Kontrakt 503 obejmuje odczyt auta, ale pomocniczy odczyt właściciela (`ownerResult.ok === false`, linia 89) wciąż jest po cichu pomijany: `ownerName` staje się `null`, strona zwraca 200 bez alertu. Sąsiednia `vehicles/[id]` włącza `ownerFailed` do ścieżki 503/alertu. Zachowanie istniało przed tą zmianą i zostało świadomie wyłączone z zakresu („What We're NOT Doing”); jest tylko niespójnością wzorca po ujednoliceniu 503.
- **Fix**: W przyszłej zmianie dodaj flagę `ownerFailed` i uwzględnij ją w `resolvePageReadStatus`/alercie albo udokumentuj nazwę właściciela jako best-effort nieblokujące.
- **Decision**: FIXED — dodano flagę `ownerFailed` w `src/pages/services/new.astro` (status 503 oraz polski alert `role="alert"` „Nie udało się pobrać danych właściciela.”).
