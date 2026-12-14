# Konto właściciela i ekran startowy aplikacji (S-01) — plan implementacji

## Overview

S-01 z roadmapy domyka pierwszą widoczną dla użytkownika pętlę: polski ekran startowy aplikacji bez treści marketingowych, rejestrację i logowanie e-mailem oraz hasłem, wejście zalogowanego właściciela od razu do panelu i ukrycie akcji auth przed zalogowanymi. Plan usuwa też martwy ekran potwierdzania e-maila, tłumaczy istniejący interfejs startera na polski i zamienia angielskie komunikaty Supabase na polskie odpowiedniki — bez zmian schematu danych, adresów URL i nowych zależności.

## Current State Analysis

- Auth jest już zaimplementowany: `src/middleware.ts:51-84` rozwiązuje użytkownika na każdym żądaniu przez `supabase.auth.getUser()`, a `PROTECTED_ROUTES = ["/dashboard"]` (`src/middleware.ts:12`) przekierowuje anonimowych do `/auth/signin` z zachowaniem nagłówków observability (`src/middleware.ts:37-49`).
- Middleware nie zna pojęcia ekranów auth: zalogowany użytkownik może otworzyć `/auth/signin` i `/auth/signup`, a strona główna pokazuje mu akcje logowania i rejestracji.
- Interfejs jest starterem po angielsku: `src/layouts/Layout.astro:11` ustawia `lang="en"` i tytuł `10x Astro Starter`; `src/components/Welcome.astro:21-112` renderuje marketingowe hero i trzy karty funkcji, a `src/components/Topbar.astro` pokazuje stan zalogowania. Formularze auth (`src/components/auth/SignInForm.tsx`, `SignUpForm.tsx`), etykiety, komunikaty walidacji i `aria-label` w `PasswordToggle.tsx:14` są po angielsku. Panel (`src/pages/dashboard.astro:7-24`) również.
- Przekierowania po auth są sprzeczne z roadmapą: logowanie kończy się na `/` (`src/pages/api/auth/signin.ts:26`), rejestracja z sesją prowadzi do `/auth/confirm-email?confirmed=1` (`src/pages/api/auth/signup.ts:26`), a wylogowanie na `/` (`src/pages/api/auth/signout.ts:27`).
- `/auth/confirm-email` jest martwym ekranem: `supabase/config.toml:209` ma `enable_confirmations = false`, a README (`README.md:116,127`) instruuje wyłączenie potwierdzania e-maila także w chmurze, więc `signUp` zawsze zwraca sesję i ekran nigdy nie jest potrzebny.
- Komunikaty błędów Supabase są po angielsku i trafiają do URL-a `?error=` (`signin.ts:23`, `signup.ts:23`, `signout.ts:24`), a `AUTH_NOT_CONFIGURED_MESSAGE` w `signout.ts:5` i treść w `src/lib/config-status.ts:15` są zduplikowane. NFR wymaga polskiego interfejsu i komunikatów (`context/foundation/prd.md:105`).
- Testy i smoke zakodowują stare zachowanie: `src/middleware.test.ts` pokrywa tylko chronione trasy, `src/lib/auth-routes.test.ts:126,186,205` oczekuje `/` i `?confirmed=1`, a `scripts/smoke.mjs:49-81` zakłada rejestrację → `/auth/confirm-email` i logowanie → `/`.
- Strona 500 jest już polska i ustawia nagłówki (`src/pages/500.astro:5-38`); `Banner` i `config-status` mają polskie treści, więc nie wymagają tłumaczenia poza ujednoliceniem komunikatu o braku konfiguracji Supabase.

## Desired End State

Anonimowy właściciel widzi polski, minimalny ekran startowy „Warsztatex” z jednym zdaniem o celu aplikacji i akcjami „Zaloguj się” / „Załóż konto”. Zalogowany widzi ten sam ekran z akcjami „Przejdź do panelu” / „Wyloguj się”, a wejście na `/auth/signin` lub `/auth/signup` przekierowuje go do `/dashboard`. Rejestracja i logowanie kończą się w panelu, wylogowanie wraca na ekran startowy, a `/auth/confirm-email` nie istnieje. Wszystkie ekrany, etykiety, walidacja i komunikaty błędów auth są po polsku; błędy Supabase są mapowane na konkretne polskie komunikaty, a techniczny szczegół pozostaje wyłącznie w logach. `npm test`, `npm run lint`, `npx astro check`, `npm run build` i smoke przechodzą, a README oraz AGENTS.md opisują nowy kontrakt.

### Key Discoveries:

