# Minimalna instrumentacja błędów i czasu (F-02) — plan implementacji

## Overview

F-02 z roadmapy dostarcza minimalny fundament obserwowalności na darmowych planach: każde żądanie SSR dostaje identyfikator, czas wykonania i ustrukturyzowany log, operacje serwerowe mają wspólny kontrakt pomiaru z budżetem czasu, a nieoczekiwany błąd kończy się polską stroną 500 z identyfikatorem zamiast cichej porażki. Plan nie implementuje wyszukiwania AI ani speech-to-text — przygotowuje mechanizm, którego S-04 użyje dla operacji AI z budżetem 10 s.

## Current State Analysis

- `wrangler.jsonc:12-14` ma włączone `observability.enabled`, więc Cloudflare Workers Logs zbierają logi, ale aplikacja nie emituje żadnego `console.*` poza skryptami w `scripts/`.
- `src/middleware.ts:6-25` rozwiązuje użytkownika i chroni `/dashboard`; nie mierzy czasu, nie nadaje identyfikatora żądania i nie przechwytuje błędów.
- `src/pages/api/auth/signin.ts:4-19` i `src/pages/api/auth/signup.ts:4-19` przekierowują z `?error=`, ale nie logują błędów Supabase; `src/pages/api/auth/signout.ts:4-10` ignoruje wynik `signOut()` — to cichy błąd wbrew guardrailowi PRD.
- Brak `src/pages/500.astro`, brak nagłówków `X-Request-Id` i `Server-Timing`; `src/layouts/Layout.astro:14` ma na stałe `lang="en"`.
- `package.json:5-17` nie ma skryptu testowego ani Vitest; `eslint.config.js:25` ustawia `no-console: warn`, a `:73-78` wyłącza tę regułę tylko dla `scripts/**/*.mjs`.
- `src/env.d.ts:1-5` definiuje w `App.Locals` wyłącznie `user`.
- `scripts/smoke.mjs:23-36` zwraca tylko status i `Location`, więc nie weryfikuje nagłówków odpowiedzi; `.github/workflows/ci.yml:10-25` uruchamia lint, `astro check` i build, ale nie testy JS.
- PRD wymaga polskiego interfejsu, braku cichych błędów i odpowiedzi AI w ≤ 10 s (`context/foundation/prd.md:40-45,100-106`); roadmapa nazywa F-02 warunkiem S-04 (`context/foundation/roadmap.md:81-92`).
- Cloudflare Workers Logs na Free: 0,5 GB/dzień i 7 dni retencji; `console.*` jest indeksowane, a invocation log zawiera `$metadata.requestId`, `$workers.cpuTimeMs` i `$workers.wallTimeMs`. Logpush i Tail Workers są płatne, `wrangler tail` pokazuje tylko ruch na żywo.
- Astro 7: `await next()` rzuca wyjątki, middleware może je przechwycić i zwrócić `Response`; `src/pages/500.astro` dostaje prop `error` i `Astro.locals`. Nie ma `context.response` ani wbudowanego request ID/`Server-Timing`. Przy renderowaniu 500 middleware uruchamia się ponownie, więc `requestId` i czas startu muszą być zachowane w `locals`.
- Cookies Supabase są dołączane przez Astro po powrocie z middleware, także do redirectów, więc klonowanie odpowiedzi w celu dodania nagłówków nie gubi sesji.

## Desired End State

Każde żądanie SSR emituje jednolinijkowy JSON do Workers Logs z polami `requestId`, `method`, `path`, `status`, `durationMs`, `outcome`, opcjonalnie `userId` i `cfRay`, a odpowiedź zawiera `X-Request-Id` oraz `Server-Timing: app;dur=...`. Operacje auth są mierzone przez `withOperation` i logują błędy bez danych wrażliwych. Nieoczekiwany błąd renderuje polską stronę 500 z identyfikatorem żądania i bez szczegółów technicznych. `npm test` pokrywa logger, redakcję, timer i trasy auth; smoke weryfikuje nagłówki; CI uruchamia testy; README i AGENTS.md opisują nowy kontrakt.

### Key Discoveries:

