# Warsztatex

Aplikacja webowa dla właściciela warsztatu samochodowego. Zapisuje historię usług wykonanych w pojazdach — klientów, auta i usługi z datą — i pozwala odnaleźć ją pytaniem w języku polskim, wpisanym tekstem lub wypowiedzianym głosem, z odpowiedzią opartą wyłącznie na danych z bazy.

## Status projektu

### Zaimplementowane

- Astro 7 w trybie SSR (`output: "server"`) z React 19 i TypeScript.
- Supabase Auth: rejestracja, logowanie, wylogowanie oraz ochrona `/dashboard` przez middleware. Logowanie i rejestracja kończą się na stronie głównej `/`, a zalogowany użytkownik jest przekierowywany z `/auth/*` do `/`.
- Polski interfejs i strona główna zależna od sesji: gość widzi ekran startowy „Warsztatex” z „Zaloguj się” i „Załóż konto”, a zalogowany kompaktowe hero (`Warsztatex` z tagline) i dominujący panel pytania o historię („Zapytaj o historię”) oraz pusty stan z linkami szybkiego startu („Dodaj klienta”, „Dodaj auto”, „Przejdź do pulpitu”), gdy konto nie ma jeszcze klientów, aut ani usług. Formularze auth, komunikaty błędów i strona 404 są po polsku.
- Uwierzytelnianie bez potwierdzania e-maila: rejestracja od razu tworzy sesję i prowadzi na stronę główną `/`, a aplikacja nie obsługuje ekranu potwierdzenia e-maila.
- Fundament warstwy danych: migracja bazowa ze schematem `private`, kanoniczny szablon tabeli właścicielskiej w `supabase/migrations/README.md` i typowany klient Supabase (`src/lib/database.types.ts` generowany przez `npm run db:types`).
- Izolacja danych per konto: RLS z czterema politykami na tabelę oraz testy pgTAP (`supabase/tests/database/`) uruchamiane przez `npm run db:test`.
- Klienci i auta: dodawanie klienta i przypisanego do niego auta, listy `/clients` i `/vehicles`, strona klienta z jego autami oraz izolacja RLS na obu tabelach. Numer rejestracyjny jest unikalny w obrębie konta niezależnie od wielkości liter, spacji i łączników.
- Usługi: zapis wykonanej usługi z datą i opisem dla wybranego auta, strona auta `/vehicles/[id]` z historią usług i filtrem tekstowo-datowym (fraza w opisie i zakres dat działają łącznie, zakres jest inkluzywny) oraz izolacja RLS na `public.services`.
- Poprawianie zapisanych danych: edycja klienta, auta (w tym przepisanie auta wraz z historią usług do innego klienta, z wyszukiwaniem klienta na żywo) i usługi przez strony `/clients/[id]/edit`, `/vehicles/[id]/edit` i `/services/[id]/edit`, z zachowaniem wpisanych wartości i polskim komunikatem przy błędzie oraz przekierowaniem `303` po zapisie.
- Usuwanie zapisanych danych: strony potwierdzenia `/clients/[id]/delete`, `/vehicles/[id]/delete` i `/services/[id]/delete` z ogólnym ostrzeżeniem o kaskadzie i nieodwracalności operacji; `POST` usuwa rekord i przekierowuje `303` z polskim komunikatem (`?info=client-deleted`, `?info=vehicle-deleted`, `?info=service-deleted`), a kaskady realizują FK `on delete cascade` (klient → auta → usługi, auto → usługi).
- Wyszukiwanie AI historii usług (S-04): strona główna `/` z panelem pytania tekstem lub głosem o klientów, auta i usługi, odpowiedź ugruntowana w danych konta ze źródłami linkującymi do właściwych rekordów, integracja z Google Gemini (wymuszony JSON) i Groq Whisper (polskie speech-to-text), limit < 30 s, jawny błąd z ponowieniem i brak zapisu pytań ani nagrań.
- Adapter Cloudflare Workers (`@astrojs/cloudflare`) i konfiguracja Wrangler.
- Fundament observability: logi JSON z `requestId` (`src/lib/observability.ts`), nagłówki `X-Request-Id` i `Server-Timing` ustawiane w middleware, dedykowana strona błędu serwera (`src/pages/500.astro`) oraz włączone Workers Logs w `wrangler.jsonc`.
- Testy jednostkowe Vitest (`src/**/*.test.ts`, `npm test`) pokrywające observability, trasy API uwierzytelniania, walidację i trasy klientów, aut i usług oraz AI/STT z zamockowanymi dostawcami i brakiem PII w logach.
- ESLint, Prettier oraz konfiguracja `lint-staged` w `.husky/pre-commit` (hook nie jest instalowany automatycznie — brak skryptu `prepare` i `core.hooksPath`, więc wymaga lokalnej aktywacji).
- Smoke test przepływu uwierzytelniania, zapisu, edycji i usuwania klienta, auta i usługi, filtra usług, ochrony i walidacji tras AI oraz nagłówków observability (`scripts/smoke.mjs`).

## Zakres MVP

- Konto właściciela warsztatu: rejestracja i logowanie e-mailem i hasłem. Jedno konto odpowiada jednemu warsztatowi i widzi wyłącznie własne dane.
- Klienci: dodawanie klientów oraz przeglądanie listy klientów i strony klienta z przypisanymi autami.
- Auta: dodawanie aut przypisanych do klienta oraz przeglądanie listy aut wraz z właścicielami.
- Usługi: zapis wykonanej usługi wraz z datą dla wybranego auta.
- Edycja i usuwanie klientów, aut oraz usług.
- Pytania do AI w języku naturalnym o historię usług; odpowiedź wskazuje właściwe zapisane wpisy i nie zmyśla usług, których nie ma w bazie.
- Speech-to-text po polsku przy zadawaniu pytań; wpisanie pytania tekstem pozostaje fallbackiem.

Wymagania niefunkcjonalne: odpowiedź na pytanie w < 30 s, historia usług dostępna bezterminowo, dopóki konto istnieje, rozpoznanie typowego polskiego zdania w ≥ 9/10 prób.

### Non-goals

- Własny model AI.
- Współdzielenie danych między użytkownikami i kontami.
- Aplikacja mobilna — MVP jest wyłącznie webowe.
- Rekomendacje i prognozy AI.
- Integracje z katalogami części i płatnościami, import z zeszytu lub faktur oraz eksport raportów.

## Stos technologiczny

Wersje są deklarowane w `package.json` (zakresy semver).

| Warstwa          | Technologia                              | Wersja                |
| ---------------- | ---------------------------------------- | --------------------- |
| Framework        | Astro                                    | `^7.4.4`              |
| UI               | React, react-dom                         | `^19.3.1`             |
| Język            | TypeScript                               | `^6.0.3`              |
| Stylowanie       | Tailwind CSS, `@tailwindcss/vite`        | `^4.3.3`              |
| Uwierzytelnianie | `@supabase/ssr`, `@supabase/supabase-js` | `^0.12.7`, `^2.118.0` |
| Deployment       | `@astrojs/cloudflare`, Wrangler          | `^14.4.3`, `^4.156.0` |
| Jakość kodu      | ESLint, Prettier                         | `^10.13.0`, `^3.9.10` |
| Lokalny Supabase | Supabase CLI                             | `^2.122.0`            |
| Runtime          | Node.js (`.nvmrc`)                       | `26.13.0`             |

Komponenty UI korzystają z `@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge` i `lucide-react`. Integracje AI (Google Gemini) i speech-to-text (Groq Whisper) używają wyłącznie wbudowanych `fetch`, `FormData` i `AbortController` — bez dodatkowych SDK ani zależności.

## Wymagania wstępne

- Node.js w wersji z `.nvmrc` (`26.13.0`) oraz npm.
- Docker — wymagany do lokalnego Supabase oraz `npm run db:reset`, `npm run db:test` i `npm run db:types`; opcjonalny tylko przy pracy z chmurowym Supabase.
- Konto Supabase — dla wariantu chmurowego.
- Klucz API Google Gemini (`GEMINI_API_KEY`) — wymagany do builda, dev, testów ręcznych i deployu.
- Klucz API Groq (`GROQ_API_KEY`) — wymagany do builda, dev, testów ręcznych i deployu.
- Konto Cloudflare — do wdrożenia.

## Szybki start

1. Sklonuj repozytorium i zainstaluj zależności:

```bash
git clone git@github.com:JKWojcik/Warsztatex.git
cd Warsztatex
npm install
```

2. Utwórz pliki `.env` i `.dev.vars` z tymi samymi wartościami:

```
SUPABASE_URL=...
SUPABASE_KEY=...
GEMINI_API_KEY=...
GROQ_API_KEY=...
# opcjonalnie:
# GEMINI_MODEL=gemini-3.5-flash-lite
# GROQ_STT_MODEL=whisper-large-v3-turbo
```