- `Astro.locals.user` jest dostępny w każdym komponencie Astro i wystarcza do dwóch stanów ekranu startowego — nie potrzeba nowego stanu ani klientowego JavaScriptu (`src/middleware.ts:58-67`, `src/env.d.ts:1-9`).
- Każda odpowiedź middleware musi przejść przez `completeRequest`, inaczej redirect auth zgubi `X-Request-Id`, `Server-Timing` i wpis `http.request` (`src/middleware.ts:37-49`).
- Dodanie przekierowania zalogowanych z `/auth/*` koliduje z dotychczasowym błędem wylogowania, który redirectuje na `/auth/signin?error=...` (`src/pages/api/auth/signout.ts:24`) — zalogowany użytkownik zostałby natychmiast odbity do panelu i nie zobaczyłby błędu.
- Supabase `AuthError` niesie `code` i `message`; mapowanie po `code` z fallbackiem po komunikacie i ogólnym polskim komunikatem pokrywa zarówno znane kody, jak i błędy bez kodu (`src/lib/auth-routes.test.ts:136-143`).
- Smoke jest bezzależnościowy i porównuje `Location` po prefiksie (`scripts/smoke.mjs:87`), więc zmiana celu redirectu wymaga jawnej aktualizacji oczekiwań, a nie zmiany mechanizmu.
- Potwierdzanie e-maila jest wyłączone w lokalnej konfiguracji i zalecane do wyłączenia w chmurze; gałąź `data.session === null` w rejestracji jest dziś nieosiągalna i po usunięciu ekranu wymaga komunikatu na stronie logowania.

## What We're NOT Doing

- Nie zmieniamy schematu bazy, nie dodajemy migracji, tabel, RLS ani polityk.
- Nie dodajemy nowych zależności, bibliotek UI ani klientowego routingu.
- Nie zmieniamy adresów URL (`/dashboard`, `/auth/signin`, `/auth/signup` pozostają) ani nazw tras API.
- Nie implementujemy resetu hasła, potwierdzania e-maila, OAuth, ról ani współdzielenia kont.
- Nie budujemy landingu marketingowego ani sekcji „jak to działa”; ekran startowy pozostaje funkcjonalnym wejściem.
- Nie zmieniamy kosmicznego motywu wizualnego ani nie wprowadzamy jasnego motywu.
- Nie zmieniamy kontraktu observability, `wrangler.jsonc`, joba `deploy` ani konfiguracji Supabase.
- Nie tłumaczymy komunikatów technicznych w logach — logi zachowują oryginalny błąd Supabase bez PII.
- Nie usuwamy pozostałych nieużywanych komponentów startera poza `Topbar.astro` i `confirm-email.astro`, których dotyczy ta zmiana.

## Implementation Approach

Najpierw tłumaczymy i upraszczamy warstwę widoczną (Layout, ekran startowy, formularze, panel), żeby każdy kolejny krok był weryfikowalny w polskim interfejsie. Potem zmieniamy przepływ: middleware dostaje regułę auth, trasy API kierują do panelu, a martwy ekran potwierdzania znika wraz z gałęzią rejestracji. Następnie centralizujemy tłumaczenie błędów w czystym module `src/lib/auth-errors.ts` i podłączamy je do tras oraz panelu. Na końcu aktualizujemy smoke, dokumentację i uruchamiamy pełny zestaw weryfikacji, w tym smoke na lokalnym Supabase.

## Critical Implementation Details

- **Redirect auth w middleware** — użyj prefiksu `/auth/` i pomiń przekierowanie, gdy `context.locals.requestFailed` jest ustawione, tak jak przy trasach chronionych. Odpowiedź zwróć przez `completeRequest(context.redirect("/dashboard"), ...)`, żeby nie zgubić nagłówków i logu.
- **Błąd wylogowania a przekierowanie auth** — po dodaniu reguły auth zalogowany użytkownik z błędem `signOut()` nie może trafić na `/auth/signin`, bo middleware odeśle go do panelu i ukryje komunikat. Dla zalogowanego kieruj błąd na `/dashboard?error=...` i wyświetl go w panelu; dla anonimowego lub braku konfiguracji Supabase pozostaw `/auth/signin?error=...`.
- **Usunięcie confirm-email** — zmiana trasy rejestracji, parametru `?info=` i usunięcie pliku muszą znaleźć się w tej samej fazie; w przeciwnym razie rejestracja prowadzi do nieistniejącej strony.
- **Mapowanie błędów tylko dla UI** — `mapAuthError` tłumaczy komunikat przekazywany w `?error=`; `serializeError(error)` nadal trafia do logów z oryginalnym `errorMessage`, `errorCode` i `errorStatus`.
- **Parametry zapytań** — każdy komunikat koduj `encodeURIComponent`; strony odczytują go przez `URLSearchParams` i renderują jako tekst (Astro/React escapują HTML).

## Phase 1: Polski interfejs i ekran startowy

### Overview

Ta faza zamienia starterowy interfejs na polski produktowy ekran startowy i polskie ekrany konta. Po jej zakończeniu anonimowy użytkownik widzi minimalne wejście do aplikacji, zalogowany widzi skrót do panelu i wylogowanie, a wszystkie ekrany poza `/auth/confirm-email` (usuwanym w fazie 2) są po polsku z `lang="pl"`.

### Changes Required:

#### 1. Domyślny język i tytuł layoutu

**File**: `src/layouts/Layout.astro`

**Intent**: Oznaczyć całą aplikację jako polską i usunąć starterowy tytuł z domyślnego `<title>`.

**Contract**: `const { title = "Warsztatex", lang = "pl" } = Astro.props;` — istniejący prop `lang` pozostaje opcjonalny, więc strony mogą go nadpisać. Nie zmieniaj struktury HTML ani banera konfiguracji.