- `wrangler.jsonc:12-14` już włącza Workers Logs — nie trzeba dodawać bindingu ani płatnego planu.
- Workers Logs na Free ma twardy limit 0,5 GB/dzień i retencję 7 dni; logi muszą być zwięzłe i bez ciał żądań.
- `src/pages/api/auth/signout.ts:6-8` po cichu ignoruje błąd `signOut()` — wymaga jawnego logowania i komunikatu dla użytkownika.
- Astro 7 nie udostępnia `context.response`; nagłówki ustawia się na `Response` zwróconym z `next()` albo przez `Astro.response.headers` w stronie.
- `src/pages/500.astro` jest obsługiwany w SSR i dostaje `error` oraz `Astro.locals`; middleware uruchamia się ponownie przy błędzie, więc `locals` trzeba wypełniać idempotentnie (`??=`).
- `@supabase/ssr` oczekuje nagłówków cache z `setAll`, ale obecny `src/lib/supabase.ts:15-19` je pomija; poprawka wymaga API, którego Astro 7 nie ma w middleware — pozostaje poza zakresem F-02 i jest odnotowana jako ryzyko.
- Vitest nie jest zainstalowany; testy tras auth mogą mockować `@/lib/supabase`, a testy modułu observability nie potrzebują Astro.

## What We're NOT Doing

- Nie dodajemy zewnętrznego serwisu logowania, Logpush, Tail Workers ani Workers Analytics Engine — zostajemy przy Workers Logs na Free.
- Nie logujemy ciał żądań, query stringów, e-maili, cookies, tokenów, haseł, IP ani User-Agenta.
- Nie tłumaczymy całego interfejsu auth na polski ani nie zmieniamy komunikatów Supabase — to zakres S-01; poza nową stroną 500 i komunikatem błędu signout.
- Nie implementujemy AI, speech-to-text ani operacji `ai.search` — S-04 podłączy je do `withOperation` z budżetem 10 s.
- Nie dodajemy trwałego magazynu błędów, panelu diagnostycznego, alertów ani dashboardu SLO.
- Nie tworzymy strony 404 ani nie zmieniamy domyślnej obsługi 404.
- Nie zmieniamy `src/lib/supabase.ts`, obsługi cookies sesji ani polityki cache Supabase.
- Nie dodajemy migracji, tabel, RLS ani nowych sekretów/bindingów Cloudflare.
- Nie zmieniamy `observability` w `wrangler.jsonc` ani joba `deploy`.
- Nie dodajemy klientowego trackingu błędów, React error boundary ani telemetrii przeglądarki.
- Nie dodajemy `Cache-Control` ani innych nagłówków bezpieczeństwa poza `X-Request-Id` i `Server-Timing`.

## Implementation Approach

Cała logika obserwowalności żyje w jednym czystym module `src/lib/observability.ts`, który nie importuje Astro. Middleware jest cienką warstwą: tworzy kontekst żądania, mierzy czas, przechwytuje wyjątki, finalizuje nagłówki i loguje wynik. Trasy auth używają `withOperation`, dzięki czemu kontrakt operacji jest sprawdzony na realnym kodzie, zanim S-04 podłączy AI. Strona 500 korzysta z `Astro.locals` i ustawia nagłówki w `Astro.response`. Testy jednostkowe pokrywają moduł i trasy auth przez Vitest, a smoke w CI weryfikuje nagłówki na zbudowanej aplikacji.

## Critical Implementation Details