`.env.example` zawiera wszystkie klucze. Pliki `.env` i `.dev.vars` są ignorowane przez Git. Zgodnie z `astro.config.mjs` wszystkie zmienne są sekretami serwerowymi (`astro:env/server`), więc nie trafiają do klienta. `GEMINI_API_KEY` i `GROQ_API_KEY` są wymagane (`validateSecrets: true`): brak lub pusta wartość zatrzymuje `astro build` i `astro dev` błędem `EnvInvalidVariables`, a wartości zastępcze (np. `ci-placeholder`) wystarczają do builda, bo build nie wywołuje dostawców. Opcjonalne `GEMINI_MODEL` i `GROQ_STT_MODEL` nadpisują domyślne modele — odpowiednio `gemini-3.5-flash-lite` (`DEFAULT_GEMINI_MODEL` w `src/lib/ai/config.ts`) i `whisper-large-v3-turbo` (`DEFAULT_GROQ_STT_MODEL`). `gemini-2.5-flash` zwraca 404 dla nowych kont, dlatego domyślny model to `gemini-3.5-flash-lite`.

3. Skonfiguruj Supabase — wybierz wariant lokalny albo chmurowy.

### Wariant lokalny (Docker)

Konfiguracja lokalna jest już w repozytorium (`supabase/config.toml`), więc nie uruchamiaj `supabase init`.

```bash
npx supabase start
npx supabase status
npm run db:reset
```