#### 2. Ekran startowy produktu

**File**: `src/components/Welcome.astro`

**Intent**: Zastąpić marketingowe hero i karty funkcji minimalnym, funkcjonalnym wejściem do aplikacji z dwoma stanami zależnymi od `Astro.locals.user`.

**Contract**: Komponent zachowuje tło `bg-cosmic`, orby i starfield, ale usuwa `Topbar`, karty funkcji i całą angielską treść. Renderuje wyśrodkowany blok z nagłówkiem `Warsztatex`, jednym zdaniem „Historia usług Twojego warsztatu — zapisana i zawsze pod ręką.” oraz akcjami:

- anonimowy: link `/auth/signin` z tekstem „Zaloguj się” (akcent) i link `/auth/signup` z tekstem „Załóż konto”;
- zalogowany: link `/dashboard` z tekstem „Przejdź do panelu” (akcent) i formularz `POST /api/auth/signout` z przyciskiem „Wyloguj się”.

Nie wyświetlaj e-maila użytkownika ani akcji logowania/rejestracji dla zalogowanego.

#### 3. Usunięcie Topbara

**File**: `src/components/Topbar.astro`

**Intent**: Usunąć komponent, który po przepisaniu ekranu startowego nie ma żadnego użycia i zawiera angielskie teksty.

**Contract**: Usuń plik. Po zmianie `rg "Topbar" src` (lub odpowiednik wyszukiwania w używanych narzędziach) nie zwraca żadnego trafienia.

#### 4. Strony logowania i rejestracji

**Files**: `src/pages/auth/signin.astro`, `src/pages/auth/signup.astro`

**Intent**: Przetłumaczyć nagłówki, tytuły i linki przełączania między ekranami.

**Contract**:

- `/auth/signin`: `<Layout title="Zaloguj się — Warsztatex">`, nagłówek „Zaloguj się”, tekst „Nie masz konta?” i link „Załóż konto”.
- `/auth/signup`: `<Layout title="Załóż konto — Warsztatex">`, nagłówek „Załóż konto”, tekst „Masz już konto?” i link „Zaloguj się”.

Zachowaj istniejące przekazywanie `?error=` do formularzy React.

#### 5. Formularz logowania

**File**: `src/components/auth/SignInForm.tsx`

**Intent**: Przetłumaczyć etykiety, placeholdery, walidację i stany przycisku, nie zmieniając logiki ani kontraktu pól.

**Contract**: Etykiety „E-mail” i „Hasło”; placeholdery „twoj@email.pl” i „Twoje hasło”; komunikaty walidacji „Adres e-mail jest wymagany”, „Podaj poprawny adres e-mail”, „Hasło jest wymagane”; przycisk „Zaloguj się” ze stanem „Logowanie...”. `name` pól pozostają `email` i `password`, akcja pozostaje `POST /api/auth/signin`.

#### 6. Formularz rejestracji

**File**: `src/components/auth/SignUpForm.tsx`

**Intent**: Przetłumaczyć etykiety, placeholdery, walidację i stany przycisku oraz uprościć dynamiczny licznik znaków do statycznej wskazówki po polsku.

**Contract**: Etykiety „E-mail”, „Hasło”, „Potwierdź hasło”; placeholdery „twoj@email.pl”, „Min. 6 znaków”, „Wpisz hasło ponownie”; komunikaty „Adres e-mail jest wymagany”, „Podaj poprawny adres e-mail”, „Hasło jest wymagane”, „Hasło musi mieć co najmniej 6 znaków”, „Potwierdź hasło”, „Hasła nie są identyczne”; wskazówka pod hasłem „Hasło musi mieć co najmniej 6 znaków” (statyczna, bez odmiany liczby znaków); przycisk „Załóż konto” ze stanem „Tworzenie konta...”. `MIN_PASSWORD_LENGTH = 6` pozostaje, `name` pól bez zmian.

#### 7. Przełącznik widoczności hasła

**File**: `src/components/auth/PasswordToggle.tsx`

**Intent**: Przetłumaczyć dostępną nazwę przycisku dla czytników ekranu.

**Contract**: `aria-label` przyjmuje „Pokaż hasło” albo „Ukryj hasło” zależnie od `visible`. Ikony i logika bez zmian.

#### 8. Panel

**File**: `src/pages/dashboard.astro`

**Intent**: Przetłumaczyć jedyny widoczny ekran po zalogowaniu i pozostawić go minimalnym placeholderem do czasu S-02.

**Contract**: `<Layout title="Panel — Warsztatex">`, nagłówek „Panel”, powitanie „Witaj, {user?.email}”, zdanie „Ta strona jest dostępna tylko dla zalogowanych użytkowników.” i przycisk „Wyloguj się” w formularzu `POST /api/auth/signout`. Nie dodawaj listy przyszłych funkcji ani nawigacji.

#### 9. Sprawdzenie strony 500

**File**: `src/pages/500.astro`

**Intent**: Potwierdzić, że strona błędu jest już polska i korzysta z domyślnego `lang="pl"` bez zmiany zachowania.