- **Brak `context.response` w Astro 7** — nagłówki dodawaj, klonując `Response` zwrócony z `next()` (`new Headers(response.headers)` + nowy `Response`) albo ustawiaj `Astro.response.headers` w `500.astro`. Nie odwołuj się do `context.response`.
- **Podwójne uruchomienie middleware przy 500** — `requestId` i `requestStartedAt` ustawiaj przez `??=`, nie nadpisuj ich w drugim przebiegu. Zaakceptuj dwa wpisy logu dla jednego żądania: `http.request.failed` z pierwszego przebiegu i `http.request` ze statusem 500 z renderu strony błędu.
- **Klonowanie odpowiedzi** — zachowaj `status` i `statusText`; dla statusów 204 i 304 użyj `null` jako body, inaczej konstruktor `Response` rzuci wyjątek. Zachowaj inne metryki `Server-Timing`, a istniejącą metrykę `app` zastąp nowym pomiarem.
- **Cookies sesji** — nie przenoś ich ręcznie; Astro dołącza cookies z `context.cookies` po powrocie z middleware, także do nowego `Response` i redirectów. Nie zmieniaj `createClient` ani `setAll`.
- **Workers Logs na Free** — 0,5 GB/dzień i 7 dni retencji. Loguj jeden zwięzły wpis na żądanie plus wpisy operacji; nie loguj ciał ani nagłówków. Po przekroczeniu limitu Cloudflare przestaje przyjmować logi do końca dnia UTC.
- **Jedno miejsce z `console`** — `console.info/warn/error` wolno wywoływać wyłącznie w `src/lib/observability.ts`; reszta kodu używa `Logger`. ESLint dostaje wyjątek tylko dla tego pliku.
- **Brak PII** — logger odrzuca klucze wrażliwe także w wariantach camelCase/snake_case (`token`, `password`, `secret`, `cookie`, `authorization`, `email`, `session`, `body`, `query`, `apikey`, `key`) i redaguje e-maile/JWT/Bearer w stringach; nie serializuje stosu błędów. Komunikaty błędów Supabase nie zawierają adresu e-mail; nie przekazuj go do logów.
- **Zachowanie auth** — trasy signin/signup zachowują dotychczasowe przekierowania i komunikaty; zmienia się tylko logowanie i widoczność błędu signout. Nie zmieniaj logiki sesji ani potwierdzania e-maila.

## Phase 1: Fundament observability i logowanie żądań

### Overview

Ta faza tworzy testowalny moduł obserwowalności i podłącza go do middleware. Po jej zakończeniu każde żądanie ma `requestId`, czas wykonania, nagłówki odpowiedzi i jednolinijkowy log, a `npm test` działa bez Supabase i bez Dockera.

### Changes Required:

#### 1. Moduł observability

**File**: `src/lib/observability.ts`

**Intent**: Dać jedno, czyste API do logowania, pomiaru operacji, serializacji błędów i finalizowania nagłówków, niezależne od Astro i łatwe do testowania.

**Contract**: Eksportuje typy `LogValue`, `LogFields`, `RequestLogContext`, `Logger`, `OperationOptions` oraz funkcje:

- `createLogger(context)` — zwraca `Logger` z metodami `info`, `warn`, `error`; każdy wpis to jednolinijkowy JSON przez `console.info/warn/error` z polami `ts` (ISO), `level`, `event`, bazowymi polami kontekstu i oczyszczonymi polami zdarzenia.
- `sanitizeFields(fields)` — usuwa wpisy o kluczach z denylisty i wartościach `undefined`; zachowuje `string`, `number`, `boolean` i `null`, przycina stringi do 512 znaków.
- `serializeError(error)` — zwraca `errorName`, `errorMessage` oraz `errorCode`/`errorStatus`, jeśli istnieją; nie zwraca stosu.
- `newRequestId()` — `crypto.randomUUID()`.
- `elapsedMs(startedAt, now?)` — zaokrąglony czas w ms z jedną cyfrą po przecinku.
- `finalizeResponse(response, { requestId, durationMs })` — klonuje odpowiedź z `X-Request-Id` i `Server-Timing: app;dur=<ms>`; zachowuje status, statusText i body, a dla 204/304 używa `null` body; zachowuje inne metryki `Server-Timing`, a istniejącą metrykę `app` zastępuje.
- `getRequestLogger(locals)` — zwraca `locals.logger` albo tworzy fallback z `locals.requestId` lub nowym UUID.
- `withOperation(logger, { name, budgetMs?, now? }, fn)` — mierzy czas, loguje `operation.completed` (info) lub `operation.slow` (warn) po przekroczeniu `budgetMs`, loguje `operation.failed` (error) z polami błędu i ponownie rzuca wyjątek; nie loguje wyniku operacji.

Kluczowy kontrakt finalizacji odpowiedzi:

```ts
const headers = new Headers(response.headers);
headers.set("X-Request-Id", requestId);
const existing = headers.get("Server-Timing");
const metrics = existing
  ? existing
      .split(",")
      .map((metric) => metric.trim())
      .filter((metric) => metric.length > 0 && !/^app(?:;|$)/.test(metric))
  : [];
metrics.push(`app;dur=${durationMs}`);
headers.set("Server-Timing", metrics.join(", "));
const body = response.status === 204 || response.status === 304 ? null : response.body;
return new Response(body, { status: response.status, statusText: response.statusText, headers });
```

#### 2. Testy jednostkowe modułu

**File**: `src/lib/observability.test.ts`

**Intent**: Zabezpieczyć kształt logów, redakcję danych wrażliwych, serializację błędów, progi czasowe i finalizację nagłówków przed podłączeniem middleware.

**Contract**: Testy Vitest z importami `describe`, `it`, `expect`, `vi`, `beforeEach`, `afterEach`. Pokrywają: JSON z `ts`/`level`/`event` i polami kontekstu; poziomy `info`/`warn`/`error`; odrzucenie kluczy z denylisty i `undefined`; przycięcie długich stringów; `serializeError` dla `Error`, obiektu z `code`/`status` i wartości niebędącej błędem; `withOperation` dla sukcesu, przekroczenia `budgetMs` i wyjątku (log + rethrow); `finalizeResponse` dla nagłówków, istniejącego `Server-Timing`, statusu i body 204; `getRequestLogger` dla dostarczonego i brakującego loggera. Testy szpiegują `console` i parsują JSON.

#### 3. Harness testów

**Files**: `vitest.config.ts`, `package.json`, `package-lock.json`

**Intent**: Dodać runner testów JS zgodny ze stosem Astro/Vite, bez pluginów Astro i bez globalnych zmiennych.

**Contract**: `vitest.config.ts` używa `defineConfig` z `vitest/config`, aliasu `@` na `src` (przez `fileURLToPath`), `test.environment: "node"`, `test.include: ["src/**/*.test.ts"]` i `restoreMocks: true`. `package.json` dostaje devDependency `vitest` w wersji kompatybilnej z Vite używanym przez Astro 7 (wersja rozwiązana w dniu implementacji) oraz skrypt `"test": "vitest run"`. `package-lock.json` jest commitowany.

#### 4. Typy Locals

**File**: `src/env.d.ts`

**Intent**: Udostępnić typowany kontekst żądania stronom, middleware i trasom API bez rzutowań.

**Contract**: `App.Locals` zachowuje `user` i dodaje opcjonalne `requestId?: string`, `requestStartedAt?: number`, `logger?: import("@/lib/observability").Logger`. Plik pozostaje ambient (bez top-level import/export).

#### 5. Middleware

**File**: `src/middleware.ts`

**Intent**: Nadać każdemu żądaniu identyfikator i czas, zalogować wynik, dodać nagłówki i przechwycić nieoczekiwane błędy bez zmiany dotychczasowej logiki auth i redirectów.

**Contract**: Zachowuje `PROTECTED_ROUTES` i zachowanie `createClient`/`getUser`. Na początku ustawia `requestId` i `requestStartedAt` przez `??=`. Po rozwiązaniu użytkownika tworzy logger z `requestId`, `cfRay` (nagłówek `cf-ray`, jeśli jest) i `userId` (`user?.id`) i zapisuje go w `locals`. Dla każdej odpowiedzi — także `context.redirect("/auth/signin")` — loguje `http.request` (info) z `method`, `path` (bez query), `status`, `durationMs` i `outcome` (`ok`/`redirect`/`client_error`/`error`) oraz zwraca `finalizeResponse`. W `catch` loguje `http.request.failed` (error) z `status: 500`, `durationMs`, `errorName`/`errorMessage`/`errorCode`/`errorStatus` i ponownie rzuca wyjątek, aby Astro wyrenderowało `500.astro`. Nie połyka wyjątków; wynik `getUser()` bez sesji pozostaje ignorowany jak dotychczas.

#### 6. Wyjątek ESLint dla loggera

**File**: `eslint.config.js`

**Intent**: Utrzymać `no-console: warn` dla całego kodu poza jedynym legalnym emitentem logów.

