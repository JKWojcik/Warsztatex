# Konto właściciela i ekran startowy aplikacji (S-01) — plan brief

> Full plan: `context/changes/owner-account-access/plan.md`

## What & Why

S-01 z roadmapy domyka pierwszą widoczną pętlę produktu: właściciel warsztatu trafia na polski ekran startowy aplikacji, zakłada konto lub loguje się, a zalogowany od razu trafia do panelu. Ekran startowy jest funkcjonalnym wejściem, nie landingiem marketingowym, a cały interfejs i komunikaty muszą być po polsku zgodnie z NFR PRD.

## Starting Point

Supabase Auth już działa: middleware rozwiązuje użytkownika na każdym żądaniu i chroni `/dashboard`, a trasy `/api/auth/*` obsługują rejestrację, logowanie i wylogowanie. Reszta to starter: `lang="en"`, angielskie hero z kartami funkcji, angielskie formularze, panel i komunikaty Supabase. Zalogowany może otworzyć ekrany auth, a logowanie kończy się na `/`, nie w panelu. `/auth/confirm-email` jest martwy, bo potwierdzanie e-maila jest wyłączone w konfiguracji i README.

## Desired End State

Anonimowy widzi polski, minimalny ekran „Warsztatex” z akcjami „Zaloguj się” i „Załóż konto”. Zalogowany widzi ten sam ekran z „Przejdź do panelu” i „Wyloguj się”, a wejście na `/auth/signin` lub `/auth/signup` przekierowuje go do `/dashboard`. Rejestracja i logowanie kończą się w panelu, wylogowanie wraca na start, `/auth/confirm-email` nie istnieje, błędy auth są po polsku z technicznym szczegółem wyłącznie w logach, a nieistniejąca trasa pokazuje polską stronę 404.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Zalogowany na `/` | Ekran startowy z „Przejdź do panelu” i „Wyloguj się”, bez akcji auth | Zachowuje stabilny dom aplikacji, a PRD zakazuje pokazywania akcji auth zalogowanym |
| Treść ekranu startowego | Minimalne wejście: nazwa, jedno zdanie, dwie akcje | PRD wymaga funkcjonalnego wejścia, nie marketingu |
| Styl wizualny | Zachowany kosmiczny motyw startera | Spójność z auth, panelem i stroną 500, najmniejszy zakres |
| Ekrany auth | Wszystkie `/auth/*` przekierowują zalogowanych do panelu | Spójna reguła w middleware i brak mylących ekranów |
| `/auth/confirm-email` | Usunięty; rejestracja bez sesji → logowanie z komunikatem o potwierdzeniu e-maila | Potwierdzanie e-maila jest wyłączone i nieobsługiwane przez produkt |
| Błędy Supabase | Mapa kodów na polskie komunikaty + ogólny polski fallback | Konkretna przyczyna błędu bez łamania NFR o polskim interfejsie |
| Strona 404 | Polska strona 404 w Phase 3 | Domyślna 404 Astro jest po angielsku, a NFR obejmuje cały interfejs |
| Panel | Minimalny placeholder: „Panel”, e-mail, wylogowanie | Dane klientów i aut przychodzą w S-02 |
| Cel po auth | Logowanie i rejestracja z sesją → `/dashboard`; wylogowanie → `/` | Realizuje roadmapowe „zalogowany trafia od razu do panelu” |
| Błąd wylogowania | Zalogowany → `/dashboard?error=...`; anonimowy → `/auth/signin?error=...` | Nowa reguła auth odbiłaby błąd z logowania do panelu i ukryła komunikat |
| Adresy URL | Bez zmian (`/dashboard`, `/auth/signin`, `/auth/signup`) | Tłumaczymy interfejs, nie routing |

## Scope

**In scope:** Layout (`lang="pl"`, tytuł), ekran startowy z dwoma stanami, usunięcie Topbara, tłumaczenie stron auth, formularzy, walidacji i panelu, reguła auth w middleware, redirecty po auth, usunięcie confirm-email z fallbackiem `?info=`, moduł `auth-errors` i polskie komunikaty, polska strona 404, testy jednostkowe, smoke, README i AGENTS.md.