**Contract**: Tytuł „Błąd serwera”, polskie komunikaty i link „Wróć na stronę główną” pozostają; nie zmieniaj ustawiania `X-Request-Id` i `Server-Timing`.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Unit tests pass: `npm test`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- Anonymous `/` shows the Polish minimal start screen with „Zaloguj się” and „Załóż konto”, without marketing cards
- Logged-in `/` shows „Przejdź do panelu” and „Wyloguj się”, without auth CTAs or e-mail
- Sign-in/sign-up pages, validation messages, password toggle and panel are in Polish
- Page titles and `<html lang="pl">` are present on all translated screens

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation that the Polish UI and both start-screen states are correct before proceeding to the next phase.

---

## Phase 2: Pętla logowania i przekierowania

### Overview

Ta faza domyka przepływ konta: zalogowany nie widzi ekranów auth, logowanie i rejestracja kończą się w panelu, a martwy ekran potwierdzania e-maila znika wraz z gałęzią rejestracji. Po jej zakończeniu pełna pętla „rejestracja → panel → wylogowanie → logowanie → panel” działa bez martwych tras.

### Changes Required:

#### 1. Reguła ekranów auth w middleware

**File**: `src/middleware.ts`

**Intent**: Przekierować zalogowanego użytkownika z ekranów auth do panelu, zachowując observability i obsługę błędu renderowania.

**Contract**: Dodaj stałą `AUTH_ROUTE_PREFIX = "/auth/"`. Po rozwiązaniu użytkownika i utworzeniu loggera, ale przed sprawdzeniem `PROTECTED_ROUTES`, jeśli `path.startsWith(AUTH_ROUTE_PREFIX)` i `context.locals.user` istnieje i `!context.locals.requestFailed`, zwróć `completeRequest(context.redirect("/dashboard"), { logger, requestId, method, path, startedAt })`. Nie zmieniaj zachowania `PROTECTED_ROUTES`, `requestId`/`requestStartedAt` ani `createClient`.

#### 2. Redirect po logowaniu

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Odesłać zalogowanego właściciela prosto do panelu, zgodnie z roadmapą S-01.

**Contract**: Sukces `signInWithPassword` przekierowuje do `/dashboard` zamiast `/`. Ścieżka błędu i brak klienta Supabase pozostają bez zmian w tej fazie (komunikaty w fazie 3).

#### 3. Redirect po rejestracji i usunięcie potwierdzania e-maila

**File**: `src/pages/api/auth/signup.ts`

**Intent**: Zakończyć rejestrację w panelu, gdy sesja istnieje, i obsłużyć niespotykaną konfigurację z włączonym potwierdzaniem e-maila bez martwego ekranu.

**Contract**: Sukces `signUp` przekierowuje do `/dashboard`, gdy `data.session` istnieje, a w przeciwnym razie do `/auth/signin?info=confirm-email`. Usuń przekierowanie do `/auth/confirm-email` i parametr `?confirmed=1`.

#### 4. Komunikat po rejestracji bez sesji

**File**: `src/pages/auth/signin.astro`

**Intent**: Pokazać polski komunikat, gdy konto wymaga potwierdzenia e-maila, bez osobnego ekranu potwierdzenia.

**Contract**: Odczytaj `info` z `Astro.url.searchParams`; dla `info=confirm-email` wyrenderuj nad formularzem neutralny komunikat „Konto zostało utworzone. Sprawdź e-mail, aby je potwierdzić, i zaloguj się.”. Nieznane wartości ignoruj. Komunikat nie zastępuje `?error=`.

#### 5. Usunięcie ekranu potwierdzania e-maila

**File**: `src/pages/auth/confirm-email.astro`

**Intent**: Usunąć ekran, którego nie obsługuje produkt i którego nie da się osiągnąć przy wyłączonym potwierdzaniu e-maila.

**Contract**: Usuń plik. Po zmianie `GET /auth/confirm-email` zwraca 404, a żadna trasa w `src/` nie odwołuje się do `/auth/confirm-email`.

#### 6. Testy middleware

**File**: `src/middleware.test.ts`

**Intent**: Udowodnić, że przekierowanie auth działa, nie koliduje z trasami chronionymi i zachowuje nagłówki oraz logi.

**Contract**: Dodaj przypadki:

- zalogowany `GET /auth/signin` → 302 `/dashboard`, `next` niewołane, `X-Request-Id` i `Server-Timing` obecne, log `http.request` z `status: 302`;
- zalogowany `GET /auth/signup` → 302 `/dashboard`;
- anonimowy `GET /auth/signin` → `next` wołane, odpowiedź 200;
- `locals.requestFailed = true` na `/auth/signin` → brak przekierowania i render strony błędu.

Zachowaj istniejące testy tras chronionych i brak danych wrażliwych w logach.

#### 7. Testy tras auth

**File**: `src/lib/auth-routes.test.ts`

**Intent**: Zaktualizować oczekiwane cele przekierowań po zmianie przepływu.