**Contract**: Dodaj blok `defineConfig` dla `files: ["src/lib/observability.ts"]` z `rules: { "no-console": "off" }` i dołącz go do eksportowanej konfiguracji. Nie zmieniaj override dla `scripts/**/*.mjs`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- Home response exposes `X-Request-Id`, `Server-Timing` and logs `http.request`
- Anonymous `/dashboard` redirect carries headers and logs status 302
- Authenticated request log includes `userId` and no PII
- Supabase session cookies are still set on redirects

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the headers and logs are correct before proceeding to the next phase.

---

## Phase 2: Widoczne błędy i operacje auth

### Overview

Ta faza zamienia logi w widoczne dla użytkownika zachowanie: dodaje polską stronę 500 z identyfikatorem żądania i instrumentuje trasy auth, w tym dotychczas cichy błąd wylogowania.

### Changes Required:

#### 1. Strona 500

**File**: `src/pages/500.astro`

**Intent**: Zapewnić polską, bezpieczną stronę błędu, która nie ujawnia stosu ani szczegółów technicznych, a użytkownikowi daje identyfikator do zgłoszenia problemu.

**Contract**: Strona SSR (bez `export const prerender = true`) używa `Layout` z `lang="pl"` i tytułem po polsku. Odczytuje `Astro.locals.requestId` i `Astro.locals.requestStartedAt`; jeśli istnieją, ustawia `Astro.response.headers` na `X-Request-Id` i `Server-Timing: app;dur=<ms>`. Renderuje ogólny komunikat po polsku, identyfikator (jeśli jest) i link do strony głównej. Nie renderuje `Astro.props.error`, nazwy błędu ani stosu.

#### 2. Język Layoutu

**File**: `src/layouts/Layout.astro`

**Intent**: Pozwolić stronie 500 być poprawnie oznaczoną jako polska bez zmiany języka pozostałych stron przed S-01.

**Contract**: Dodaj opcjonalny prop `lang?: string` z domyślnym `"en"` i użyj `<html lang={lang}>`. Istniejące strony pozostają bez zmian; `500.astro` przekazuje `"pl"`.

#### 3. Trasa logowania

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Zmierzyć czas logowania i zalogować błędy Supabase bez zmiany przekierowań widocznych dla użytkownika.

**Contract**: Handler pobiera logger przez `getRequestLogger(context.locals)` i owija logikę w `withOperation` z nazwą `auth.signin`. Brak klienta Supabase loguje `auth.unavailable` (warn) i zachowuje przekierowanie `/auth/signin?error=...`. Błąd `signInWithPassword` loguje `auth.failed` (warn) z `operation: "auth.signin"` i polami `serializeError(error)` oraz zachowuje dotychczasowe przekierowanie. Sukces nadal przekierowuje do `/`.

#### 4. Trasa rejestracji

**File**: `src/pages/api/auth/signup.ts`

**Intent**: Zmierzyć rejestrację i zalogować błędy Supabase bez zmiany komunikatu potwierdzenia e-maila.

**Contract**: Analogicznie do signin, z nazwą operacji `auth.signup`. Brak klienta i błąd `signUp` logują `auth.unavailable`/`auth.failed` i zachowują przekierowania `/auth/signup?error=...`. Sukces zachowuje przekierowanie do `/auth/confirm-email` z `?confirmed=1`, gdy `data.session` istnieje.

#### 5. Trasa wylogowania

**File**: `src/pages/api/auth/signout.ts`

**Intent**: Usunąć cichy błąd wylogowania i pokazać użytkownikowi, że operacja się nie udała, zachowując sukces bez zmian.

**Contract**: Handler używa `withOperation` z nazwą `auth.signout`. Brak klienta lub błąd `signOut()` loguje `auth.signout_failed` (error) z polami błędu i przekierowuje do `/auth/signin?error=<encoded message>`; strona logowania już wyświetla `?error=` przez `SignInForm`. Sukces nadal przekierowuje do `/`.

#### 6. Testy tras auth

**File**: `src/lib/auth-routes.test.ts`

**Intent**: Udowodnić redirecty i logi tras auth bez prawdziwego Supabase i bez sieci.

**Contract**: Testy mockują `@/lib/supabase` przez `vi.mock`, budują fałszywy `APIContext` z `Request`, `FormData`, `locals` (logger z `requestId`), `redirect` zwracającym `Response` 302 i `cookies` atrapą. Pokrywają: signin sukces/błąd/brak klienta; signup z sesją, bez sesji i błąd; signout sukces, błąd i brak klienta. Asercje obejmują `Location`, wywołanie `operation.completed`, `auth.failed`/`auth.signout_failed` oraz brak danych wrażliwych w logach.

