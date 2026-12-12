# Warsztatex

Aplikacja webowa dla właściciela warsztatu samochodowego. Zapisuje historię usług wykonanych w pojazdach — klientów, auta i usługi z datą — i pozwala odnaleźć ją pytaniem w języku polskim, wpisanym tekstem lub wypowiedzianym głosem, z odpowiedzią opartą wyłącznie na danych z bazy.

## Status projektu

### Zaimplementowane

- Astro 7 w trybie SSR (`output: "server"`) z React 19 i TypeScript.
- Supabase Auth: rejestracja, logowanie, wylogowanie oraz ochrona `/dashboard` przez middleware.
- Adapter Cloudflare Workers (`@astrojs/cloudflare`) i konfiguracja Wrangler.
- ESLint, Prettier oraz husky + lint-staged.
- Smoke test przepływu uwierzytelniania (`scripts/smoke.mjs`).

### Planowane (MVP, jeszcze niezaimplementowane)

- Model danych i CRUD klientów, aut oraz usług z datą wykonania.
- Izolacja danych poszczególnych kont warsztatów (migracje i RLS).
- Wyszukiwanie AI po polsku z odpowiedzią wskazującą zapisane usługi.
- Speech-to-text dla języka polskiego.

Strona główna i `/dashboard` to widoki startowe startera (nagłówek „10x Astro Starter”). Nie ma jeszcze interfejsu produktu. W `supabase/` znajduje się tylko `config.toml` — brak migracji i tabel produktowych. Zależności do integracji AI i speech-to-text nie są dodane do `package.json`.

## Zakres MVP

- Konto właściciela warsztatu: rejestracja i logowanie e-mailem i hasłem. Jedno konto odpowiada jednemu warsztatowi i widzi wyłącznie własne dane.
- Klienci: dodawanie klientów.
- Auta: dodawanie aut przypisanych do klienta.
- Usługi: zapis wykonanej usługi wraz z datą dla wybranego auta.
- Przeglądanie, edycja i usuwanie klientów, aut oraz usług.
- Pytania do AI w języku naturalnym o historię usług; odpowiedź wskazuje właściwe zapisane wpisy i nie zmyśla usług, których nie ma w bazie.
- Speech-to-text po polsku przy zadawaniu pytań; wpisanie pytania tekstem pozostaje fallbackiem.

Wymagania niefunkcjonalne: odpowiedź na pytanie w ≤ 10 s, historia usług dostępna bezterminowo, dopóki konto istnieje, rozpoznanie typowego polskiego zdania w ≥ 9/10 prób.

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

Komponenty UI korzystają z `@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge` i `lucide-react`. Brak zależności do integracji AI i speech-to-text.

## Wymagania wstępne

- Node.js w wersji z `.nvmrc` (`26.13.0`) oraz npm.
- Docker — opcjonalnie, do uruchomienia lokalnego Supabase.
- Konto Supabase — dla wariantu chmurowego.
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
```

`.env.example` zawiera oba klucze. Pliki `.env` i `.dev.vars` są ignorowane przez Git. Zgodnie z `astro.config.mjs` obie zmienne są sekretami serwerowymi (`astro:env/server`), więc nie trafiają do klienta.

3. Skonfiguruj Supabase — wybierz wariant lokalny albo chmurowy.

### Wariant lokalny (Docker)

Konfiguracja lokalna jest już w repozytorium (`supabase/config.toml`), więc nie uruchamiaj `supabase init`.

```bash
npx supabase start
npx supabase status
```

Pierwsze uruchomienie pobiera obrazy Docker. `supabase status` wypisuje adres API i klucz anon; użyj ich w `.env` i `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key z npx supabase status>
```

- Studio: `http://localhost:54323`
- Podgląd maili: `http://localhost:54324`
- Zatrzymanie: `npx supabase stop`

W lokalnej konfiguracji potwierdzanie e-maila jest wyłączone (`[auth.email] enable_confirmations = false` w `supabase/config.toml`), więc konto można utworzyć i od razu się zalogować.

