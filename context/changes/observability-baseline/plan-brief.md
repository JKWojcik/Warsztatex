# Minimalna instrumentacja błędów i czasu (F-02) — plan brief

> Full plan: `context/changes/observability-baseline/plan.md`

## What & Why

F-02 z roadmapy ma dać aplikacji minimalną obserwowalność na darmowych planach: ustrukturyzowane logi błędów i czasów, mierzalny czas operacji oraz widoczne dla użytkownika porażki. PRD traktuje brak cichych błędów jako warunek ochronny i wymaga odpowiedzi AI w ≤ 10 s, więc fundament pomiaru musi istnieć przed gwiazdą przewodnią S-04 — ale bez implementowania samego AI.

## Starting Point

Aplikacja ma działający Supabase Auth i chroniony `/dashboard`, ale nie loguje niczego w kodzie. `wrangler.jsonc` ma już włączone Workers Logs, więc dane nie trafiają donikąd tylko dlatego, że nie ma `console.*`. Brakuje request ID, pomiaru czasu, strony 500 i testów JS; `signout.ts` po cichu ignoruje błąd, a komunikaty auth są po angielsku do czasu S-01.

## Desired End State

Każde żądanie SSR ma `requestId`, czas wykonania i jednolinijkowy log JSON w Workers Logs, a odpowiedź zawiera `X-Request-Id` i `Server-Timing`. Operacje auth są mierzone przez `withOperation`, a błąd wylogowania jest widoczny. Nieoczekiwany błąd renderuje polską stronę 500 z identyfikatorem i bez szczegółów technicznych. `npm test` i smoke w CI pilnują kontraktu, więc S-04 może podłączyć AI do tego samego mechanizmu z budżetem 10 s.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Zakres F-02 | Fundament + kontrakt operacji; AI zostaje w S-04 | Domyka F-02 bez zgadywania kształtu przyszłego wyszukiwania. |
| Widoczność błędów | Polska strona 500 z requestId + istniejące `?error=` w auth | Użytkownik wie o porażce, a komunikaty auth pozostają w zakresie S-01. |
| Logi | Jednolinijkowy JSON przez `console.*` do Workers Logs | Korzysta z już włączonego, darmowego mechanizmu i indeksuje pola. |
| Pomiar czasu | `durationMs` w logach + `Server-Timing: app;dur` | NFR ≤ 10 s można sprawdzić curl-em lub w przeglądarce. |
| Identyfikator | Własny UUID + `cf-ray`, gdy dostępny | Działa lokalnie i w Workers, łączy log z komunikatem na stronie 500. |
| Dane w logach | Tylko method, path bez query, status, czas, requestId, userId, błąd | Wystarcza do debugowania bez danych osobowych i sekretów. |
| Testy | Vitest + `npm test` w CI | Ustala ścieżkę testów JS i weryfikuje logger, redakcję oraz trasy auth. |
| Pokrycie | Middleware + trzy trasy auth | Kontrakt operacji jest sprawdzony na realnym kodzie i naprawia cichy signout. |

## Scope

**In scope:** `src/lib/observability.ts`, middleware z requestId/czasem/nagłówkami/logami, typy `App.Locals`, Vitest, polska strona 500, prop `lang` w Layout, `withOperation` w signin/signup/signout, testy modułu i tras auth, asercje nagłówków w smoke, `npm test` w CI, README i AGENTS.md.

**Out of scope:** AI/STT, zewnętrzne logowanie/Logpush/Tail Workers, trwały magazyn błędów i panel diagnostyczny, pełne tłumaczenie UI (S-01), strona 404, zmiany cookies Supabase, migracje/RLS, nowe sekrety i bindingi, zmiana `observability` i joba `deploy`, klientowy tracking błędów.

## Architecture / Approach

Cała logika żyje w czystym module `src/lib/observability.ts` bez importów Astro: logger JSON, redakcja, serializacja błędów, timer `withOperation` i `finalizeResponse`. Middleware jest cienki — tworzy kontekst żądania, mierzy czas, przechwytuje wyjątki, dodaje nagłówki i loguje wynik. Strona 500 czyta `Astro.locals` i ustawia nagłówki w `Astro.response`. Trasy auth używają `withOperation`, dzięki czemu S-04 dziedziczy sprawdzony wzorzec.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Fundament observability i logowanie żądań | Moduł, Vitest, typy Locals, middleware z nagłówkami i logiem żądania | Podwójne uruchomienie middleware przy 500 może zgubić requestId, jeśli nie użyć `??=`. |
| 2. Widoczne błędy i operacje auth | Strona 500, `lang`, `withOperation` w auth, jawny błąd signout | Zmiany w auth mogą naruszyć przekierowania lub cookies sesji. |
| 3. Weryfikacja, CI i dokumentacja | Smoke nagłówków, `npm test` w CI, README i AGENTS.md | Nowe testy lub nagłówki mogą ujawnić różnice między dev a buildem Workera. |

**Prerequisites:** Node 26 i npm; brak nowych sekretów; Workers Logs już włączone. Uruchomienie bazy i Supabase nie jest wymagane do testów jednostkowych.
**Estimated effort:** około 2–3 sesji roboczych na trzy fazy; jedna nowa devDependency (Vitest).

## Open Risks & Assumptions

- Workers Logs na Free ma 0,5 GB/dzień i 7 dni retencji; po przekroczeniu limitu logi przestają być przyjmowane do końca dnia UTC.
- Middleware Astro uruchamia się ponownie przy renderowaniu 500; plan zachowuje `requestId` i czas startu, ale mogą powstać dwa wpisy logu dla jednego żądania.
- `@supabase/ssr` przekazuje nagłówki cache do `setAll`, a obecny klient ich nie stosuje; brak `context.response` w Astro 7 sprawia, że poprawka jest poza zakresem F-02.
- Vitest musi być kompatybilny z Vite używanym przez Astro 7; wersja zostanie rozwiązana i sprawdzona w fazie 1.
- Logowanie każdego żądania jest bezpieczne przy ruchu MVP, ale boty na chronionych trasach zwiększają liczbę wpisów; nie dodajemy próbkowania, bo mogłoby ukryć błędy.
- Strona 500 jest weryfikowana ręcznie przez tymczasowy wyjątek, bo nie dodajemy trwałej trasy diagnostycznej.

## Success Criteria (Summary)

- Każde żądanie ma requestId, czas, status i log JSON; odpowiedź zawiera `X-Request-Id` i `Server-Timing`.
- Błąd serwera pokazuje polską stronę 500 z identyfikatorem, a błąd signout jest widoczny na stronie logowania.
- `npm test` i CI pokrywają logger, redakcję, timer i trasy auth; smoke weryfikuje nagłówki, a dokumentacja opisuje kontrakt bez nieaktualnych twierdzeń.