### Success Criteria:

#### Automated Verification:

- Unit tests pass including auth route tests: `npm test`
- Lint passes: `npm run lint`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- 500 page renders in Polish with `requestId`, headers and no stack
- Signout error is visible on signin page
- Signin, signup and signout flows unchanged with working Supabase
- Auth error logs contain operation, duration and error fields without PII

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the 500 page and auth behavior are correct before proceeding to the next phase.

---

## Phase 3: Weryfikacja, CI i dokumentacja

### Overview

Ta faza domyka pętlę: smoke weryfikuje nagłówki na zbudowanej aplikacji, CI uruchamia testy JS, a README i AGENTS.md opisują nowy kontrakt tak, by kolejne wycinki go nie omijały.

### Changes Required:

#### 1. Smoke test nagłówków

**File**: `scripts/smoke.mjs`

**Intent**: Sprawdzić na zbudowanej aplikacji, że `X-Request-Id` i `Server-Timing` faktycznie trafiają do odpowiedzi, bez nowych zależności.

**Contract**: Funkcja `request()` zwraca dodatkowo `headers` (np. `Object.fromEntries(response.headers)`), a kroki mogą opcjonalnie deklarować oczekiwane nagłówki. Dodaj asercje dla strony głównej: `x-request-id` pasuje do UUID, a `server-timing` zaczyna się od `app;dur=` i zawiera liczbę. Zachowaj istniejące kroki auth i zerową liczbę zależności.

#### 2. CI

**File**: `.github/workflows/ci.yml`

**Intent**: Egzekwować testy JS przy każdym pushu i PR bez nowych sekretów.

**Contract**: W jobie `ci`, po `npm run lint`, dodaj krok `- run: npm test`. Nie zmieniaj joba `smoke` ani `deploy`, nie dodawaj sekretów.

#### 3. README

**File**: `README.md`

**Intent**: Opisać rzeczywisty stan po F-02 i dać człowiekowi oraz agentowi ścieżkę weryfikacji logów, nagłówków i testów.

**Contract**: Zaktualizuj status (fundament observability zaimplementowany), strukturę projektu (`src/lib/observability.ts`, `src/pages/500.astro`, pliki `*.test.ts`, `vitest.config.ts`), tabelę skryptów (`npm test`), sekcję testów (Vitest + pgTAP, usunięcie zdania o braku runnera JS) oraz CI (`npm test` w jobie `ci`). Dodaj sekcję „Observability”: format JSON, pola logu, `X-Request-Id`, `Server-Timing`, strona 500, Workers Logs i `wrangler tail`, limit Free 0,5 GB/dzień i retencja 7 dni, zakaz PII, użycie `withOperation` i budżet 10 s dla przyszłego AI.

#### 4. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Dać przyszłym agentom jednoznaczne reguły obserwowalności i testów, których nie można wywnioskować z kodu.

**Contract**: W `Critical rules` dodaj: każda operacja serwerowa używa `withOperation` z `@/lib/observability`; logi tylko przez `Logger`, bez PII; nie zmieniaj `observability` w `wrangler.jsonc`; nowe trasy zachowują `requestId` i nagłówki z middleware. W `Commands` dodaj `npm test` i zaktualizuj zdanie o braku runnera JS (Vitest dla JS/TS, pgTAP dla bazy). W `CI and git` dopisz `npm test` do joba `ci`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Typecheck passes: `npx astro sync && npx astro check`
- Build passes: `npm run build`
- Smoke passes with header assertions: `npm run smoke`
- Latest CI run is green: `gh run list --workflow=ci.yml --limit 1`

#### Manual Verification:

- README and AGENTS.md describe observability, tests and CI accurately
- CI log shows `npm test` and unchanged deploy job
- Post-deploy Workers Logs or `wrangler tail` shows JSON fields and headers

**Implementation Note**: After completing this phase and all automated verification passes, pause here for human acceptance of the documentation and CI before treating the change as ready for review.

---

## Testing Strategy

### Unit Tests:

- `src/lib/observability.test.ts`: kształt i poziomy logów, redakcja kluczy wrażliwych, przycinanie stringów, serializacja `Error` i obiektów błędów, `withOperation` dla sukcesu/limitu/wyjątku, `finalizeResponse` dla nagłówków i body 204, fallback `getRequestLogger`.
- `src/lib/auth-routes.test.ts`: redirecty signin/signup/signout, logi `operation.completed`, `auth.failed`, `auth.signout_failed`, zachowanie `?confirmed=1` i widoczność błędu signout. Mock `@/lib/supabase`; brak sieci i Supabase.

### Integration Tests:

- `npm run smoke` na zbudowanej aplikacji (lokalnie lub w CI) weryfikuje dotychczasowy przepływ auth oraz `X-Request-Id` i `Server-Timing` na stronie głównej.
- CI job `smoke` nadal uruchamia lokalny Supabase, migracje, pgTAP, kontrolę typów, build i smoke; nowe testy JS działają w jobie `ci` bez Dockera.

### Manual Testing Steps:

1. Uruchom `npm run dev` i wywołaj `curl -i http://localhost:4321/`; potwierdź `X-Request-Id`, `Server-Timing: app;dur=...` i jednolinijkowy JSON w terminalu.
2. Wywołaj `curl -i http://localhost:4321/dashboard` bez sesji; potwierdź 302 na `/auth/signin`, obecność nagłówków i log ze statusem 302.
3. Z skonfigurowanym Supabase zaloguj się i wywołaj `/dashboard`; potwierdź `userId` w logu i brak e-maila/hasła/tokenu/cookies.
4. W trybie dev tymczasowo dodaj `throw new Error("test observability")` w wybranej stronie lub trasie, wywołaj ją, sprawdź polską stronę 500, identyfikator i nagłówki, po czym usuń zmianę.
5. Uruchom dev bez `SUPABASE_URL`/`SUPABASE_KEY`, wywołaj signout i potwierdź przekierowanie na `/auth/signin?error=...` oraz widoczny komunikat.
6. Uruchom `npm test`, `npm run lint`, `npx astro sync && npx astro check`, `npm run build` i `npm run smoke` (z działającym serwerem i Supabase).
7. Po merge do `master` sprawdź `npx wrangler tail warsztatex --format json` lub Workers Logs: pola `requestId`, `method`, `path`, `status`, `durationMs`, `userId`/`cfRay` i nagłówki odpowiedzi.

## Performance Considerations

- Każde żądanie emituje jeden mały wpis JSON (docelowo kilkaset bajtów) plus wpisy operacji; przy limicie 0,5 GB/dzień na Free i niskim ruchu MVP to bezpieczne. Nie loguj ciał, query stringów ani pełnych nagłówków.
- `JSON.stringify`, `performance.now()` i klonowanie nagłówków są tanie; dominującym kosztem middleware pozostaje `supabase.auth.getUser()`.
- `withOperation` nie tworzy timerów ani nie utrzymuje referencji do wyniku; mierzy tylko czas i loguje metadane.
- `Server-Timing` to krótki nagłówek tekstowy; nie zmienia cache'owania ani rozmiaru body.
- Workers Free ma limit 10 ms CPU na żądanie; obserwowalność nie może dodawać pętli ani serializacji dużych obiektów. Nie loguj całych obiektów błędów Supabase.

## Migration Notes

- Brak migracji bazy danych, zmian schematu, nowych tabel, sekretów i bindingów Cloudflare. `wrangler.jsonc` pozostaje bez zmian.
- Wdrożenie idzie istniejącym jobem `deploy` w CI; rollback to odwrócenie commita i ponowny deploy. Logi w Workers Logs mają 7 dni retencji i nie są danymi aplikacji.
- Zachowanie auth pozostaje bez zmian poza jawnym błędem signout; komunikaty Supabase pozostają po angielsku do S-01.
- Znane ograniczenie poza zakresem: `@supabase/ssr` przekazuje nagłówki cache do `setAll`, a obecny `src/lib/supabase.ts` ich nie stosuje; Astro 7 nie udostępnia `context.response` w middleware. Nie naprawiamy tego w F-02.
- Nie zmieniaj `observability.enabled` ani nie dodawaj Logpush/Tail Workers; to wymagałoby płatnego planu lub nowych uprawnień.