### Wariant chmurowy

W panelu Supabase (Settings → API) skopiuj Project URL i klucz `anon` do `.env` oraz `.dev.vars`:

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

Aby logowanie działało od razu po rejestracji, wyłącz potwierdzanie e-maila w Authentication → Email → Confirm email.

4. Uruchom serwer deweloperski:

```bash
npm run dev
```

Aplikacja działa pod `http://localhost:4321`. Jeśli `SUPABASE_URL` lub `SUPABASE_KEY` brakuje, na stronie pojawia się banner „Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.”, a żądania do `/dashboard` przekierowują do logowania.

## Skrypty npm

| Skrypt             | Opis                                                               |
| ------------------ | ------------------------------------------------------------------ |
| `npm run dev`      | Serwer deweloperski Astro (Cloudflare workerd)                     |
| `npm run build`    | Build produkcyjny (SSR przez `@astrojs/cloudflare`)                |
| `npm run preview`  | Podgląd builda produkcyjnego                                       |
| `npm run astro`    | CLI Astro                                                          |
| `npm run lint`     | ESLint z regułami type-checked                                     |
| `npm run lint:fix` | ESLint z automatycznym poprawianiem                                |
| `npm run format`   | Prettier (`prettier-plugin-astro` i `prettier-plugin-tailwindcss`) |
| `npm run smoke`    | Smoke test auth przez HTTP (`scripts/smoke.mjs`)                   |

## Struktura projektu

```md
.
├── .github/workflows/ci.yml # CI: lint, astro check, build, smoke
├── .husky/pre-commit # npx lint-staged
├── public/ # favicon, template.png, .assetsignore
├── scripts/smoke.mjs # smoke test przepływu auth
├── src/
│ ├── components/
│ │ ├── auth/ # formularze logowania i rejestracji (React)
│ │ └── ui/ # komponenty UI (button, LibBadge)
│ ├── layouts/Layout.astro
│ ├── lib/ # supabase.ts, config-status.ts, utils.ts
│ ├── middleware.ts # sesja użytkownika i ochrona tras
│ ├── pages/
│ │ ├── api/auth/ # signin.ts, signup.ts, signout.ts
│ │ ├── auth/ # signin, signup, confirm-email
│ │ ├── dashboard.astro
│ │ └── index.astro
│ ├── styles/global.css
│ └── env.d.ts
├── supabase/config.toml # konfiguracja lokalnego Supabase; brak migracji
├── astro.config.mjs
├── wrangler.jsonc
├── .env.example
├── .nvmrc
└── package.json
```

## Uwierzytelnianie

| Ścieżka               | Metoda | Opis                                                       |
| --------------------- | ------ | ---------------------------------------------------------- |
| `/auth/signin`        | GET    | Formularz logowania                                        |
| `/auth/signup`        | GET    | Formularz rejestracji                                      |
| `/auth/confirm-email` | GET    | Komunikat po rejestracji                                   |
| `/api/auth/signin`    | POST   | Logowanie; sukces przekierowuje do `/`                     |
| `/api/auth/signup`    | POST   | Rejestracja; sukces przekierowuje do `/auth/confirm-email` |
| `/api/auth/signout`   | POST   | Wylogowanie; przekierowuje do `/`                          |
| `/dashboard`          | GET    | Trasa chroniona                                            |

`src/lib/supabase.ts` tworzy klienta Supabase SSR z sesją opartą na cookies. `src/middleware.ts` działa przy każdym żądaniu: pobiera użytkownika i zapisuje go w `context.locals.user`. Lista chronionych tras to `PROTECTED_ROUTES = ["/dashboard"]`; dopasowanie odbywa się przez `startsWith`, a niezalogowany użytkownik jest przekierowywany do `/auth/signin`.

Projekt nie ma tabel ani migracji produktowych — wykorzystywana jest wyłącznie wbudowana tabela `auth.users`.

## Testy i weryfikacja

Repozytorium nie zawiera testów jednostkowych, integracyjnych ani e2e i nie ma skonfigurowanego runnera testów.