**Contract**: Signin sukces → `/dashboard`; signup z sesją → `/dashboard`; signup bez sesji → `/auth/signin?info=confirm-email`. Usuń asercje `?confirmed=1` i `/auth/confirm-email`. Pozostałe asercje logów (`operation.completed`, `auth.failed`, `auth.unavailable`) i brak danych wrażliwych pozostają.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- Sign-up with confirmations off lands on `/dashboard`; sign-out returns to `/`
- Sign-in lands on `/dashboard`; authenticated `/auth/signin` and `/auth/signup` redirect to `/dashboard` with observability headers
- `/auth/confirm-email` returns 404 and there is no redirect loop between `/auth/*` and `/dashboard`

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation that the full account loop and redirects work before proceeding to the next phase.

---

## Phase 3: Polskie komunikaty błędów

### Overview

Ta faza usuwa angielskie komunikaty Supabase z interfejsu: znane błędy dostają konkretne polskie teksty, nieznane — bezpieczny polski fallback, a techniczny szczegół pozostaje w logach. Naprawia też widoczność błędu wylogowania po dodaniu przekierowania auth i zastępuje domyślną angielską stronę 404 polską stroną aplikacji.

### Changes Required:

#### 1. Moduł tłumaczenia błędów auth

**File**: `src/lib/auth-errors.ts` (nowy)

**Intent**: Zebrać w jednym, czystym module mapowanie błędów Supabase na polskie komunikaty i współdzielony komunikat braku konfiguracji, bez importów Astro i bez zależności od środowiska.

**Contract**: Eksportuje:

- `AUTH_NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone."`;
- `AUTH_ERROR_FALLBACK = "Nie udało się wykonać operacji. Spróbuj ponownie."`;
- `mapAuthError(error: unknown): string` — najpierw mapuje `code`, potem znane fragmenty `message`, a na końcu zwraca `AUTH_ERROR_FALLBACK`.

Mapa kodów: `invalid_credentials` / `invalid_grant` → „Nieprawidłowy adres e-mail lub hasło.”; `email_not_confirmed` → „Potwierdź adres e-mail, aby się zalogować.”; `user_already_exists` / `email_exists` → „Konto z tym adresem e-mail już istnieje.”; `weak_password` → „Hasło jest zbyt słabe. Użyj co najmniej 6 znaków.”; `over_request_rate_limit` / `over_email_send_rate_limit` → „Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.”; `signup_disabled` → „Rejestracja nowych kont jest wyłączona.”; `email_address_invalid` → „Adres e-mail jest nieprawidłowy.”; `validation_failed` → „Nieprawidłowe dane formularza.”; `session_expired` / `session_not_found` → „Sesja wygasła. Zaloguj się ponownie.”. Fallback po komunikacie rozpoznaje m.in. `Invalid login credentials`, `Email not confirmed`, `User already registered` i `Password should be at least`.

#### 2. Trasa logowania

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Pokazać użytkownikowi polski komunikat zamiast angielskiego tekstu Supabase.

**Contract**: Brak klienta Supabase przekierowuje z `AUTH_NOT_CONFIGURED_MESSAGE`; błąd `signInWithPassword` przekierowuje z `mapAuthError(error)`. Oba nadal przez `encodeURIComponent`. Log `auth.failed` zachowuje `serializeError(error)` bez zmian.

#### 3. Trasa rejestracji

**File**: `src/pages/api/auth/signup.ts`

**Intent**: Analogicznie przetłumaczyć błędy rejestracji i braku konfiguracji.

**Contract**: Brak klienta → `AUTH_NOT_CONFIGURED_MESSAGE`; błąd `signUp` → `mapAuthError(error)`; redirecty pozostają `/auth/signup?error=...`. Log `auth.failed` bez zmian.

#### 4. Wylogowanie i widoczność błędu

**Files**: `src/pages/api/auth/signout.ts`, `src/pages/dashboard.astro`

**Intent**: Naprawić kolizję błędu wylogowania z przekierowaniem auth: zalogowany użytkownik musi zobaczyć polski komunikat, a nie zostać odbitym do panelu bez wyjaśnienia.

**Contract**: W `signout.ts` brak klienta → `/auth/signin?error=<AUTH_NOT_CONFIGURED_MESSAGE>`; błąd `signOut()` i `context.locals.user` → `/dashboard?error=<mapAuthError(error)>`; błąd bez użytkownika → `/auth/signin?error=<mapAuthError(error)>`; sukces nadal → `/`. W `dashboard.astro` odczytaj `error` z `Astro.url.searchParams` i wyrenderuj polski alert błędu nad przyciskiem wylogowania (czerwona ramka/tło spójne z `ServerError`). Nie renderuj surowego HTML.

#### 5. Współdzielony komunikat konfiguracji

**File**: `src/lib/config-status.ts`

**Intent**: Usunąć duplikację komunikatu o braku Supabase i utrzymać spójność banera oraz błędów auth.

**Contract**: Zaimportuj `AUTH_NOT_CONFIGURED_MESSAGE` z `@/lib/auth-errors` i użyj go w `message` wpisu Supabase. `docsUrl`, `docsLabel` i logika `missingConfigs` bez zmian.

#### 6. Polska strona 404

**File**: `src/pages/404.astro` (nowy)