**Out of scope:** Baza danych, migracje, RLS, nowe zależności, reset hasła, potwierdzanie e-maila, OAuth, role, landing marketingowy, jasny motyw, zmiany `wrangler.jsonc`, observability i joba `deploy`.

## Architecture / Approach

Ekran startowy pozostaje komponentem serwerowym czytającym `Astro.locals.user` — bez nowej wyspy React. Middleware dostaje prefiksową regułę `/auth/`, która po rozwiązaniu użytkownika przekierowuje zalogowanych do `/dashboard` przez `completeRequest`, zachowując nagłówki i logi. Trasy API kierują do panelu, a rejestracja bez sesji do logowania z `?info=confirm-email`. Błędy auth przechodzą przez czysty moduł `src/lib/auth-errors.ts`, który tłumaczy tylko komunikat dla użytkownika; logi zachowują oryginalny błąd Supabase.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Polski interfejs i ekran startowy | Polski layout, minimalny start z dwoma stanami, usunięty Topbar, przetłumaczone auth i panel | Pominięcie któregoś angielskiego tekstu lub stanu zalogowanego na starcie |
| 2. Pętla logowania i przekierowania | Reguła auth w middleware, redirecty do panelu, usunięty confirm-email i fallback `?info=` | Kolizja z błędem wylogowania i pętla `/auth/*` ↔ `/dashboard` |
| 3. Polskie komunikaty błędów | Mapa kodów Supabase, polskie komunikaty tras, alert błędu na panelu i polska strona 404 | Nieznane kody lub wersje Supabase wymagają fallbacku; 404 musi zachować status i nagłówki |
| 4. Smoke, dokumentacja i weryfikacja | Nowy smoke, README i AGENTS.md, pełny przebieg kontroli | Smoke wymaga lokalnego Supabase, a dokumentacja musi nadążać za usuniętą trasą |

**Prerequisites:** Działający Supabase Auth (lokalny lub chmurowy) do smoke i weryfikacji manualnej; Node 26; brak nowych sekretów i zależności.
**Estimated effort:** około 2 sesji roboczych na cztery fazy; unit testy nie wymagają Dockera, smoke wymaga lokalnego Supabase (WSL Docker w razie potrzeby).

## Open Risks & Assumptions

- Zakładamy wyłączone potwierdzanie e-maila (`supabase/config.toml:209`; README instruuje to samo dla chmury). Po włączeniu rejestracja bez sesji pokaże komunikat na logowaniu, ale produkt nie obsłuży kliknięcia linku potwierdzającego.
- Kody błędów Supabase mogą różnić się między wersjami; mapowanie po `code`, potem po komunikacie i ogólny fallback ograniczają ryzyko nieprzetłumaczonego tekstu.
- Smoke sprawdza `Location` po prefiksie, więc zmiana celu redirectu wymaga jawnej aktualizacji oczekiwań; nie zmieniamy mechanizmu skryptu.
- Usunięcie `Topbar.astro` i `confirm-email.astro` może ujawnić nieaktualne odwołania w dokumentacji; faza 4 ma mechaniczny test `git grep`.
- Nowe redirecty auth muszą zachować `X-Request-Id` i `Server-Timing`; w przeciwnym razie naruszą kontrakt observability z F-02.

## Success Criteria (Summary)

- Anonimowy i zalogowany właściciel widzą właściwy, polski ekran startowy, a zalogowany nie widzi akcji logowania ani rejestracji.
- Pełna pętla rejestracja → panel → wylogowanie → logowanie → panel działa bez `/auth/confirm-email`, a ekrany auth przekierowują zalogowanych do panelu.
- Wszystkie błędy auth są po polsku, techniczny szczegół zostaje w logach, a lint, testy, typecheck, build i smoke przechodzą.
- Nieistniejąca trasa zwraca 404 z polską stroną i tytułem.