## References

- PRD: `context/foundation/prd.md` — guardrails (`:40-45`), NFR (`:100-106`), Access Control (`:116-122`).
- Roadmapa: `context/foundation/roadmap.md` — F-02 (`:81-92`), zależność S-04 (`:132-142`).
- Infrastruktura: `context/foundation/infrastructure.md:88` — `wrangler tail`, Workers Logs; decyzja o wyłącznie darmowych planach (`:13`).
- Obecny middleware i auth: `src/middleware.ts:6-25`, `src/pages/api/auth/signin.ts:4-19`, `signup.ts:4-19`, `signout.ts:4-10`, `src/lib/supabase.ts:6-22`.
- Layout i strony: `src/layouts/Layout.astro:6-38`, `src/pages/auth/signin.astro:5,14`, `src/components/auth/ServerError.tsx:7-15`.
- Testy i CI: `package.json:5-17`, `eslint.config.js:24-25,73-78`, `scripts/smoke.mjs:23-36`, `.github/workflows/ci.yml:10-25,27-60`.
- Astro: [Middleware](https://docs.astro.build/en/guides/middleware/), [Astro pages / custom 500](https://docs.astro.build/en/basics/astro-pages/), [API reference](https://docs.astro.build/en/reference/api-reference/).
- Cloudflare: [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Wrangler observability](https://developers.cloudflare.com/workers/wrangler/configuration/), [Real-time logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/), [Observability pricing](https://developers.cloudflare.com/observability/pricing/), [Console API](https://developers.cloudflare.com/workers/runtime-apis/console/).
- Lekcje projektu: `context/foundation/lessons.md:5-10` (praca solo, bezpośrednie commity na `master`).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Fundament observability i logowanie żądań

#### Automated

- [x] 1.1 Unit tests pass: `npm test` — c1e0912
- [x] 1.2 Lint passes: `npm run lint` — c1e0912
- [x] 1.3 Typecheck passes: `npx astro sync && npx astro check` — c1e0912
- [x] 1.4 Build passes: `npm run build` — c1e0912

#### Manual

- [x] 1.5 Home response exposes `X-Request-Id`, `Server-Timing` and logs `http.request` — c1e0912
- [x] 1.6 Anonymous `/dashboard` redirect carries headers and logs status 302 — c1e0912
- [x] 1.7 Authenticated request log includes `userId` and no PII — c1e0912
- [x] 1.8 Supabase session cookies are still set on redirects — c1e0912

### Phase 2: Widoczne błędy i operacje auth

#### Automated

- [x] 2.1 Unit tests pass including auth route tests: `npm test` — deef75d
- [x] 2.2 Lint passes: `npm run lint` — deef75d
- [x] 2.3 Typecheck passes: `npx astro sync && npx astro check` — deef75d
- [x] 2.4 Build passes: `npm run build` — deef75d

#### Manual

- [x] 2.5 500 page renders in Polish with `requestId`, headers and no stack — deef75d
- [x] 2.6 Signout error is visible on signin page — deef75d
- [x] 2.7 Signin, signup and signout flows unchanged with working Supabase — deef75d
- [x] 2.8 Auth error logs contain operation, duration and error fields without PII — deef75d

### Phase 3: Weryfikacja, CI i dokumentacja

#### Automated

- [x] 3.1 Unit tests pass: `npm test` — 07a20ce
- [x] 3.2 Lint passes: `npm run lint` — 07a20ce
- [x] 3.3 Typecheck passes: `npx astro sync && npx astro check` — 07a20ce
- [x] 3.4 Build passes: `npm run build` — 07a20ce
- [x] 3.5 Smoke passes with header assertions: `npm run smoke` — 07a20ce
- [x] 3.6 Latest CI run is green: `gh run list --workflow=ci.yml --limit 1` — 07a20ce

#### Manual

- [x] 3.7 README and AGENTS.md describe observability, tests and CI accurately — 07a20ce
- [x] 3.8 CI log shows `npm test` and unchanged deploy job — 07a20ce
- [x] 3.9 Post-deploy Workers Logs or `wrangler tail` shows JSON fields and headers — 07a20ce