`npm run smoke` uruchamia `scripts/smoke.mjs` — skrypt Node bez zależności, który wykonuje żądania HTTP do działającego serwera. Domyślnie używa `BASE_URL=http://localhost:4321`. Kroki: strona główna, przekierowanie `/dashboard`, rejestracja, odrzucenie błędnego hasła, logowanie, `/dashboard` dla zalogowanego użytkownika, wylogowanie i ponowne przekierowanie `/dashboard`. Skrypt kończy się kodem 1, jeśli którykolwiek krok się nie powiedzie.

```bash
npm run dev
BASE_URL=http://localhost:4321 npm run smoke
```

Smoke test wymaga osiągalnego Supabase z wyłączonym potwierdzaniem e-maila. Sprawdza wyłącznie przepływ uwierzytelniania i podstawowe trasy — nie zastępuje testów produktu (klienci, auta, usługi, AI, speech-to-text).

Dodatkowa weryfikacja: `npm run lint`, `npm run build` oraz `npx astro check`. Pre-commit hook (`husky` + `lint-staged`) uruchamia `eslint --fix` dla `*.{ts,tsx,astro}` i `prettier --write` dla `*.{json,css,md}`.

## CI i wdrożenie

Workflow `.github/workflows/ci.yml` jest wyzwalany przy pushu i pull requeście do gałęzi `master` — gałęzi głównej repozytorium.

Joby:

- `ci`: `npm ci`, `npx astro sync`, `npm run lint`, `npx astro check` i `npm run build` z sekretami `SUPABASE_URL` i `SUPABASE_KEY`.
- `smoke`: uruchamia lokalny Supabase przez Supabase CLI, zapisuje `API_URL` i `ANON_KEY` do `.env` i `.dev.vars`, buduje aplikację, uruchamia `npm run preview` na porcie 4321 i wykonuje `npm run smoke`.
- `deploy`: działa tylko dla pushu do `master`, po zielonych `ci` i `smoke`. Buduje aplikację i wdraża ją na Cloudflare Workers przez `npx wrangler deploy --secrets-file`, przekazując `SUPABASE_URL` i `SUPABASE_KEY` jako sekrety Workera w tej samej wersji. Gdy ustawiona jest zmienna repozytorium `PRODUCTION_URL`, po wdrożeniu uruchamia smoke test na produkcji.

Wymagane sekrety GitHub Actions: `CLOUDFLARE_API_TOKEN` (Workers Scripts:Edit dla jednego konta), `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_URL`, `SUPABASE_KEY`. Zmienna repozytorium `PRODUCTION_URL` (np. `https://warsztatex.<subdomain>.workers.dev`) włącza produkcyjny smoke w CI. Worker nazywa się `warsztatex` (`wrangler.jsonc`). Projekt działa na planach darmowych Cloudflare Workers i Supabase — wdrożenie nie wymaga płatnych planów.

Wdrożenie awaryjne z lokalnej maszyny:

```bash
npm run build
npx wrangler deploy
```

`wrangler.jsonc` wskazuje wpis `@astrojs/cloudflare/entrypoints/server`, katalog assetów `./dist`, flagę `nodejs_compat` i nazwę Workera `warsztatex`. Wymagane jest konto Cloudflare i autoryzacja Wranglera. Sekrety runtime Workera ustawiane są przez `--secrets-file` w CI; ręcznie można je ustawić przez `npx wrangler secret put SUPABASE_URL` i `npx wrangler secret put SUPABASE_KEY`.

## Zbudowane na 10x Astro Starter

Projekt powstał na bazie [10x Astro Starter](https://github.com/przeprogramowani/10x-astro-starter). To szkielet aplikacji — dostarcza konfigurację Astro, React, TypeScript, Supabase Auth, Cloudflare, narzędzia jakości kodu i smoke test auth. Nie opisuje funkcji Warsztatexu.

## Licencja

MIT — pełny tekst w pliku [LICENSE](LICENSE).