**Intent**: Zastąpić domyślną angielską stronę 404 Astro polską stroną w motywie aplikacji.

**Contract**: Nowy `src/pages/404.astro` renderuje `Layout` z tytułem „Nie znaleziono strony — Warsztatex”, nagłówkiem „Nie znaleziono strony”, zdaniem „Ta strona nie istnieje lub została przeniesiona.” i linkiem „Wróć na stronę główną” do `/`. Zachowaj kosmiczny styl (tło `bg-cosmic`, karta). Astro ma zwracać status 404; nie zmieniaj `500.astro` ani middleware. Nagłówki `X-Request-Id`/`Server-Timing` zapewnia middleware.

#### 7. Testy mapowania i tras

**Files**: `src/lib/auth-errors.test.ts` (nowy), `src/lib/auth-routes.test.ts`

**Intent**: Zabezpieczyć mapowanie wszystkich znanych kodów, fallback i nowe cele przekierowań błędów.

**Contract**: `auth-errors.test.ts` pokrywa każdy kod z mapy, fallback po komunikacie, nieznany błąd → `AUTH_ERROR_FALLBACK` oraz stałą `AUTH_NOT_CONFIGURED_MESSAGE`. W `auth-routes.test.ts` asercje `Location` dla błędów używają polskich komunikatów (np. literał „Nieprawidłowy adres e-mail lub hasło.”), a nowe przypadki pokrywają signout: zalogowany + błąd → `/dashboard?error=...`, anonimowy + błąd → `/auth/signin?error=...`. Testy nadal sprawdzają, że logi zawierają oryginalny `errorMessage` i nie zawierają e-maila, hasła ani tokenu.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- Wrong password shows „Nieprawidłowy adres e-mail lub hasło.”
- Sign-up with an existing e-mail shows „Konto z tym adresem e-mail już istnieje.”
- Sign-out failure shows a Polish error on the panel, and missing Supabase configuration shows a Polish message on sign-in/sign-up
- A non-existent route returns 404 with the Polish 404 page and Polish title

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation that Polish error messages and sign-out failure visibility are correct before proceeding to the final phase.

---

## Phase 4: Smoke, dokumentacja i weryfikacja

### Overview

Ta faza aktualizuje bezzależnościowy smoke do nowego przepływu, dokumentuje stan po S-01 i uruchamia pełną weryfikację lokalną oraz w kolejności CI. Po jej zakończeniu zmiana jest gotowa do przeglądu implementacji.

### Changes Required:

#### 1. Smoke test przepływu

**File**: `scripts/smoke.mjs`

**Intent**: Udowodnić na działającej aplikacji, że nowa pętla konta, przekierowania auth i usunięcie confirm-email działają razem z nagłówkami observability.

**Contract**: Zaktualizuj kroki:

- „signup creates account” → 302 `/dashboard` (lokalne Supabase ma wyłączone potwierdzanie e-maila);
- dodaj po rejestracji: zalogowany `GET /` → 200 z nagłówkami, zalogowany `GET /auth/signin` → 302 `/dashboard`, zalogowany `GET /auth/signup` → 302 `/dashboard`;
- „signin accepts correct password” → 302 `/dashboard`;
- po wylogowaniu dodaj `GET /auth/confirm-email` → 404;
- dodaj `GET /nie-ma-takiej-strony` → 404 z polską treścią (np. „Nie znaleziono strony”);
- zachowaj istniejące kroki i asercje nagłówków (`X-Request-Id`, `Server-Timing`) oraz zerową liczbę zależności.

#### 2. README

**File**: `README.md`

**Intent**: Opisać rzeczywisty stan po S-01 zamiast starterowego, aby człowiek i agent nie opierali się na nieaktualnych ekranach i trasach.

**Contract**: W statusie „Zaimplementowane” dodaj polski interfejs i ekran startowy produktu, redirecty auth i usunięcie potwierdzania e-maila; usuń akapit „Strona główna i `/dashboard` to widoki startowe startera…”. W tabeli uwierzytelniania usuń `/auth/confirm-email`, zmień opis sukcesu rejestracji na `/dashboard` (lub `/auth/signin?info=confirm-email`, gdy brak sesji) i opisz, że middleware przekierowuje zalogowanych z `/auth/*` do panelu. W strukturze projektu usuń `confirm-email`, w sekcji testów dopisz `src/lib/auth-errors.test.ts` i nowe kroki smoke, a w instrukcji konfiguracji podkreśl, że aplikacja nie obsługuje potwierdzania e-maila, więc `enable_confirmations` musi być wyłączone.

#### 3. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Dopisać regułę kontraktu auth, której przyszły agent nie wywnioskuje z listy tras.

**Contract**: W sekcji o middleware/protected routes dopisz, że middleware przekierowuje zalogowanych z `/auth/*` do `/dashboard`, a nowe ekrany auth lub trasy chronione wymagają świadomej aktualizacji odpowiedniej listy/reguły. Nie zmieniaj pozostałych reguł.

#### 4. Weryfikacja końcowa

**Files**: brak zmian — uruchomienie zestawu kontroli.