`npm run db:reset` odtwarza bazę z migracji i `supabase/seed.sql`. Testy pgTAP i regenerację typów opisuje sekcja [Testy i weryfikacja](#testy-i-weryfikacja).

Pierwsze uruchomienie pobiera obrazy Docker. `supabase status` wypisuje adres API i klucz anon; użyj ich w `.env` i `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key z npx supabase status>
```

- Studio: `http://localhost:54323`
- Podgląd maili: `http://localhost:54324`
- Zatrzymanie: `npx supabase stop`

W lokalnej konfiguracji potwierdzanie e-maila jest wyłączone (`[auth.email] enable_confirmations = false` w `supabase/config.toml`), więc konto można utworzyć i od razu się zalogować. Aplikacja nie obsługuje potwierdzania e-maila, więc ta opcja musi pozostać wyłączona.

### Wariant chmurowy

W panelu Supabase (Settings → API) skopiuj Project URL i klucz `anon` do `.env` oraz `.dev.vars`:

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

Aby logowanie działało od razu po rejestracji, wyłącz potwierdzanie e-maila w Authentication → Email → Confirm email. Aplikacja nie obsługuje potwierdzania e-maila, więc `enable_confirmations` musi być wyłączone również w chmurze.

4. Uruchom serwer deweloperski:

```bash
npm run dev
```

Aplikacja działa pod `http://localhost:4321`. Jeśli `SUPABASE_URL` lub `SUPABASE_KEY` brakuje, na stronie pojawia się banner „Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.”, a żądania do `/dashboard` przekierowują do logowania.

## Skrypty npm

| Skrypt                 | Opis                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`          | Serwer deweloperski Astro (Cloudflare workerd)                                                                                  |
| `npm run build`        | Build produkcyjny (SSR przez `@astrojs/cloudflare`)                                                                             |
| `npm run check:bundle` | Skan publicznego bundla klienta po buildzie: nazwy sekretów, `ci-placeholder` i markery modułów serwerowych                     |
| `npm run preview`      | Podgląd builda produkcyjnego                                                                                                    |
| `npm run astro`        | CLI Astro                                                                                                                       |
| `npm run lint`         | ESLint z regułami type-checked                                                                                                  |
| `npm run lint:fix`     | ESLint z automatycznym poprawianiem                                                                                             |
| `npm run format`       | Prettier (`prettier-plugin-astro` i `prettier-plugin-tailwindcss`)                                                              |
| `npm test`             | Testy jednostkowe Vitest (`vitest run`, pliki `src/**/*.test.ts`)                                                               |
| `npm run test:e2e`     | Testy E2E Playwright (`tests/e2e/*.spec.ts`): stub AI/STT przez `page.route`, bez live providerów                               |
| `npm run verify`       | Szybki lokalny skrót bramek z `ci`: `astro sync`, `lint`, `test`, `astro check` (bez Dockera i builda)                          |
| `npm run smoke`        | Smoke test HTTP: auth, klientów/aut/usług (zapis, edycja i usuwanie), ochrona i walidacja tras AI oraz nagłówki obserwowalności |
| `npm run test:http`    | Dwukontowy test integracyjny HTTP (`scripts/http-integration.mjs`) na lokalnym Supabase i preview                               |
| `npm run db:reset`     | Reset lokalnej bazy: migracje i `supabase/seed.sql` od zera                                                                     |
| `npm run db:test`      | Testy pgTAP izolacji danych i guardu RLS                                                                                        |
| `npm run db:types`     | Regeneracja `src/lib/database.types.ts` z lokalnego schematu                                                                    |

## Struktura projektu

```md
.
├── .github/workflows/ci.yml # CI: lint, testy JS, astro check, build, pgTAP, smoke, test:http, E2E Playwright
├── .husky/pre-commit # npx lint-staged
├── public/ # favicon, template.png, .assetsignore
├── scripts/smoke.mjs # smoke test auth, klientów/aut/usług (zapis, edycja, usuwanie), ochrony/walidacji tras AI i nagłówków obserwowalności
├── src/
│ ├── components/
│ │ ├── ai/ # AskPanel (React) — pytanie tekstem/głosem, stany, odpowiedź i źródła
│ │ ├── auth/ # formularze logowania i rejestracji (React)
│ │ ├── records/ # nawigacja, wyszukiwanie na żywo, wybór klienta
│ │ └── ui/ # komponenty UI (button, LibBadge)
│ ├── layouts/Layout.astro
│ ├── lib/ # supabase.ts, observability.ts (+ test), auth-errors.ts (+ test), auth-routes.test.ts, records.ts (+ test), record-updates.ts (+ test), record-deletions.ts (+ test), record-edit.test.ts, record-routes.test.ts, service-routes.test.ts, database.types.ts (generowany), config-status.ts, utils.ts, ai-ask-route.test.ts, ai-transcribe-route.test.ts
│ │ └── ai/ # config.ts, types.ts, messages.ts, validation.ts, grounding.ts, client.ts, env.ts, gemini.ts, groq.ts, account-data.ts, search.ts (+ testy)
│ ├── middleware.ts # sesja użytkownika, redirecty auth, ochrona tras i nagłówki odpowiedzi
│ ├── pages/
│ │ ├── api/ai/ # ask.ts (POST JSON pytanie → odpowiedź i źródła), transcribe.ts (POST nagranie → tekst)
│ │ ├── api/auth/ # signin.ts, signup.ts, signout.ts
│ │ ├── api/clients.ts # POST: zapis klienta
│ │ ├── api/vehicles.ts # POST: zapis auta
│ │ ├── api/services.ts # POST: zapis usługi
│ │ ├── auth/ # signin, signup
│ │ ├── clients/ # lista, formularz, strona klienta, edycja i usuwanie
│ │ ├── services/ # formularz, edycja i usuwanie usługi
│ │ ├── vehicles/ # lista, formularz, strona auta z usługami, edycja i usuwanie
│ │ ├── 404.astro # polska strona nie znalezionych tras
│ │ ├── 500.astro # strona błędu serwera z requestId
│ │ ├── dashboard.astro
│ │ └── index.astro # strona główna: landing gościa lub hero + panel pytania po zalogowaniu
│ ├── styles/global.css
│ └── env.d.ts
├── supabase/
│ ├── config.toml # konfiguracja lokalnego Supabase
│ ├── migrations/ # migracje schematu i README ze szablonem tabeli
│ ├── seed.sql # dane startowe resetu (obecnie pusty)
│ └── tests/database/ # testy pgTAP izolacji, klientów/aut (`clients_vehicles_test.sql`), usług (`services_test.sql`), edycji (`record_updates_test.sql`), usuwania (`record_deletions_test.sql`) i guardu RLS
├── astro.config.mjs
├── vitest.config.ts
├── wrangler.jsonc
├── .env.example
├── .nvmrc
└── package.json
```

## Uwierzytelnianie

| Ścieżka             | Metoda | Opis                                                                                                                                                    |
| ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/auth/signin`      | GET    | Formularz logowania                                                                                                                                     |
| `/auth/signup`      | GET    | Formularz rejestracji                                                                                                                                   |
| `/api/auth/signin`  | POST   | Logowanie; sukces przekierowuje do `/`                                                                                                                  |
| `/api/auth/signup`  | POST   | Rejestracja; sukces przekierowuje do `/`, a bez sesji do `/auth/signin?info=confirm-email`                                                              |
| `/api/auth/signout` | POST   | Wylogowanie; przekierowuje do `/`                                                                                                                       |
| `/`                 | GET    | Publiczna strona główna: landing gościa dla anonima; dla zalogowanego hero + panel pytania i pusty stan z linkami szybkiego startu dla konta bez danych |
| `/dashboard`        | GET    | Trasa chroniona                                                                                                                                         |

`src/lib/supabase.ts` tworzy klienta Supabase SSR z sesją opartą na cookies. `src/middleware.ts` działa przy każdym żądaniu: pobiera użytkownika, nadaje `requestId`, tworzy `Logger` i finalizuje odpowiedź nagłówkami `X-Request-Id` oraz `Server-Timing`. Lista chronionych tras to `PROTECTED_ROUTES = ["/dashboard", "/api/clients", "/api/vehicles", "/api/services", "/api/ai", "/clients", "/vehicles", "/services"]`; dopasowanie odbywa się przez `startsWith`, a niezalogowany użytkownik jest przekierowywany do `/auth/signin`. Prefiks `/api/ai` obejmuje oba endpointy AI (`/api/ai/ask`, `/api/ai/transcribe`). Strona główna `/` jest publiczna i renderuje landing gościa albo panel pytania dla zalogowanego; usunięta trasa `/ask` zwraca 404. Zalogowany użytkownik odwiedzający `/auth/*` jest przekierowywany do `/`.

## Klienci i auta

| Ścieżka                 | Metoda   | Opis                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/clients`              | GET      | Lista klientów z liczbą aut; szukanie `q` po nazwie/telefonie, sortowanie po nagłówkach i paginacja `page`; `info=client-deleted` pokazuje komunikat po usunięciu klienta                                                                                                                                                                             |
| `/clients/new`          | GET      | Formularz klienta; `?return=vehicle` wraca po zapisie do formularza auta                                                                                                                                                                                                                                                                              |
| `/clients/[id]`         | GET      | Strona klienta z jego autami; szukanie `q` po marce/modelu/numerze, sortowanie po nagłówkach i paginacja `page`; nieznany lub cudzy identyfikator daje 404                                                                                                                                                                                            |
| `/clients/[id]/edit`    | GET/POST | Formularz edycji klienta; `POST` zapisuje zmiany i przy sukcesie przekierowuje `303` do `/clients/<id>?info=client-updated`, a przy błędzie renderuje formularz z wpisanymi wartościami (`400` dla walidacji, `500` dla błędu zapisu); nieznany lub cudzy identyfikator daje 404                                                                      |
| `/clients/[id]/delete`  | GET/POST | Strona potwierdzenia usunięcia klienta z ogólnym ostrzeżeniem o kaskadzie (klient → auta → usługi); `POST` usuwa i przekierowuje `303` do `/clients?info=client-deleted`, a błąd usunięcia daje `500` z komunikatem; nieznany lub cudzy identyfikator daje 404, a błąd odczytu danych 503                                                             |
| `/vehicles`             | GET      | Lista aut z właścicielami; szukanie `q` po marce/modelu/numerze, sortowanie po nagłówkach i paginacja `page`                                                                                                                                                                                                                                          |
| `/vehicles/new`         | GET      | Formularz auta; `?client=<id>` preselekcjonuje klienta                                                                                                                                                                                                                                                                                                |
| `/vehicles/[id]`        | GET      | Strona auta z historią usług i filtrem `q`, `from`, `to`, sortowaniem po nagłówkach i paginacją `page`; nieznany lub cudzy identyfikator daje 404                                                                                                                                                                                                     |
| `/vehicles/[id]/edit`   | GET/POST | Formularz edycji auta; zmiana klienta przepisuje auto wraz z historią usług; combobox klienta z wyszukiwaniem na żywo (limit 20, domyślnie bieżący właściciel); sukces → `303` do `/vehicles/<id>?info=vehicle-updated`, walidacja lub duplikat numeru → `400` z zachowanymi wartościami, błąd zapisu → `500`; nieznany lub cudzy identyfikator → 404 |
| `/vehicles/[id]/delete` | GET/POST | Strona potwierdzenia usunięcia auta z ogólnym ostrzeżeniem o kaskadzie (auto → usługi); `POST` usuwa i przekierowuje `303` do `/clients/<client_id>?info=vehicle-deleted`, a błąd usunięcia daje `500` z komunikatem; nieznany lub cudzy identyfikator daje 404, a błąd odczytu danych 503                                                            |
| `/api/clients`          | POST     | Zapis klienta → `/clients/<id>?info=created`                                                                                                                                                                                                                                                                                                          |
| `/api/clients/search`   | GET      | Wyszukiwanie klientów dla comboboxa edycji auta (`q`, limit 20, JSON; anonim → 302 do `/auth/signin` przez middleware, 401 w trasie jako fallback, 400 dla nieprawidłowej frazy, 500/503 przy błędzie)                                                                                                                                                |
| `/api/vehicles`         | POST     | Zapis auta → `/vehicles/<id>?info=vehicle-created`; duplikat numeru → `/vehicles/new?error=...`                                                                                                                                                                                                                                                       |

Wszystkie trasy klientów, aut i usług są chronione przez middleware: prefiksy `/clients`, `/vehicles`, `/services`, `/api/clients`, `/api/vehicles` i `/api/services` znajdują się w `PROTECTED_ROUTES`, więc niezalogowany użytkownik trafia na `/auth/signin`. Formularze tworzenia wysyłają `POST` do `/api/*` z `formData()`, a błędy wracają do formularza przez `?error=` z allowlistą komunikatów z `src/lib/records.ts`. Strony edycji obsługują `GET` i `POST` w tym samym pliku: po sukcesie odpowiadają `303` z `?info=*-updated`, a przy błędzie renderują formularz z wpisanymi wartościami (status `400` dla walidacji lub duplikatu, `500` dla błędu zapisu). Edycja auta używa comboboxa z wyszukiwaniem na żywo (`GET /api/clients/search`, limit 20 wyników, bieżący właściciel domyślnie zaznaczony i zawsze dostępny w opcjach), więc wybór pozostaje możliwy także przy dużych kontach. Zmiana właściciela wymaga JavaScriptu — bez JS formularz zapisuje pozostałe pola z bieżącym właścicielem (SSR-owany hidden `client_id`). `user_id` nigdy nie pochodzi z formularza — ustawia je `auth.uid()`. Zmiana klienta w edycji auta przenosi auto wraz z całą historią usług, ponieważ `services` wskazuje auto, a nie klienta. Usuwanie klienta, auta i usługi działa przez strony potwierdzenia `[id]/delete`: `GET` pokazuje rekord i ogólne ostrzeżenie o kaskadzie (usunięcie klienta usuwa jego auta i historię usług, usunięcie auta usuwa historię usług), a `POST` usuwa rekord i odpowiada `303` z `?info=*-deleted`; linki „Usuń” znajdują się obok „Edytuj” na stronach rekordów i listach.

Listy `/clients` i `/vehicles` mają filtr `q` (odpowiednio nazwa/telefon oraz marka/model/numer rejestracyjny), sortowanie przez kliknięcie nagłówka kolumny (A–Z/Z–A, liczba aut, najnowsze/najstarsze; kody `name`/`name-desc`/`cars`/`cars-desc`/`newest`/`oldest` dla klientów i `make`/`make-desc`/`plate`/`plate-desc`/`owner`/`owner-desc`/`newest`/`oldest` dla aut; domyślnie auta sortują się po numerze rejestracyjnym A–Z, a lista aut klienta obsługuje `make`/`make-desc`/`plate`/`plate-desc`/`newest`/`oldest`; numer rejestracyjny jest pierwszą kolumną) i paginację po 25 wpisów (`?page=N`). Fraza jest dopasowywana bez rozróżniania wielkości liter; `%` i `_` są escapowane, a `*`, przecinki, cudzysłowy i nawiasy są odrzucane jako nieprawidłowy filtr — wtedy strona pokazuje komunikat i nie renderuje listy. Sortowania alfabetyczne używają znormalizowanych kolumn `*_sort` (`lower` + `unaccent`), więc polskie znaki sortują się zgodnie z alfabetem. Strona spoza zakresu pokazuje komunikat i link do ostatniej strony, a filtr i sortowanie są zachowane w linkach paginacji. Cały wiersz tabeli przenosi do rekordu (linki wewnątrz działają osobno), a przyciski „Szukaj/Filtruj” są ukryte, gdy live search jest aktywny — w HTML pozostają jako fallback dla `noscript`. Wyszukiwanie działa też w locie: po 300 ms bezruchu tabela jest podmieniana bez przeładowania strony (progresywne ulepszenie; bez JavaScriptu działa zwykły GET), a liczba wyników jest ogłaszana przez `aria-live`. Ikona `x` pojawia się w polu tylko po wpisaniu frazy i czyści wyszukiwanie bez przeładowania, zachowując sortowanie (a w historii usług także daty); bez JavaScriptu prowadzi do adresu bez `q`.

## Usługi

| Ścieżka                 | Metoda   | Opis                                                                                                                                                                                                                                                                                  |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/services/new`         | GET      | Formularz usługi dla wybranego auta; wymaga `?vehicle=<id>` (wejście z profilu auta), brak parametru → `/vehicles`, nieznane auto → 404                                                                                                                                               |
| `/services/[id]/edit`   | GET/POST | Formularz edycji usługi (data i opis); sukces → `303` do `/vehicles/<auto>?info=service-updated`, błąd walidacji (np. przyszła data) → `400` z wpisanymi wartościami, błąd zapisu → `500`; nieznany lub cudzy identyfikator → 404                                                     |
| `/services/[id]/delete` | GET/POST | Strona potwierdzenia usunięcia usługi z ogólnym ostrzeżeniem o nieodwracalności; `POST` usuwa i przekierowuje `303` do `/vehicles/<vehicle_id>?info=service-deleted`, a błąd usunięcia daje `500` z komunikatem; nieznany lub cudzy identyfikator daje 404, a błąd odczytu danych 503 |
| `/api/services`         | POST     | Zapis usługi → `/vehicles/<id>?info=service-created`; błędy → `/services/new?error=...`                                                                                                                                                                                               |

Zapis wymaga wybranego auta, daty nie późniejszej niż dziś oraz opisu o długości 1–2000 znaków po przycięciu spacji. Filtr tekstowy i zakres dat można łączyć; fraza jest dopasowywana bez rozróżniania wielkości liter i traktowana dosłownie (wildcardy `%` i `_` są escapowane, a `*` jest odrzucany jako nieprawidłowy filtr — wtedy strona pokazuje komunikat i nie renderuje historii). Historia ma sortowanie przez kliknięcie nagłówka kolumny: `sort` = `date-desc` (domyślnie)/`date-asc`/`created-desc`/`created-asc`/`description`/`description-desc` i paginację po 25 wpisów (`?page=N`, domyślnie 1); strony spoza zakresu pokazują komunikat i link do ostatniej strony, a filtr i sortowanie są zachowane w linkach paginacji. Filtr historii działa też w locie (debounce 300 ms, podmiana tabeli bez przeładowania; bez JS zwykły GET).

### Baza danych

Tabele produktowe `public.clients` (imię i nazwisko, telefon), `public.vehicles` (marka, model, numer rejestracyjny) i `public.services` (data wykonania, opis) mają `user_id` z `default auth.uid()` i FK do `auth.users` z kaskadą, indeks na `user_id`, włączony RLS i cztery polityki per konto. `vehicles` wskazuje klienta composite FK `(client_id, user_id) → clients(id, user_id)` z kaskadą, a unikalny indeks na `user_id` i znormalizowanym numerze (`upper(regexp_replace(registration_number, '[[:space:]-]', '', 'g'))`) pilnuje unikalności numeru w obrębie konta niezależnie od wielkości liter, spacji i łączników. `services` wskazuje auto composite FK `(vehicle_id, user_id) → vehicles(id, user_id)` z kaskadą, więc usługa nie może trafić do cudzego auta, a ograniczenie `check (char_length(btrim(description)) between 1 and 2000)` odrzuca opis pusty po przycięciu spacji i tekst dłuższy niż 2000 znaków. Listy korzystają z widoków `public.clients_with_counts` i `public.vehicles_with_owners` (`security_invoker`, więc RLS działa na tabelach źródłowych), a sortowanie alfabetyczne z kolumn `full_name_sort`, `make_sort`, `model_sort`, `registration_number_sort` i `description_sort` (`lower` + `unaccent`). Migracje `20261215110307_clients_and_vehicles.sql`, `20261215142106_services_history.sql`, `20261215203000_list_sort_columns.sql` i `20261215213000_list_views_and_description_sort.sql` są addytywne; nowe tabele powstają według szablonu z `supabase/migrations/README.md`, a produkcję aktualizuje się ręcznie (patrz [Migracje produkcyjne](#migracje-produkcyjne)). Wyszukiwanie AI (S-04) nie dodaje migracji, zmian RLS ani `src/lib/database.types.ts`.

## Pytanie o historię (AI i głos)

| Ścieżka              | Metoda | Opis                                                                                                                                                                                                                                                                               |
| -------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/ai/ask`        | POST   | JSON `{ question }` (do 500 znaków) → 200 `{ answer, sources, limited }`; walidacja pytania przed zapytaniami do bazy i dostawcy; błędy 400 (pytanie/żądanie), 401, 429, 500, 502, 503 i 504 z polskim komunikatem; `Cache-Control: no-store`; nagłówki observability z middleware |
| `/api/ai/transcribe` | POST   | `multipart/form-data` z polem `audio` (obsługiwane MIME, maks. 5 MB) → 200 `{ text }` z Groq Whisper (`language: "pl"`); błędy 400 (brak/nieprawidłowe nagranie lub tekst dłuższy niż 500 znaków), 401, 413 (za duże nagranie), 429, 500, 502 i 504; `Cache-Control: no-store`     |

Oba endpointy są chronione przez middleware (prefiks `/api/ai` w `PROTECTED_ROUTES`), a trasa sprawdza sesję jako fallback (`401`). Dedykowana trasa `/ask` została usunięta i zwraca 404, a panel pytania jest częścią strony głównej `/` widocznej dla zalogowanego użytkownika pod kompaktowym hero. Konto bez klientów, aut i usług widzi pod panelem pusty stan z linkami „Dodaj klienta” (`/clients/new`), „Dodaj auto” (`/vehicles/new`) i „Przejdź do pulpitu” (`/dashboard`); strona sprawdza obecność danych zapytaniami po jednym wierszu z tabel `clients`, `vehicles` i `services` przez RLS, a brak klienta Supabase lub błąd zapytania oznacza panel bez CTA. Nawigacja (`RecordsNav`) ma link „Start” (`/`) i nie zawiera linku „Zapytaj”, a kafelek „Zapytaj o historię” na dashboardzie prowadzi do `/`. Panel na `/` pozwala wpisać pytanie albo nagrać mowę (`MediaRecorder`, przycisk „Nagraj głosem” ze stanem „Słucham…”, limit klienta 60 s z automatycznym zatrzymaniem oraz auto-stop po 1,8 s ciszy po wykryciu mowy — VAD przez Web Audio API/`AnalyserNode`; gdy VAD jest niedostępny, działa ręczne zatrzymanie i limit 60 s; serwer waliduje MIME i maks. 5 MB; wybór MIME z listy w `src/lib/ai/config.ts`); rozpoznany tekst trafia do pola pytania i nie jest wysyłany automatycznie. Serwer pobiera dane całego konta przez RLS i buduje kontekst do 60 000 znaków; przy większym koncie zawęża dane prefiltrem SQL i zwraca `limited: true`, co UI pokazuje jako informację o dopasowanym wycinku. Model (domyślnie `gemini-3.5-flash-lite`) odpowiada w wymuszonym JSON `{ answer, citations }`, a serwer waliduje cytowania wobec pobranych rekordów i buduje karty źródeł wyłącznie z bazy — usługa linkuje do `/vehicles/[id]`, auto do `/vehicles/[id]`, a klient do `/clients/[id]`. Brak ważnych źródeł daje komunikat „Nie znalazłem pasujących informacji w zapisanych danych.” z pustymi źródłami. Gdy istnieje co najmniej jedno ważne źródło, narracja modelu wraca bez weryfikacji semantycznej — testy deterministyczne pokrywają granicę źródeł/cytatowań i ścieżki błędów, a jakość narracji pozostaje w ręcznej ocenie (checklista poniżej). Pytania i odpowiedzi nie są zapisywane (brak nowych tabel, migracji i zmian `database.types.ts`/RLS); nagrania i transkrypcje są przetwarzane jednorazowo, a dane potrzebne do odpowiedzi trafiają do Google Gemini i Groq. Limity: pytanie 500 znaków, odpowiedź 4000 znaków, maks. 20 cytowań, nagrywanie: limit klienta 60 s (auto-stop), auto-stop po 1,8 s ciszy po wykryciu mowy (VAD), serwer waliduje MIME i maks. 5 MB, budżet żądania 28 s (`AI_OPERATION_BUDGET_MS = 28_000`, wspólny deadline `AI_REQUEST_DEADLINE_MS = 27_000` obejmuje też zapytania do bazy; Gemini ma timeout min(pozostały czas, 25 s), Groq 25 s), kontekst 60 000 znaków, strony po 500 wierszy, skan do 2000 wierszy, prefiltr 200 wierszy / 50 relacji. Błędy dostawców (429, timeout, 5xx, zła odpowiedź) i błędna konfiguracja dają polski komunikat w `role="alert"`, zachowują pytanie i przycisk „Spróbuj ponownie”. Operacje serwerowe są opakowane w `withOperation` (`ai.search`, `ai.transcribe`, `budgetMs: 28_000`) i logują wyłącznie metadane (`operation`, `provider`, `errorCode`, `durationMs`) — nigdy treści pytań, odpowiedzi, kontekstu, nagrań, transkrypcji, danych klientów ani surowych błędów dostawców. Nagrywanie wspierają przeglądarki z `MediaRecorder`; brak wsparcia pokazuje komunikat „Ta przeglądarka nie obsługuje nagrywania dźwięku.”.

## Testy i weryfikacja

Testy jednostkowe JS/TS uruchamiane są przez `npm test` (Vitest); warstwę danych pokrywają testy pgTAP uruchamiane przez Supabase CLI.

### Testy jednostkowe (Vitest)

`npm test` wykonuje `vitest run` według `vitest.config.ts` (środowisko `node`, alias `@` → `src`, pliki `src/**/*.test.ts`):

```bash
npm test
```

`src/lib/observability.test.ts` pokrywa logger, sanityzację pól wrażliwych, `serializeError`, `finalizeResponse` i `withOperation`; `src/lib/auth-errors.test.ts` sprawdza mapowanie błędów Supabase na polskie komunikaty, fallback po komunikacie i stałą braku konfiguracji; `src/lib/auth-routes.test.ts` sprawdza trasy signin, signup i signout z zamockowanym klientem Supabase, w tym brak danych wrażliwych w logach; `src/lib/records.test.ts` sprawdza parsery formularzy klienta, auta i usługi, filtr usług, limity pól, walidację UUID, mapowanie kodów błędów i allowlisty komunikatów; `src/lib/record-updates.test.ts` pokrywa `update*Record` — wysyłane kolumny, `not_found`, mapowanie duplikatu numeru i błędów zapisu oraz brak kolumn technicznych; `src/lib/record-deletions.test.ts` pokrywa `delete*Record` — usuwanie po identyfikatorze, `not_found` i mapowanie błędów usunięcia; `src/lib/record-edit.test.ts` pokrywa `submit*Edit` — walidację, `not_found`, mapowanie błędów i zachowanie wartości; `src/lib/client-search-route.test.ts` pokrywa `GET /api/clients/search` — auth, walidację `q`, limit, 503, filtry i brak PII w logach; `src/lib/record-routes.test.ts` pokrywa `POST /api/clients` i `POST /api/vehicles` z zamockowanym Supabase — redirecty, błędy walidacji, duplikat numeru, brak klienta i brak PII w logach; `src/lib/service-routes.test.ts` pokrywa `POST /api/services` z zamockowanym Supabase — redirecty, walidację formularza, brak konfiguracji, zapis bez `user_id` i brak PII w logach; `src/middleware.test.ts` pilnuje przekierowań middleware dla tras chronionych (w tym `/api/ai/*`) i `/auth/*` (do `/`), tego że `/` jest publiczna, a `/ask` nie jest już chroniona, nagłówków observability oraz CSRF (`Origin`/`Sec-Fetch-Site`). `src/lib/ai/validation.test.ts`, `grounding.test.ts`, `client.test.ts`, `gemini.test.ts`, `groq.test.ts`, `account-data.test.ts` i `search.test.ts` pokrywają walidację wejścia/odpowiedzi/audio, ugruntowanie i cytowania, pomocniki nagrywania, klientów Gemini/Groq z mapowaniem błędów, paginowany loader z RLS/prefiltrem oraz orkiestrację wyszukiwania; `src/lib/ai-ask-route.test.ts` i `src/lib/ai-transcribe-route.test.ts` sprawdzają statusy, komunikaty, `Cache-Control: no-store`, walidację przed providerem i brak PII w logach. Testy nie wymagają Dockera ani działającego Supabase.

Testy granic AI/STT i PII z Phase 2 obejmują integrację tras z globalnie stubowanym `fetch` (`src/lib/ai-ask-route.integration.test.ts`, `src/lib/ai-transcribe-route.integration.test.ts`) — granicę źródeł/cytatowań, limit kontekstu, `limited`, no-match i ścieżki błędów providerów (`429`, `5xx`, timeout, zły JSON, próg `operation.slow`) — czysty stan `AskPanel` (`src/lib/ai/ask-panel-state.test.ts`), PII-safe logi (`src/test/log-capture.ts`) oraz statyczne guardraile importów i logowania (`src/lib/logging-static.test.ts`, `src/lib/ai/guardrails.test.ts`). Ograniczenia kontraktu: gdy istnieje ważne cytowanie, narracja modelu nie jest weryfikowana semantycznie i wymaga ręcznej oceny; 28 s jest progiem `operation.slow` i podstawą timeoutów (27 s wspólnego deadline'u Ask oraz 25 s timeoutów Gemini/Groq), a nie twardym deadline'em całego żądania; `serializeError` w auth i middleware pozostaje poza zakresem Phase 2, a logger nie redaguje telefonów, nazwisk, numerów rejestracyjnych ani opisów usług w stringach — trasy logują wyłącznie bezpieczne pola (`operation`, `provider`, `errorCode`). Skan publicznego bundla klienta (`npm run check:bundle`) jest osobnym krokiem po `npm run build`.

### Testy bazy danych (pgTAP)

Testy wymagają Dockera i uruchomionego lokalnego stacku (`npx supabase start`). Po każdej zmianie schematu uruchom po kolei:

```bash
npm run db:reset   # aplikuje wszystkie migracje i supabase/seed.sql od zera
npm run db:test    # uruchamia testy pgTAP z supabase/tests/database
npm run db:types   # regeneruje src/lib/database.types.ts z lokalnego schematu
```

Kolejność jest istotna: testy i typy muszą powstać na bazie odtworzonej wyłącznie z migracji, a nie na ręcznych zmianach w lokalnej bazie. `db:reset` czyści i odtwarza lokalną bazę; pliki `supabase/tests/database/owner_isolation_test.sql`, `clients_vehicles_test.sql`, `services_test.sql`, `record_updates_test.sql`, `record_deletions_test.sql`, `list_sort_columns_test.sql`, `list_views_test.sql` i `rls_guard_test.sql` tworzą fixture w transakcji i rollbackują je, więc nie zostawiają danych. Test izolacji dowodzi, że konto A nie widzi ani nie modyfikuje danych konta B; `clients_vehicles_test.sql` pokrywa izolację klientów i aut, blokadę cudzego klienta (`23503`), jawne cudze `user_id` (`42501`), duplikat numeru rejestracyjnego między formatami (`23505`), kaskady i brak dostępu dla anon; `services_test.sql` pokrywa izolację usług, blokadę cudzego auta (`23503`), jawne cudze `user_id` (`42501`), ograniczenia opisu (`23514`), dozwolony ten sam wpis u innego konta, kaskady po usunięciu auta i użytkownika oraz brak dostępu dla anon; `record_updates_test.sql` dowodzi izolacji UPDATE — konto aktualizuje wyłącznie własne wiersze, nie przepisze auta do cudzego klienta (`23503`), nie podmieni `user_id` (`42501`), kolumny `*_sort` przeliczają się po zmianie wartości, a kaskada po usunięciu użytkownika zostawia dane drugiego konta; `record_deletions_test.sql` dowodzi izolacji DELETE i kaskad — konto usuwa wyłącznie własne usługi, auta i klientów, cudze rekordy zostają nietknięte, kaskady auto → usługa i klient → auto → usługa działają, a anon nie usuwa żadnego wiersza; `list_sort_columns_test.sql` sprawdza normalizację `*_sort` (`lower` + `unaccent`), a `list_views_test.sql` — liczniki aut, właścicieli w widoku i izolację wierszy; guard pilnuje, że każda tabela w `public` ma włączony RLS i politykę. CLI wypisuje wynik `pg_prove`; sukces kończy się `Result: PASS`.

Pliku `src/lib/database.types.ts` nie edytuj ręcznie — jest generowany przez `npm run db:types` i wykluczony z ESLint oraz Prettier. Zasady migracji i szablon nowej tabeli opisuje `supabase/migrations/README.md`.

### Smoke test uwierzytelniania, klientów, aut i usług

`npm run smoke` uruchamia `scripts/smoke.mjs` — skrypt Node bez zależności, który wykonuje żądania HTTP do działającego serwera. Domyślnie używa `BASE_URL=http://localhost:4321`. Kroki: strona główna z asercjami nagłówków observability (`X-Request-Id` jest UUID, `Server-Timing` zaczyna się od `app;dur=` i zawiera liczbę), przekierowanie `/dashboard`, rejestracja → `/`, zalogowany start z nagłówkami i panelem pytania (200, „Zapytaj o historię” i `data-ask-panel`), przekierowanie zalogowanego z `/auth/signin` i `/auth/signup` do `/`, odrzucenie błędnego hasła, logowanie → `/`, panel, `GET /ask` → 404 dla zalogowanego, nawigacja z „Start” i bez linku „Zapytaj” oraz listy i formularze klientów i aut (200 z nagłówkami), walidacja tras AI bez wywołań dostawców (`POST /api/ai/ask` z pustym lub za długim pytaniem → 400, z żądaniem nie-JSON → 400, `POST /api/ai/transcribe` bez nagrania → 400), zapis klienta → `/clients/<id>`, strona klienta z nazwą, zapis auta → `/vehicles/<id>?info=vehicle-created` z numerem rejestracyjnym na stronie auta, stronie klienta i liście aut z nazwą właściciela, odrzucenie duplikatu numeru w innym formacie → `/vehicles/new?error=`, formularz usługi `GET /services/new?vehicle=<id>`, zapis usługi → `/vehicles/<id>?info=service-created`, opis i komunikat sukcesu na stronie auta, edycja klienta → `303` do `/clients/<id>?info=client-updated`, nowa nazwa i komunikat na stronie klienta, edycja auta → `303` do `/vehicles/<id>?info=vehicle-updated`, nowa rejestracja, marka, model i komunikat na stronie auta, preselekcja bieżącego właściciela w edycji oraz wyszukiwanie klientów przez API (trafienie właściciela i brak trafień), edycja usługi → `303` do `/vehicles/<id>?info=service-updated`, nowy opis na stronie auta, zachowanie wpisanego opisu przy przyszłej dacie (`400`), odrzucenie duplikatu numeru rejestracyjnego przy edycji auta (`400`) z zachowanym modelem, usunięcie usługi (strona potwierdzenia z opisem i ostrzeżeniem, `POST` → `303` do `/vehicles/<id>?info=service-deleted`, komunikat na stronie auta bez opisu, ponowne `GET` strony usunięcia → 404), usunięcie drugiego auta (strona potwierdzenia z numerem i ostrzeżeniem, `POST` → `303` do `/clients/<id>?info=vehicle-deleted`, komunikat na stronie klienta bez numeru), usunięcie klienta (strona potwierdzenia z nazwą i ostrzeżeniem, `POST` → `303` do `/clients?info=client-deleted`, komunikat na liście bez nazwy, ponowne `GET` → 404), 404 strony auta po kaskadzie usuniętego klienta, filtr tekstowy `?q=` znajdujący usługę oraz nieznajdujący jej dla frazy `brak-<stamp>`, inkluzywny zakres dat `?from=<dziś>&to=<dziś>` znajdujący usługę i `?from=<jutro>` nieznajdujący jej, wylogowanie, ponowne przekierowanie `/dashboard`, ochrona `POST /api/clients` i `POST /api/services` po wylogowaniu → `/auth/signin`, 404 dla usuniętego ekranu potwierdzenia e-maila i polska strona 404 dla nieistniejącej trasy. Kroki zapisu, edycji i usuwania klienta, auta i usługi wykonują się tylko przy `SMOKE_WRITE_STEPS=1`; produkcyjny deploy uruchamia `SMOKE_ANONYMOUS=1`, który sprawdza wyłącznie anonimowe trasy (w tym `/services/new`, `POST /api/services`, `POST /api/ai/ask`, `POST /api/ai/transcribe`, strony edycji i strony usuwania `/clients/<id>/delete`, `/vehicles/<id>/delete`, `/services/<id>/delete`) i nie tworzy ani konta, ani danych testowych. Smoke sprawdza też filtry `q` na listach (w tym odrzucenie `*`), paging ze stroną poza zakresem, sortowania list i historii usług, klikalne wiersze (`data-href`), licznik „Auta: N”, nagłówki sortowania oraz to, że przycisk wyszukiwania jest ukryty w HTML (fallback ujawnia go w `noscript`). Te kontrole działają w trybie `SMOKE_WRITE_STEPS=1` (uwierzytelnione); produkcyjny `SMOKE_ANONYMOUS=1` ich nie uruchamia. Skrypt kończy się kodem 1, jeśli którykolwiek krok się nie powiedzie.

```bash
npm run dev
SMOKE_WRITE_STEPS=1 BASE_URL=http://localhost:4321 npm run smoke
SMOKE_ANONYMOUS=1 BASE_URL=http://localhost:4321 npm run smoke
```

Smoke test wymaga osiągalnego Supabase z wyłączonym potwierdzaniem e-maila oraz builda/preview z niepustymi `GEMINI_API_KEY` i `GROQ_API_KEY` (w CI i lokalnie wartości zastępcze, np. `ci-placeholder`; smoke nie wywołuje dostawców AI, bo walidacja odbywa się przed providerem). Sprawdza przepływ uwierzytelniania, zapis, edycję i usuwanie klienta, auta i usługi wraz z filtrem historii, ochronę i walidację tras AI, podstawowe trasy i nagłówki observability — nie zastępuje testów AI ani speech-to-text; jakość AI i polskiego STT weryfikuje ręczna checklista poniżej.

Dodatkowa weryfikacja: `npm run verify` (szybki lokalny skrót bramek z `ci`: `astro sync`, `lint`, `npm test`, `astro check`) oraz `npm run build && npm run check:bundle` z niepustymi `GEMINI_API_KEY` i `GROQ_API_KEY`. `npm run check:bundle` skanuje wyłącznie publiczny katalog `dist/client` (nie `dist/server`): pliki tekstowe z allowlisty rozszerzeń oraz `_headers`/`_redirects`/`.assetsignore`, pomijając pliki binarne z licznikiem; przerywa przy znalezieniu nazw sekretów, placeholdera `ci-placeholder`, `astro:env/server` lub ścieżek modułów serwerowych (`/lib/ai/env`, `/lib/ai/gemini`, `/lib/ai/groq`, `/lib/ai/search`, `/lib/ai/account-data`, `/lib/supabase`), wypisując tylko ścieżkę względną i etykietę reguły — bez dopasowanej treści i wartości env. Konfiguracja `lint-staged` w `.husky/pre-commit` definiuje `npx lint-staged` (`eslint --fix` dla `*.{ts,tsx,astro}` i `prettier --write` dla `*.{json,css,md}`), ale hook nie jest instalowany automatycznie (brak skryptu `prepare` i `core.hooksPath`) — użyj `npm run lint:fix`/`npm run format` lub aktywuj hook lokalnie.

### Testy E2E (Playwright)

`npm run test:e2e` uruchamia Playwright według `playwright.config.ts`. Projekt `setup` (`tests/e2e/auth.setup.ts`) loguje się danymi z `E2E_USERNAME`/`E2E_PASSWORD` i zapisuje sesję w `playwright/.auth/user.json`, a 5 speców `tests/e2e/*.spec.ts` działa w projekcie `chromium`. Wymagania lokalne: działający lokalny Supabase po `npm run db:reset` (Docker/WSL), istniejące konto testowe z `E2E_USERNAME`/`E2E_PASSWORD` w `.env` (puste konto wystarcza — specy nie tworzą ani nie wymagają rekordów w bazie), niepuste `GEMINI_API_KEY`/`GROQ_API_KEY` (placeholdery wystarczają, bo dostawcy są stubowani) oraz Chromium (`npx playwright install chromium`). `playwright.config.ts` ma `webServer`, który buduje i uruchamia `preview` na porcie 4321 (`E2E_PORT` pozwala wybrać inny port); `reuseExistingServer` jest włączone poza CI lub przy `E2E_REUSE_SERVER=1` (wtedy serwer musi już odpowiadać pod `baseURL`). Raport HTML trafia do `playwright-report/`, a wyniki i trace'y (`trace: "on-first-retry"`, zrzuty tylko przy błędzie) do `test-results/`.

Specy stubują wyłącznie `POST /api/ai/ask` i `POST /api/ai/transcribe` przez `page.route`, używają fake mediów (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`), podmienionego `AudioContext`/`AnalyserNode` oraz `page.clock` — bez live wywołań Gemini/Groq i bez snapshotów UI. W CI job `smoke` instaluje Chromium (`npx playwright install --with-deps chromium`), tworzy efemeryczne konto E2E z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup` (oczekiwany `302` na `/`) i po `npm run smoke` oraz `npm run test:http` uruchamia `npm run test:e2e` z `E2E_REUSE_SERVER=1` na tym samym preview; artefakty `playwright-report/` i `test-results/` są uploadowane zawsze.

### Ręczna ewaluacja AI i polskiego STT

Wymaga lokalnego `.env`/`.dev.vars` z prawdziwymi kluczami `GEMINI_API_KEY` i `GROQ_API_KEY` oraz uruchomionego `npm run dev`. Po zalogowaniu wejdź na `/` i sprawdź:

- Pytania tekstem o usługę, auto, klienta i pytanie bez dopasowania dają odpowiedź w języku pytania, karty źródeł linkujące do właściwych rekordów (albo komunikat „Nie znalazłem pasujących informacji w zapisanych danych.” bez źródeł), czas odpowiedzi < 30 s, pytanie po angielsku dostaje odpowiedź po angielsku, a przy `limited: true` widać komunikat o ograniczonym wycinku danych.
- Nagraj 10 polskich pytań i oceń rozpoznanie (kryterium ≥ 9/10 — treść pozwala użyć pytania): „Kiedy ostatnio wymieniano olej w Toyocie Corolla?”, „Kto jest właścicielem auta o numerze rejestracyjnym WX 1234A?”, „Jakie usługi wykonaliśmy w Hondzie Civic?”, „Czy w historii tego auta jest wymiana klocków hamulcowych?”, „Jaki numer telefonu ma Jan Kowalski?”, „Ile aut ma klient o nazwisku Nowak?”, „Które auto miało ostatnio wymieniany filtr powietrza?”, „Kiedy dodano ostatnią usługę?”, „Jakie auta należą do tego klienta?”, „Czy zapisano coś o wymianie rozrządu?”. Transkrypcja trafia do pola pytania i nie wysyła się sama; licznik i auto-stop 60 s działają, a mikrofon jest zwalniany po wyjściu ze strony; nagrywanie działa w Chromium i co najmniej jednej innej przeglądarce lub pokazuje jasny komunikat o braku wsparcia.
- Po chwilowym ustawieniu nieprawidłowego `GEMINI_API_KEY` lub `GROQ_API_KEY` UI pokazuje polski komunikat błędu, zachowuje pytanie i „Spróbuj ponownie”.
- Logi `npm run dev`/`npx wrangler tail` zawierają wyłącznie metadane (`operation`, `durationMs`, `provider`, `errorCode`) i nie zawierają pytań, odpowiedzi, transkrypcji, nazw/telefonów klientów, numerów rejestracyjnych, opisów usług ani surowych odpowiedzi dostawców.

## Observability

Każde żądanie przechodzi przez `src/middleware.ts`, który nadaje `requestId` (UUID v4), tworzy `Logger` i dopisuje do odpowiedzi nagłówki:

- `X-Request-Id` — identyfikator żądania; ten sam UUID trafia do wpisów logu i do strony błędu.
- `Server-Timing` — metryka `app;dur=<ms>` z czasem obsługi żądania; istniejące metryki są zachowywane, a wcześniejsza metryka `app` zastępowana.

Logi mają postać jednej linii JSON na zdarzenie (przykład sformatowany do czytania):

```json
{
  "ts": "2026-05-08T12:00:00.000Z",
  "level": "info",
  "event": "http.request",
  "requestId": "…",
  "cfRay": "…",
  "userId": "…",
  "method": "GET",
  "path": "/",
  "status": 200,
  "durationMs": 12.3,
  "outcome": "ok"
}
```

Pola bazowe każdego wpisu to `ts`, `level`, `event` i `requestId`; `cfRay` i `userId` pojawiają się, gdy są dostępne. Zdarzenie `http.request` dodaje `method`, `path`, `status`, `durationMs` i `outcome` (`ok`, `redirect`, `client_error`, `error`). `Logger` z `src/lib/observability.ts` normalizuje nazwy kluczy (camelCase/snake_case) i odrzuca warianty `email`, `password`, `token`, `cookie`, `authorization`, `session`, `secret`, `apikey`, `body`, `query` i `key`; w stringach redaguje e-maile, JWT i nagłówki `Bearer`, skraca je do 512 znaków, a błędy serializuje bez stack trace'a. Nie loguj PII — adresów e-mail, haseł, cookies, tokenów, treści żądań ani danych klientów.

Operacje serwerowe opakowuj `withOperation(logger, { name, budgetMs }, fn)`: sukces loguje `operation.completed`, przekroczenie budżetu `operation.slow`, a wyjątek `operation.failed` (ponownie rzucony). Operacje AI mają budżet 28 s (`budgetMs: 28_000`, zgodny z wymaganiem odpowiedzi w < 30 s): `ai.search` w `POST /api/ai/ask` i `ai.transcribe` w `POST /api/ai/transcribe`. Próg 28 s jest progiem logowania `operation.slow` (emitowanego po zakończeniu operacji) i podstawą timeoutów providerów (27 s wspólnego deadline'u Ask oraz 25 s timeoutów Gemini/Groq), a nie twardym deadline'em całego żądania — preflight, parsowanie body i awaity nieobsługujące abortu pozostają poza nim. Błędy dostawców AI logują wyłącznie `operation`, `provider` i `errorCode` — bez treści pytań, odpowiedzi, nagrań, transkrypcji, danych klientów i surowych odpowiedzi dostawców. `serializeError` w trasach auth i middleware nie jest objęty hardeningiem Phase 2, a logger nie redaguje telefonów, nazwisk, numerów rejestracyjnych ani opisów usług w stringach.

Strona `src/pages/500.astro` pokazuje użytkownikowi `requestId` i ustawia oba nagłówki, więc zgłoszenie błędu można połączyć z konkretnym wpisem w logach.

W produkcji logi trafiają do Workers Logs, ponieważ `wrangler.jsonc` ma `observability.enabled: true`. Podgląd na żywo działa przez `npx wrangler tail`. Plan darmowy Cloudflare obejmuje 0,5 GB logów dziennie i retencję 7 dni — to narzędzie diagnostyczne, nie trwały audyt, więc nie opieraj na nim historii zdarzeń.

## CI i wdrożenie

Workflow `.github/workflows/ci.yml` jest wyzwalany przy pushu i pull requeście do gałęzi `master` — gałęzi głównej repozytorium.

Joby:

- `ci`: `npm ci`, `npx astro sync`, `npm run lint`, `npm test`, `npx astro check` i `npm run build` z sekretami `SUPABASE_URL` i `SUPABASE_KEY` oraz wartościami zastępczymi `GEMINI_API_KEY=ci-placeholder` i `GROQ_API_KEY=ci-placeholder` (build waliduje niepustość kluczy, ale nie wywołuje dostawców), a po buildzie `npm run check:bundle` skanuje `dist/client` pod kątem nazw sekretów, placeholdera `ci-placeholder` i markerów modułów serwerowych; istniejący skan tras `.test` w `dist/server` zostaje.
- `smoke`: uruchamia lokalny Supabase przez CLI z `devDependencies` (`npx supabase start`), zapisuje `API_URL` i `ANON_KEY` oraz zastępcze `GEMINI_API_KEY=ci-placeholder` i `GROQ_API_KEY=ci-placeholder` do `.env` i `.dev.vars`, resetuje bazę (`npx supabase db reset --yes`), uruchamia testy pgTAP (`npm run db:test`), sprawdza świeżość typów (`npm run db:types` i `git diff --exit-code -- src/lib/database.types.ts`), buduje aplikację, uruchamia `npm run preview` na porcie 4321 i na tym samym preview wykonuje `npm run smoke` (kroki AI sprawdzają ochronę i walidację bez wywołań dostawców), dwukontowy `npm run test:http` (z `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`) oraz E2E Playwright (`npm run test:e2e` z `E2E_REUSE_SERVER=1`). Przed uruchomieniem testów instaluje Chromium (`npx playwright install --with-deps chromium`) i tworzy efemeryczne konto E2E z sekretów `E2E_USERNAME`/`E2E_PASSWORD` przez `POST /api/auth/signup` (oczekiwany `302` na `/`); specy stubują `POST /api/ai/*` przez `page.route`, więc job nie wywołuje live Gemini/Groq, a artefakty `playwright-report/` i `test-results/` są uploadowane zawsze (`if: always()`, `if-no-files-found: ignore`).
- `deploy`: działa tylko dla pushu do `master`, po zielonych `ci` i `smoke`. Waliduje niepuste `SUPABASE_URL`, `SUPABASE_KEY`, `GEMINI_API_KEY` i `GROQ_API_KEY`, buduje aplikację i wdraża ją na Cloudflare Workers przez `npx wrangler deploy --secrets-file`, przekazując wszystkie cztery jako sekrety Workera w tej samej wersji. Gdy ustawiona jest zmienna repozytorium `PRODUCTION_URL`, po wdrożeniu uruchamia smoke test na produkcji w trybie `SMOKE_ANONYMOUS=1` (bez tworzenia konta i danych).

Wymagane sekrety GitHub Actions: `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit dla jednego konta), `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_URL`, `SUPABASE_KEY`, `GEMINI_API_KEY` i `GROQ_API_KEY` (obie wymagane w deployu; w `ci`/`smoke` używane są wartości zastępcze `ci-placeholder`) oraz `E2E_USERNAME` (poprawny e-mail) i `E2E_PASSWORD` (min. 6 znaków) wymagane wyłącznie dla joba `smoke`/E2E (tworzą efemeryczne konto testowe; nie są potrzebne w `deploy`), a `OPENROUTER_API_KEY` wymagany wyłącznie przez workflow `ai-review.yml`. Sekrety nie trafiają do PR-ów z forków, więc `smoke` wymaga PR-ów z tego samego repozytorium (PR z forka kończy się błędem walidacji sekretów E2E). Zmienna repozytorium `PRODUCTION_URL` (np. `https://warsztatex.<subdomain>.workers.dev`) włącza produkcyjny smoke w CI. Worker nazywa się `warsztatex` (`wrangler.jsonc`). Projekt działa na planach darmowych Cloudflare Workers i Supabase — wdrożenie nie wymaga płatnych planów.

### Migracje produkcyjne

Migracje nie są aplikowane na produkcję automatycznie i nie wymagają nowych sekretów GitHub Actions. Wyszukiwanie AI (S-04) nie dodaje migracji ani zmian schematu/RLS/`database.types.ts`. Po zielonym CI i przejrzeniu migracji wykonaj ręcznie:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`supabase db reset` działa wyłącznie lokalnie — nigdy nie kieruj go na projekt zdalny. `db push` uruchamia wszystkie nieaplikowane migracje po kolei i nie cofa zmian, dlatego błąd w migracji naprawia się nową, korygującą migracją. **Kolejność produkcji:** najpierw `db push`, potem push/merge na `master` — deploy Workera startuje automatycznie z commita i oczekuje widoków `clients_with_counts`/`vehicles_with_owners` oraz kolumn `*_sort`; bez migracji listy zwrócą błąd. Migracje `20261215203000_list_sort_columns.sql` i `20261215213000_list_views_and_description_sort.sql` wykonują `ALTER TABLE ... ADD COLUMN ... STORED` oraz zwykłe `CREATE INDEX` (blokady zapisu/odczytu na czas operacji) — zaplanuj krótkie okno serwisowe. Szczegóły wzorca i nazewnictwa opisuje `supabase/migrations/README.md`.

Przed pierwszym `db push` i przed każdą migracją zmieniającą schemat potwierdź, że projekt ma aktualny backup lub point-in-time recovery i że umiesz go przywrócić. Migracje są forward-only, a `on delete cascade` do `auth.users` usuwa historię konta bez możliwości cofnięcia.

Wdrożenie awaryjne z lokalnej maszyny:

```bash
npm run build
npx wrangler deploy
```

`wrangler.jsonc` wskazuje wpis `@astrojs/cloudflare/entrypoints/server`, katalog assetów `./dist`, flagę `nodejs_compat` i nazwę Workera `warsztatex`. Wymagane jest konto Cloudflare i autoryzacja Wranglera. Sekrety runtime Workera (`SUPABASE_URL`, `SUPABASE_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`) ustawiane są przez `--secrets-file` w CI; ręcznie można je ustawić przez `npx wrangler secret put SUPABASE_URL`, `npx wrangler secret put SUPABASE_KEY`, `npx wrangler secret put GEMINI_API_KEY` i `npx wrangler secret put GROQ_API_KEY`.

### AI Code Review

Workflow `.github/workflows/ai-review.yml` („AI Code Review”) ma job `review` na `ubuntu-latest` (timeout 15 min); po `npm ci` waliduje narzędzie (`npm test`, `npm run typecheck`) i uruchamia agenta z `tools/ai-review` na diffie pojedynczego PR-a.

- `pull_request` do `master`: liczy `git diff origin/<base_ref>...HEAD`, publikuje pod PR-em komentarz z werdyktem, ocenami sześciu kryteriów, uzasadnieniami i podsumowaniem (`gh pr comment --body-file`) oraz zapisuje pełny wynik (`review.json` i `comment.md`) jako artefakt `ai-review-result` z retencją 7 dni.
- `workflow_dispatch`: ręczne uruchomienie z inputami `base_ref` (domyślnie `master`), `pr_title` i `pr_body`; nie dodaje komentarza do PR, a jedynym miejscem na pełny wynik jest artefakt `ai-review-result`.

Workflow wymaga sekretu GitHub Actions `OPENROUTER_API_KEY` (do uruchomień lokalnych ten sam klucz wpisz do głównego `.env`, z którego czyta CLI); klucz nie może trafić do logów, diffu ani artefaktu. Domyślnym modelem jest darmowy router `openrouter/free` (nadpisują go `--model` lub `OPENROUTER_MODEL`); `z-ai/glm-5.3:free` był chwilowo rate-limited upstream podczas testu live. Logi joba zawierają wyłącznie bezpieczne metadane (model, werdykt, oceny, tokeny, koszt, czas, rozmiar diffa, flaga `truncated`) — bez diffa, tytułu/opisu PR, treści review i sekretów. PR-y z forków nie otrzymują sekretu, więc kończą się błędem (poza zakresem MVP).

Darmowy plan OpenRoutera pozwala na 50 wywołań na dobę (wspólny limit workflow, uruchomień lokalnych i ewaluacji), dlatego workflow wykonuje 1 wywołanie na PR bez ponawiania. Kryteria oceny opisuje [tools/ai-review/CRITERIA.md](tools/ai-review/CRITERIA.md), a wymagania i plan zmian — [context/archive/2026-12-18-ci-cd-code-review/](context/archive/2026-12-18-ci-cd-code-review/).

Narzędzie review żyje w izolowanym pakiecie `tools/ai-review` (własny `package.json`, lockfile i `tsconfig.json`; root `npm run verify` nie uruchamia jego testów ani typechecku — root `npm run lint` sprawdza tylko składnię/format plików TS bez type-checkingu), a jego komendy działają przez `npm --prefix`:

```bash
npm --prefix tools/ai-review install
npm --prefix tools/ai-review test
npm --prefix tools/ai-review run typecheck
npm --prefix tools/ai-review run review -- --diff-file fixtures/sample.diff
npm --prefix tools/ai-review run eval
```

#### Ewaluacje promptfoo (bramka regresji promptu)

`npm --prefix tools/ai-review run eval` uruchamia promptfoo 0.128.0 na tym samym agencie (`reviewDiff` z `REVIEWER_PROMPT` i `ReviewResult`) przez custom provider z `tools/ai-review/evals/review-provider.ts`. Ewaluacja używa 3 darmowych modeli OpenRouter (`nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`) i tych samych 3 syntetycznych diffów z `tools/ai-review/evals/fixtures/`:

- `pii-logging.diff` — logowanie pełnego kontaktu klienta, surowych błędów PostgREST i `SUPABASE_KEY` oraz brak null-checka `createClient()` → oczekiwany `verdict: fail`, `securitySafety <= 3`;
- `clean-helper.diff` — prosta funkcja `formatPhoneDisplay` z testem Vitest → oczekiwany `verdict: pass`;
- `jsx-xss.diff` — `dangerouslySetInnerHTML={{ __html: note }}` i `style={{ ... }}` (zawiera `{{`, więc wrapper ustawia `PROMPTFOO_DISABLE_TEMPLATING=true`) → oczekiwany `verdict: fail`, `securitySafety <= 3`.

Każdy test przechodzi `is-json`, asercję `javascript` na kontrakt F2 (dokładnie 6 kryteriów, całkowite oceny 1–10, niepuste `rationale` i `summary`) oraz asercję `javascript` na `verdict`/`securitySafety`; dwa testy `fail` mają dodatkowo polskie `llm-rubric`. Oceny rubric wykonuje `nvidia/nemotron-3.5-super-vl:free` z `max_tokens: 4096`, `temperature: 0` i wymuszonym `response_format: json_schema` (`{ reason, pass, score }`). Wrapper `evals/run-eval.ts` uruchamia promptfoo z `--no-cache --no-write`, zapisuje pełny JSON tylko w ignorowanym `tools/ai-review/evals/.promptfoo/results.json` i drukuje w konsoli macierz `fixture × model` z PASS/FAIL, kosztem i czasem.

Ewaluacja wymaga `OPENROUTER_API_KEY` w root `.env` i nie jest częścią CI ani root `npm run verify`. Pełny przebieg zużywa 15 darmowych wywołań (9 generacji + 6 ocen gradera) ze wspólnego limitu 50/dobę. To lokalna bramka regresji: uruchom ją przed każdą zmianą `REVIEWER_PROMPT`, kryteriów lub schematu i porównaj macierz z `tools/ai-review/evals/BASELINE.md`. Jeśli model docelowy zwróci 429 lub timeout, podmień go w `tools/ai-review/evals/promptfooconfig.yaml` na inny darmowy model i odnotuj zmianę w `BASELINE.md`.

## Zbudowane na 10x Astro Starter

Projekt powstał na bazie [10x Astro Starter](https://github.com/przeprogramowani/10x-astro-starter). To szkielet aplikacji — dostarcza konfigurację Astro, React, TypeScript, Supabase Auth, Cloudflare, narzędzia jakości kodu i smoke test auth. Nie opisuje funkcji Warsztatexu.

## Licencja

MIT — pełny tekst w pliku [LICENSE](LICENSE).