**Intent**: Potwierdzić, że zmiana spełnia kryteria S-01 na poziomie kodu, builda i rzeczywistego przepływu HTTP.

**Contract**: Uruchom po kolei `npx astro sync`, `npm run lint`, `npm test`, `npx astro check`, `npm run build` oraz smoke na lokalnym Supabase (zgodnie z lekcją projektu użyj WSL Docker, jeśli Docker nie działa bezpośrednio na Windows). Sprawdź, że w `src/` i dokumentacji nie pozostały odwołania do trasy `/auth/confirm-email`; dozwolone są parametr `?info=confirm-email` oraz asercja 404 w `scripts/smoke.mjs`.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Unit tests pass: `npm test`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`
- Smoke passes: `BASE_URL=http://localhost:4321 npm run smoke`
- No stale references: `git grep -n "/auth/confirm-email" -- src README.md AGENTS.md` returns no matches

#### Manual Verification:

- README and AGENTS.md accurately describe the Polish start screen, redirects and removed confirm-email
- Full UX walkthrough on preview passes: Polish start, sign-up → dashboard, sign-out → start, sign-in → dashboard, auth redirects, Polish error messages and Polish 404 page

**Implementation Note**: After completing this phase and all automated verification passes, pause here for human acceptance of the documentation and final walkthrough before treating the change as ready for implementation review.

---

## Testing Strategy

### Unit Tests:

- `src/middleware.test.ts`: przekierowanie zalogowanego z `/auth/signin` i `/auth/signup`, brak przekierowania anonimowego, zachowanie nagłówków i logów, ochrona `requestFailed`, istniejące testy tras chronionych.
- `src/lib/auth-routes.test.ts`: nowe cele redirectów signin/signup, fallback `?info=confirm-email`, polskie komunikaty błędów, błąd wylogowania na panelu vs stronie logowania, brak PII w logach.
- `src/lib/auth-errors.test.ts`: komplet mapy kodów, fallback po komunikacie, nieznany błąd, stała braku konfiguracji.

### Integration Tests:

- `npm run smoke` na zbudowanej aplikacji z lokalnym Supabase: anonimowy start, ochrona panelu, rejestracja → panel, zalogowany start i redirecty auth, błędne i poprawne logowanie, wylogowanie, 404 dla confirm-email.
- CI job `smoke` uruchamia ten sam skrypt po buildzie i nie wymaga zmian w `.github/workflows/ci.yml`.

### Manual Testing Steps:

1. Uruchom `npm run dev` i otwórz `/`: sprawdź polski minimalny ekran, brak kart marketingowych i działające linki auth.
2. Zarejestruj konto przy wyłączonym potwierdzaniu e-maila: sprawdź przejście do `/dashboard`, polski panel i przycisk wylogowania.
3. Wyloguj się: wróć na `/`, sprawdź anonimowy stan; następnie otwórz `/auth/signin` i `/auth/signup` — powinny działać dla anonimowego.
4. Zaloguj się: sprawdź `/dashboard`; będąc zalogowanym otwórz `/auth/signin`, `/auth/signup` i `/` — pierwsze dwa przekierowują do panelu, a `/` pokazuje „Przejdź do panelu”.
5. Wpisz błędne hasło i sprawdź polski komunikat; zarejestruj ponownie ten sam e-mail i sprawdź polski komunikat o istniejącym koncie.
6. Otwórz `/dashboard?error=test` będąc zalogowanym i sprawdź widoczny polski alert błędu; otwórz `/auth/confirm-email` i potwierdź 404.
7. Uruchom bez `SUPABASE_URL`/`SUPABASE_KEY`: sprawdź baner po polsku i polski komunikat po próbie logowania.
8. Uruchom `npm run lint`, `npm test`, `npx astro sync && npx astro check`, `npm run build` i smoke; potwierdź nagłówki `X-Request-Id` i `Server-Timing` na nowych redirectach.

## Performance Considerations

- Zmiana nie dodaje zależności runtime ani zapytań do bazy; middleware dokłada jedno porównanie prefiksu ścieżki.
- `mapAuthError` to mapa w pamięci i kilka porównań stringów — pomijalny koszt przy żądaniu auth.
- Usunięcie `confirm-email.astro` i `Topbar.astro` zmniejsza powierzchnię SSR i bundle.
- Ekran startowy pozostaje w pełni serwerowy (bez nowych wysp React), więc nie zwiększa JS po stronie klienta.

## Migration Notes

- Brak migracji bazy danych, zmian schematu, sekretów i bindingów Cloudflare.
- Adresy `/dashboard`, `/auth/signin`, `/auth/signup` i `/api/auth/*` pozostają bez zmian; usuwany jest wyłącznie `/auth/confirm-email`.
- Produkt zakłada wyłączone potwierdzanie e-maila (`supabase/config.toml:209`; README instruuje to samo dla chmury). Jeśli konfiguracja zostanie kiedykolwiek włączona, rejestracja bez sesji kończy się komunikatem na stronie logowania, a nie osobnym ekranem.
- Rollback to odwrócenie commita; brak danych do migracji. Ewentualne zewnętrzne linki do `/auth/confirm-email` nie występują w repozytorium.

## References

- PRD: `context/foundation/prd.md` — FR-001/FR-002 (`:65-68`), Access Control (`:116-122`), NFR o polskim interfejsie (`:100-106`).
- Roadmapa: `context/foundation/roadmap.md` — S-01 (`:46`, `:96-106`) i ryzyko ekranu startowego.
- Obecny przepływ: `src/middleware.ts:12,51-84`, `src/pages/api/auth/signin.ts:19-26`, `signup.ts:19-26`, `signout.ts:20-27`.
- UI startera: `src/layouts/Layout.astro:11`, `src/components/Welcome.astro:21-112`, `src/components/Topbar.astro:6-32`, `src/pages/auth/signin.astro`, `signup.astro`, `src/components/auth/*`, `src/pages/dashboard.astro:7-24`.
- Potwierdzanie e-maila: `src/pages/auth/confirm-email.astro:4-18`, `supabase/config.toml:202-213`, `README.md:116,127`.
- Testy i smoke: `src/middleware.test.ts:61-139`, `src/lib/auth-routes.test.ts:116-282`, `scripts/smoke.mjs:42-103`.
- Wzorce projektu: `context/foundation/lessons.md` (praca solo, bezpośrednie commity na `master`; mechaniczne weryfikacje wykonuje agent; WSL Docker do testów).
- Poprzedni plan observability: `context/archive/2026-12-14-observability-baseline/plan.md` — kontrakt `completeRequest`, `withOperation` i brak PII w logach.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Polski interfejs i ekran startowy

#### Automated

- [x] 1.1 Lint passes: `npm run lint` — 8c45b5a
- [x] 1.2 Unit tests pass: `npm test` — 8c45b5a
- [x] 1.3 Typecheck passes: `npx astro sync && npx astro check` — 8c45b5a
- [x] 1.4 Build passes: `npm run build` — 8c45b5a

#### Manual

- [x] 1.5 Anonymous `/` shows the Polish minimal start screen with „Zaloguj się” and „Załóż konto”, without marketing cards — 8c45b5a
- [x] 1.6 Logged-in `/` shows „Przejdź do panelu” and „Wyloguj się”, without auth CTAs or e-mail — 8c45b5a
- [x] 1.7 Sign-in/sign-up pages, validation messages, password toggle and panel are in Polish — 8c45b5a
- [x] 1.8 Page titles and `<html lang="pl">` are present on all translated screens — 8c45b5a

### Phase 2: Pętla logowania i przekierowania

#### Automated

- [x] 2.1 Unit tests pass: `npm test` — bbb2f84
- [x] 2.2 Lint passes: `npm run lint` — bbb2f84
- [x] 2.3 Typecheck passes: `npx astro sync && npx astro check` — bbb2f84
- [x] 2.4 Build passes: `npm run build` — bbb2f84

#### Manual

- [x] 2.5 Sign-up with confirmations off lands on `/dashboard`; sign-out returns to `/` — bbb2f84
- [x] 2.6 Sign-in lands on `/dashboard`; authenticated `/auth/signin` and `/auth/signup` redirect to `/dashboard` with observability headers — bbb2f84
- [x] 2.7 `/auth/confirm-email` returns 404 and there is no redirect loop between `/auth/*` and `/dashboard` — bbb2f84

### Phase 3: Polskie komunikaty błędów

#### Automated

- [x] 3.1 Unit tests pass: `npm test` — 035ac79
- [x] 3.2 Lint passes: `npm run lint` — 035ac79
- [x] 3.3 Typecheck passes: `npx astro sync && npx astro check` — 035ac79
- [x] 3.4 Build passes: `npm run build` — 035ac79

#### Manual

- [x] 3.5 Wrong password shows „Nieprawidłowy adres e-mail lub hasło.” — 035ac79
- [x] 3.6 Sign-up with an existing e-mail shows „Konto z tym adresem e-mail już istnieje.” — 035ac79
- [x] 3.7 Sign-out failure shows a Polish error on the panel, and missing Supabase configuration shows a Polish message on sign-in/sign-up — 035ac79
- [x] 3.8 A non-existent route returns 404 with the Polish 404 page and Polish title — 035ac79

### Phase 4: Smoke, dokumentacja i weryfikacja

#### Automated

- [x] 4.1 Lint passes: `npm run lint` — cd1de29
- [x] 4.2 Unit tests pass: `npm test` — cd1de29
- [x] 4.3 Typecheck passes: `npx astro sync && npx astro check` — cd1de29
- [x] 4.4 Build passes: `npm run build` — cd1de29
- [x] 4.5 Smoke passes: `BASE_URL=http://localhost:4321 npm run smoke` — cd1de29
- [x] 4.6 No stale references: `git grep -n "/auth/confirm-email" -- src README.md AGENTS.md` returns no matches — cd1de29

#### Manual

- [x] 4.7 README and AGENTS.md accurately describe the Polish start screen, redirects and removed confirm-email — cd1de29
- [x] 4.8 Full UX walkthrough on preview passes: Polish start, sign-up → dashboard, sign-out → start, sign-in → dashboard, auth redirects, Polish error messages and Polish 404 page — cd1de29
