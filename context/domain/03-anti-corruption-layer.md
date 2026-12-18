---
title: "Plan refaktoru: warstwa antykorupcyjna (ACL) dla zależności Supabase — Warsztatex"
created: 2026-12-18
type: refactor-plan
---

# Plan refaktoru: warstwa antykorupcyjna (ACL) dla zależności Supabase

> **Status:** plan refaktoru. Dokument nie zmienia kodu produkcyjnego.
> **Wybrana zależność:** `@supabase/supabase-js` + `@supabase/ssr` (oraz generowane `src/lib/database.types.ts` i kontrakt PostgREST/Auth, który za nimi idzie).
> **Wzorzec docelowy:** wąskie porty domenowe + adapter Supabase w `src/lib/infrastructure/supabase/**`; encje/value objecty w `src/lib/domain/**` są jedynym miejscem wiedzy o kształcie wierszy persystencji i regułach domenowych.
> **Dokumenty powiązane:** `context/domain/01-domain-distillation.md`, `context/domain/02-invariant-aggregate-refactor.md`, `context/domain/glossary.md`.

---

## 0. Zakres, źródła i metoda

**Przeczytane dokumenty źródłowe:** `context/foundation/prd.md` (v4), `context/foundation/tech-stack.md`, `README.md`, `AGENTS.md`, `context/domain/01-domain-distillation.md`, `context/domain/02-invariant-aggregate-refactor.md`, `context/domain/glossary.md`, `supabase/migrations/*.sql`, `package.json`, a także kod warstw: `src/pages/**`, `src/components/**`, `src/lib/**`, `src/lib/ai/**`, `src/middleware.ts`, `src/env.d.ts`, `src/lib/supabase.ts`, testy `src/**/*.test.ts` i skrypty `scripts/*.mjs`.

**Metoda:** statyczny odczyt dokumentów i kodu; wszystkie cytaty `plik:linia` zweryfikowane w drzewie roboczym na 2026-12-18. Kolejność pracy: odkrycie (KROK 0–1) → klasyfikacja i wybór (KROK 2) → diagnoza (KROK 3) → projekt ACL (KROK 4) → dowód izolacji i before/after (KROK 5) → weryfikacja i plan faz (KROK 6).

**Ograniczenia zadania:** brak zmian kodu produkcyjnego; pseudokod w KROK 4 jest specyfikacją projektu, nie implementacją; cytować tylko zweryfikowane `plik:linia`; nie zakładać z góry wybranej zależności ani nazw bytów.

---

## KROK 0 — Odkrycie kontekstu

### 0.1 Stack i zależności zewnętrzne z manifestu

- Framework: Astro 7 SSR (`output: "server"` w `astro.config.mjs:11`), React 19 (wyspy `AskPanel` i `ClientPicker`), TypeScript 6, Tailwind 4, Cloudflare Workers (`README.md:50-60`, `AGENTS.md:3`).
- Persystencja, auth, RLS: Supabase (PostgreSQL + Supabase Auth + `@supabase/ssr` + `@supabase/supabase-js`) — deklarowane w `package.json:32-33`, `README.md:56`, `context/foundation/tech-stack.md:24`.
- AI/STT: Google Gemini i Groq Whisper wyłącznie przez wbudowane `fetch`/`FormData`/`AbortController` — bez SDK (`README.md:62`, `AGENTS.md:15`, `package.json:25-68` nie zawiera pakietów dostawców AI).
- CLI Supabase (`supabase@^2.122.0`) to `devDependencies` (`package.json:63`), używane przez `npm run db:*` (`package.json:21-23`, `scripts/db-types.mjs:11`), nie przez kod aplikacji.
- Sekrety serwerowe są deklarowane w `astro.config.mjs:18-28` i czytane wyłącznie w `src/lib/supabase.ts:3`, `src/lib/config-status.ts:1` oraz `src/lib/ai/env.ts:1` (`AGENTS.md:8-9`).
- Kluczowe zależności inne niż Supabase: `astro` (`package.json:37`), `react`/`react-dom` (`package.json:41-42`), `@astrojs/cloudflare`/`wrangler` (`package.json:27,67`), biblioteki UI (`package.json:31,34,38-45`). Wszystkie one są albo frameworkiem/UI, albo infrastrukturą wdrożenia.

### 0.2 Warstwy kodu i gdzie dziś żyje wiedza o zależnościach

| Warstwa                  | Ścieżki                                                                                                    | Co robi dziś                                                                                      | Jak dotyka Supabase                                                                                                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Strony SSR               | `src/pages/**/*.astro`                                                                                     | Renderują listy, formularze, strony edycji/usuwania, stronę główną                                | 13 stron tworzy `createClient` i wykonuje własne łańcuchy `.from(...)`, `.select(...)`, `.order(...)`, `.range(...)`, `.or(...)`, `.ilike(...)`, `.maybeSingle()`                                                        |
| Trasy HTTP/API           | `src/pages/api/**/*.ts`                                                                                    | Auth (redirect z `?error=`), CRUD rekordów, search JSON, AI ask                                   | 8 tras tworzy `createClient`; 3 trasy auth wołają `.auth.*`; trasy rekordów budują `.insert(...).select(...).single()` i porównują surowe kody SQLSTATE; `api/ai/ask.ts` przekazuje surowy klient do `runGroundedSearch` |
| Middleware               | `src/middleware.ts`                                                                                        | `requestId`, `logger`, `locals.user`, redirecty `/auth/*` i `PROTECTED_ROUTES`, nagłówki          | `createClient` + `supabase.auth.getUser()` + `serializeError(error)` (`middleware.ts:102,107,148`)                                                                                                                       |
| Komponenty / wyspy       | `src/components/**`                                                                                        | UI React/Astro                                                                                    | Brak importu `@supabase/*` (stan dobry); `ClientPicker.tsx` konsumuje jednak JSON z surowym `full_name` (`ClientPicker.tsx:4-8,19,314`)                                                                                  |
| „Domena”/logika rekordów | `src/lib/records.ts`, `record-edit.ts`, `record-updates.ts`, `record-deletions.ts`                         | Walidacja formularzy, komunikaty PL, formatowanie dat, sortowanie, aktualizacja/usuwanie rekordów | Typy `SupabaseClient<Database>` w trzech modułach; w `records.ts` składnia filtrów PostgREST, SQLSTATE i escaping LIKE                                                                                                   |
| Moduł AI                 | `src/lib/ai/**`                                                                                            | Ugruntowane wyszukiwanie, grounding, źródła, kontekst, providerzy Gemini/Groq, STT                | `account-data.ts` ma 12 funkcji przyjmujących `SupabaseClient<Database>` i 10 łańcuchów `.from(...)`; `search.ts` przyjmuje `SupabaseClient<Database>`; `grounding.ts` zna nazwy tabel/kolumn i buduje filtr PostgREST   |
| Persystencja/typy        | `src/lib/supabase.ts`, `src/lib/database.types.ts`, `supabase/migrations/**`, `supabase/tests/database/**` | Klient SSR, wygenerowane typy schematu, DDL + RLS + widoki + pgTAP                                | `src/lib/supabase.ts:1-22` importuje `@supabase/ssr` i zwraca surowy `SupabaseClient<Database>`; `database.types.ts` jest generowany z Supabase CLI (`scripts/db-types.mjs:8,11`)                                        |
| Observability            | `src/lib/observability.ts`, `src/lib/logging-static.test.ts`                                               | `withOperation`, `Logger`, limity PII                                                             | `logging-static.test.ts:127-154,229-231` wymusza, by logowane `errorCode` pochodziło z `readRecordErrorCode(...) ?? undefined` albo `result.errorCode`                                                                   |
| Testy/pomoc              | `src/**/*.test.ts`, `src/test/supabase-query-stub.ts`, `scripts/*.mjs`, `tests/e2e/**`                     | Unit, integracja HTTP, smoke, E2E                                                                 | 15 plików testowych/pomocniczych mockuje `@/lib/supabase` lub odtwarza query builder; skrypty `smoke`/`http-integration` działają na HTTP i REST, nie przez SDK                                                          |

### 0.3 Co dokumenty mówią o wymienialności (deklaracje intencji)

- **Brak deklaracji, że Supabase ma być wymienialny.** Dokumenty wybierają stack z Supabase jako element startera (`context/foundation/tech-stack.md:24`) i wymieniają pakiety w tabeli stacku (`README.md:56`), ale nigdzie nie mówią „Supabase musi dać się wymienić”.
- **Jest deklaracja wymienialności dla dostawców AI/STT:** „dostawcy są wymienni, kod mapuje ich błędy na bezpieczne kody (`AGENTS.md:14`)” (`context/domain/01-domain-distillation.md:85`). Kod w dużej mierze ją respektuje: wspólny `ProviderErrorCode`/`ProviderResult<T>` (`src/lib/ai/types.ts:49-51`), osobne adaptery `gemini.ts` i `groq.ts` na wbudowanym `fetch`, zakaz SDK dostawców w `AGENTS.md:15` i `README.md:62`.
- **Jedyna deklarowana granica dla Supabase to „jeden punkt tworzenia klienta”:** `AGENTS.md:7` opisuje `createClient()` w `src/lib/supabase.ts` i nakazuje obsłużyć gałąź `null` oraz nigdy nie wołać `.auth` na potencjalnie pustym kliencie; `README.md:223` opisuje ten plik jako miejsce tworzenia klienta SSR z cookies. Kod rzeczywiście ma tylko jedno wywołanie `createServerClient` (`src/lib/supabase.ts:10`), ale zwraca on surowy `SupabaseClient<Database>` (`src/lib/supabase.ts:6-22`), więc każdy konsument nadal zna API i typy biblioteki. „Jeden punkt tworzenia” nie stał się „jednym punktem wiedzy”.
- **Ślad kolizji słownika:** `context/domain/01-domain-distillation.md:66` i `context/domain/glossary.md` odnotowują, że „klient” znaczy jednocześnie klienta warsztatu i klienta Supabase w warstwie technicznej — to znak, że terminologia infrastruktury przeniknęła do opisu domeny.

---

## KROK 1 — Identyfikacja przeciekających zależności

### 1.1 Kandydaci i sygnały

Przyjęte sygnały przecieku (zgodnie z definicją zadania):

1. ten sam pakiet importowany w wielu warstwach (API + UI/SSR + logika + middleware + testy),
2. zduplikowana rekonstrukcja obiektów/typów biblioteki w kilku miejscach,
3. typy biblioteki w sygnaturach domenowych albo w kontraktach wire (DTO/odpowiedź API, typy komponentów klienckich),
4. wiedza o składni zapytań/błędach biblioteki w modułach domenowych i UI,
5. wywołanie tego samego SDK po obu stronach granicy klient/serwer lub ryzyko wciągnięcia biblioteki serwerowej do bundla klienta.

**Zidentyfikowane zależności:**

| Zależność                                                                             | Warstwy/pliki, które ją znają dziś                                                                                                                                                             | Ocena wstępna                                                                                                                            |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Supabase: `@supabase/supabase-js` + `@supabase/ssr` + `Database` + PostgREST/Auth** | 7 plików produkcyjnych z bezpośrednim importem, 22 pliki przez `createClient`, 7 plików z niejawną wiedzą o kształcie/SQLSTATE/Auth, 15 plików testowych/pomocniczych (szczegóły w 1.2)        | Najszerszy przeciek: SSR, API, middleware, logika rekordów, moduł AI, kontrakt JSON wyspy klienckiej, testy                              |
| **Gemini / Groq (AI/STT)**                                                            | `src/lib/ai/gemini.ts`, `src/lib/ai/groq.ts`, `src/lib/ai/env.ts`, `src/lib/ai/config.ts`, mapowanie providerów w `src/pages/api/ai/ask.ts:114-137` i `transcribe.ts:113-148`, testy adapterów | Wąsko odizolowane; brak SDK w manifeście; wspólny typ wyniku (`types.ts:49-51`); jedyny wyciek to nazwy providerów w logach/konfiguracji |
| **Astro (framework, `astro:env/server`, `Astro.*`)**                                  | Wszystkie strony, middleware, layout, trasy API                                                                                                                                                | Zamierzona zależność frameworkowa; wymiana oznacza przepisanie aplikacji, nie refaktor integracji; dokumenty jej nie deklarują wymienną  |
| **React / Tailwind / shadcn / lucide**                                                | `src/components/**`, `src/styles/**`                                                                                                                                                           | Tylko warstwa UI, brak wiedzy o persystencji; niski koszt i brak przecieku przez granice danych                                          |
| **Supabase CLI / SQL migrations**                                                     | `supabase/migrations/**`, `supabase/tests/database/**`, `scripts/db-types.mjs`                                                                                                                 | Narzędzia deweloperskie/build; nie jest importowane przez kod aplikacji; wymiana klienta runtime nie zmienia SQL                         |

### 1.2 Inwentarz: wszystkie pliki, które dziś „znają” Supabase

#### A. Bezpośredni import `@supabase/*` (7 plików produkcyjnych)

| Plik                          | Linie                                                 | Co wie                                                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/supabase.ts`         | `1-4,6-22`                                            | `createServerClient`, `parseCookieHeader` z `@supabase/ssr`; sekrety `SUPABASE_URL`/`SUPABASE_KEY`; typ `Database`; cookie adapter; zwraca surowy `SupabaseClient<Database>` lub `null` |
| `src/env.d.ts`                | `3`                                                   | `App.Locals.user: import("@supabase/supabase-js").User \| null` — typ SDK w globalnym kontrakcie aplikacji                                                                              |
| `src/lib/record-edit.ts`      | `1-2,25,50,75`                                        | `SupabaseClient<Database>` w parametrach `submitClientEdit`, `submitVehicleEdit`, `submitServiceEdit`                                                                                   |
| `src/lib/record-updates.ts`   | `1-2,15-24,38-52,66-75`                               | `SupabaseClient<Database>` + trzy łańcuchy `.update(...).eq(...).select(...).maybeSingle()`                                                                                             |
| `src/lib/record-deletions.ts` | `1-2,16-17,26-27,36-37`                               | `SupabaseClient<Database>` + trzy łańcuchy `.delete().eq(...).select(...).maybeSingle()`                                                                                                |
| `src/lib/ai/account-data.ts`  | `1,10,85,105,125,146,165,184,203,226,249,272,344,477` | 12 funkcji przyjmuje `SupabaseClient<Database>`; buduje zapytania `.select/.order/.range/.or/.in/.eq/.ilike/.abortSignal` do wszystkich trzech tabel                                    |
| `src/lib/ai/search.ts`        | `1,8,16`                                              | `RunGroundedSearchInput.supabase: SupabaseClient<Database>`; przekazuje klienta do `loadAccountData` (`search.ts:44`)                                                                   |

#### B. Konsumenci `@/lib/supabase` / `createClient()` (22 pliki produkcyjne)

Wszystkie poniższe pliki importują surowy klient z `@/lib/supabase` i wołają na nim metody SDK:

| Warstwa          | Plik                                   | Linie kluczowe                                                                                                                                                                                                |
| ---------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Middleware       | `src/middleware.ts`                    | import `:10`, `createClient` `:102`, `supabase.auth.getUser()` `:107`, `locals.user` `:108`, `locals.user?.id` `:116`, `serializeError(error)` `:148`                                                         |
| Auth API         | `src/pages/api/auth/signin.ts`         | import `:4`, `createClient` `:26`, `supabase.auth.signInWithPassword` `:32`, `serializeError`/`mapAuthError` `:35-36`                                                                                         |
| Auth API         | `src/pages/api/auth/signup.ts`         | import `:4`, `createClient` `:26`, `supabase.auth.signUp` `:32`, `data.session` `:39`, `serializeError` `:35`                                                                                                 |
| Auth API         | `src/pages/api/auth/signout.ts`        | import `:4`, `createClient` `:10`, `supabase.auth.signOut` `:19`, `serializeError` `:22`                                                                                                                      |
| Rekordy API      | `src/pages/api/clients.ts`             | import `:10`, `createClient` `:41`, `.from("clients").insert(...).select("id").single()` `:47-51`, `readRecordErrorCode`/`mapRecordError` `:56-58`                                                            |
| Rekordy API      | `src/pages/api/vehicles.ts`            | import `:11`, `createClient` `:43`, `.from("vehicles").insert(...).select("id").single()` `:49-58`, porównanie `errorCode === "23505"` `:64`, `mapRecordError` `:70`                                          |
| Rekordy API      | `src/pages/api/services.ts`            | import `:11`, `createClient` `:43`, `.from("services").insert(...).select("vehicle_id").single()` `:49-57`, porównanie `"23503" \|\| "42501"` `:63`, `mapRecordError` `:69`                                   |
| Search API       | `src/pages/api/clients/search.ts`      | import `:4`, `createClient` `:20`, `.from("clients").select("id, full_name, phone")` `:34`, `.or(clientSearchFilter(...))` `:37`, `.order("full_name_sort").limit(...)` `:40`, zwrot surowego `data` `:50,57` |
| Strona główna    | `src/pages/index.astro`                | import `:8`, `createClient` `:13`, trzy `.from(...).select("id").limit(1)` `:25-27`, log `readRecordErrorCode` `:34`                                                                                          |
| Lista klientów   | `src/pages/clients/index.astro`        | import `:20`, `createClient` `:28`, `countQuery` `:56-62`, `query` `:79-98`, mapowanie `vehicle_count` `:108-111`, surowy `ClientListRow` `:45-51`                                                            |
| Klient           | `src/pages/clients/[id].astro`         | import `:21`, `createClient` `:63`, klient `:73-77`, count aut `:94-100`, lista aut `:117-143`, surowe interfejsy `:23-35`                                                                                    |
| Edycja klienta   | `src/pages/clients/[id]/edit.astro`    | import `:7`, `createClient` `:15`, `.from("clients")` `:72-76`                                                                                                                                                |
| Usuwanie klienta | `src/pages/clients/[id]/delete.astro`  | import `:7`, `createClient` `:21`, `.from("clients")` `:39-43`                                                                                                                                                |
| Lista aut        | `src/pages/vehicles/index.astro`       | import `:19`, `createClient` `:27`, `countQuery` `:57-63`, `query` `:80-113`, surowy `VehicleListRow` `:44-52`                                                                                                |
| Nowe auto        | `src/pages/vehicles/new.astro`         | import `:11`, `createClient` `:19`, `.from("clients").select(...).order("full_name")` `:28`                                                                                                                   |
| Auto             | `src/pages/vehicles/[id].astro`        | import `:21`, `createClient` `:126`, auto `:136-150`, count usług `:157-176`, lista usług `:193-228`, właściciel `:250`                                                                                       |
| Edycja auta      | `src/pages/vehicles/[id]/edit.astro`   | import `:16`, `createClient` `:24`, opcje klientów `:45-49`, wybrany klient `:68-72`, auto `:145-154`                                                                                                         |
| Usuwanie auta    | `src/pages/vehicles/[id]/delete.astro` | import `:7`, `createClient` `:23`, `.from("vehicles")` `:41-45`                                                                                                                                               |
| Nowa usługa      | `src/pages/services/new.astro`         | import `:12`, `createClient` `:20`, auto `:51-55`, właściciel `:73-77`, `data?.full_name` `:87`                                                                                                               |
| Edycja usługi    | `src/pages/services/[id]/edit.astro`   | import `:7`, `createClient` `:28`, auto `:51-55`, klient `:69-73`, usługa `:89-93`                                                                                                                            |
| Usuwanie usługi  | `src/pages/services/[id]/delete.astro` | import `:7`, `createClient` `:30`, auto `:51-55`, klient `:69-73`, usługa `:89-93`                                                                                                                            |
| AI ask API       | `src/pages/api/ai/ask.ts`              | import `:16`, `createClient` `:67`, `if (!supabase)` `:69-72`, `supabase` w `RunGroundedSearchInput` `:76`, log `provider: "supabase"` `:99,108`                                                              |

#### C. Wiedza niejawna — bez importu pakietu, ale zależna od kontraktu Supabase (7 plików produkcyjnych)

| Plik                                      | Linie                                            | Co wie o Supabase/PostgREST/Auth                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/records.ts`                      | `243,270-278,346-348,350-360,362-370,372-384`    | Składnia filtrów PostgREST `.or()` (`full_name.ilike.%...%,phone.ilike...`), escaping LIKE `\`, odrzucanie `*`, przecinków, cudzysłowów i nawiasów jako „nieprawidłowy filtr”, odczyt `error.code`, mapowanie SQLSTATE `23505`/`23503`/`42501` na komunikaty                                                                                                                   |
| `src/lib/ai/grounding.ts`                 | `19,67-71,104-132,154-221,245-262,264-345`       | Importuje `escapeLikePattern` i `isUuid` z `records.ts`; stałe `TABLE_SEARCH_COLUMNS` z nazwami tabel/kolumn (`full_name_sort`, `make_sort`, `description_sort`); `buildTableSearchFilter` buduje filtr `.ilike` w składni PostgREST; serializuje wiersze `*ContextRow` z kluczami snake_case do kontekstu modelu; mapuje je na `AiSource` camelCase                           |
| `src/lib/ai/types.ts`                     | `53-81`                                          | `ClientContextRow`, `VehicleContextRow`, `ServiceContextRow`, `AccountData` — DTO z nazwami kolumn DB (`full_name`, `client_id`, `registration_number`, `service_date`, `vehicle_id`, `created_at`)                                                                                                                                                                            |
| `src/lib/auth-errors.ts`                  | `1,9-32,51-80`                                   | Kody błędów Supabase Auth (`invalid_credentials`, `invalid_grant`, `email_not_confirmed`, `user_already_exists`, `weak_password`, `over_request_rate_limit`, `session_expired`, …) i angielskie fragmenty komunikatów Supabase (`Invalid login credentials`, `Email not confirmed`, `Password should be at least`, …); odczyt `error.code`/`error.message` z obiektu błędu SDK |
| `src/lib/config-status.ts`                | `1,12-20`                                        | Czyta `SUPABASE_URL`/`SUPABASE_KEY` z `astro:env/server` i buduje status „Supabase”; konsumowane przez `src/layouts/Layout.astro:4,23-36` (banner konfiguracji)                                                                                                                                                                                                                |
| `src/components/records/ClientPicker.tsx` | `4-8,19,314-315`                                 | Typ `ClientOption { id, full_name, phone }` i render `client.full_name` — kontrakt komponentu klienckiego korzysta z nazwy kolumny DB; dane przychodzą z `GET /api/clients/search` (`ClientPicker.tsx:75`)                                                                                                                                                                     |
| `src/lib/database.types.ts`               | `4-117` (m.in. tabele `:10-57`, widoki `:77-88`) | Wygenerowane typy schematu Supabase: kolumny tabel, widoki `clients_with_counts`/`vehicles_with_owners`, typy `Insert`/`Update` z `user_id`, `*_sort`                                                                                                                                                                                                                          |

**Pośrednio (przez `locals.user`/banner, bez własnego importu SDK):** `src/pages/dashboard.astro:6,18` czyta `user?.email`; `src/layouts/Layout.astro:4,23-36` renderuje `missingConfigs`; `src/components/records/RecordsNav.astro` otrzymuje e-mail użytkownika z stron. Nie znają one jednak API ani typów Supabase poza `App.Locals`.

#### D. Testy i pomocnicze pliki znające SDK (15 plików)

- Bezpośredni import typów `@supabase/supabase-js` / `Database`:
  - `src/test/supabase-query-stub.ts:1-2,38,42-51,112` — ręcznie odtworzony query builder (`.select`, `.insert`, `.update`, `.delete`, `.eq`, `.in`, `.or`, `.ilike`, `.order`, `.range`, `.limit`, `.abortSignal`) rzutowany na `SupabaseClient<Database>`.
  - `src/lib/record-deletions.test.ts:1,3,7`, `src/lib/record-edit.test.ts:1,3,13`, `src/lib/record-updates.test.ts:1,3,15`.
  - `src/lib/ai/search.test.ts:1,16,65`.
  - `src/lib/ai/account-data.test.ts:6` (korzysta ze stubu; `:52-60,111-115` sprawdza kolejność wywołań `.range/.order` i brak `user_id`).
- Mock `@/lib/supabase` (`vi.mock`): `src/middleware.test.ts:3`, `src/lib/auth-routes.test.ts:5`, `src/lib/client-search-route.test.ts:5`, `src/lib/record-routes.test.ts:11`, `src/lib/service-routes.test.ts:11`, `src/lib/ai-ask-route.test.ts:16`, `src/lib/ai-ask-route.integration.test.ts:14`.
- Guardraile znające ścieżkę/kształt: `src/lib/ai/guardrails.test.ts:9-17` (`FORBIDDEN_MODULES` zawiera `src/lib/supabase.ts`) i `:456` (fixture z `supabase.from("clients").insert({ full_name: "x" })`); `src/lib/logging-static.test.ts:127-154,229-231` (wymóg `readRecordErrorCode(...) ?? undefined` lub `result.errorCode` w logach tras/stron).

#### E. Poza warstwami aplikacji (świadomie pomijane w kryterium grepa produkcyjnego)

- `supabase/migrations/**`, `supabase/tests/database/**` — DDL, RLS, widoki, pgTAP; wymiana biblioteki klienta ich nie dotyka.
- `scripts/db-types.mjs:8,11` — generuje `src/lib/database.types.ts` przez CLI `supabase gen types`.
- `scripts/smoke.mjs`, `scripts/http-integration.mjs` — czarne pudełko HTTP oraz bezpośrednie REST API do weryfikacji wierszy (service role tylko w teście); nie importują SDK aplikacji.
- `tests/e2e/**`, `src/lib/ai/guardrails.test.ts` (poza ścieżką modułu) — E2E stubuje trasy przez `page.route`, nie używa SDK Supabase w kodzie produkcyjnym.
- `wrangler.jsonc`, `.github/workflows/ci.yml`, `astro.config.mjs` — konfiguracja wdrożenia i zmienne środowiskowe.

**Podsumowanie inwentarza:** co najmniej 36 plików produkcyjnych w `src` (7 z bezpośrednim importem `@supabase/*`, 22 przez `@/lib/supabase`, 7 z niejawną wiedzą o kształcie/SQLSTATE/Auth) oraz 15 plików testowych/pomocniczych. To zależność przekrojowa, nie pojedynczy adapter.

---

## KROK 2 — Klasyfikacja i wybór #1

### 2.1 Macierz oceny (osie a / b / c)

| Kandydat                                                                               | (a) Warstwy i pliki dotknięte dziś                                                                                                                                                                                                 | (b) Ryzyko/koszt wymiany biblioteki dziś                                                                                                                                                                                | (c) Deklaracja wymienialności w dokumentach                                                                                                                      | Werdykt                                                                                                  |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Supabase (`@supabase/supabase-js` + `@supabase/ssr` + `Database` + PostgREST/Auth)** | Bardzo szeroki: SSR (13 stron), API (8 tras), middleware, logika rekordów (3 moduły), moduł AI (2 moduły + typy + grounding), kontrakt JSON wyspy klienckiej, 15 plików testów/pomocy; łącznie co najmniej 36 plików produkcyjnych | Wysoki: wymiana klienta lub przejście na własny klient HTTP/PostgREST oznacza przepisanie dziesiątek łańcuchów zapytań, mapowań błędów, filtrów, paginacji, auth i mocków w testach; dziś każda strona zna składnię SDK | Brak deklaracji wprost; jest tylko niepełna deklaracja „jednego punktu tworzenia” (`AGENTS.md:7`, `README.md:223`), której kod nie zamienia w granicę abstrakcji | **#1 — wybrany**                                                                                         |
| Gemini / Groq                                                                          | Wąski: 2 adaptery (`gemini.ts`, `groq.ts`), `env.ts`, `config.ts`, mapowanie błędów w 2 trasach, testy adapterów                                                                                                                   | Niski: wymiana providera = nowy adapter + mapa kodów; brak SDK w manifeście (`README.md:62`), wspólny `ProviderResult`/`ProviderErrorCode` (`types.ts:49-51`)                                                           | **Tak**, jawnie: `01-domain-distillation.md:85` („dostawcy są wymienni”), `AGENTS.md:15` (bazowe `fetch`)                                                        | #2 — dobrze odizolowany; do poprawy tylko nazwy providerów w logach tras (`ask.ts:99,108,117-135`) i env |
| Astro (framework)                                                                      | Wszystkie strony, middleware, layout, API                                                                                                                                                                                          | Bardzo wysoki (przepisanie całej aplikacji), ale to framework, nie wymienna integracja                                                                                                                                  | Brak deklaracji wymienialności; stack wybrany świadomie (`tech-stack.md:24`)                                                                                     | Nie jest przeciekiem integracyjnym                                                                       |
| React / Tailwind / shadcn / lucide                                                     | `src/components/**`, `src/styles/**`                                                                                                                                                                                               | Niski/średni; brak wiedzy o persystencji                                                                                                                                                                                | Brak deklaracji wymienialności                                                                                                                                   | Brak przecieku danych                                                                                    |
| Supabase CLI / SQL                                                                     | `supabase/**`, `scripts/db-types.mjs`                                                                                                                                                                                              | Nie dotyczy runtime aplikacji                                                                                                                                                                                           | Nie dotyczy                                                                                                                                                      | Narzędzie/build                                                                                          |

### 2.2 Dlaczego Supabase jest najgorszym przeciekiem

1. **Os (a) — najwięcej warstw i plików.** Jedyne porównywalne pod względem szerokości są Astro (framework, świadomie zamknięty) i React/Tailwind (tylko UI). Supabase jako jedyna _wymienna biblioteka integracyjna_ ma bezpośredni import lub wywołanie SDK w 29 plikach produkcyjnych i niejawny wpływ na kolejne 7, w tym na kontrakt JSON wysyłany do komponentu klienckiego.
2. **Os (b) — najwyższy koszt wymiany dziś.** Wymiana `@supabase/supabase-js`/`@supabase/ssr` na inny klient (np. własny klient HTTP do PostgREST albo inny dostawca DB) wymaga dziś dotknięcia wszystkich 13 stron, 8 tras API, middleware, modułu AI (`account-data.ts` ma 10 łańcuchów `.from(...)` w 12 funkcjach), logiki rekordów (`record-updates.ts`, `record-deletions.ts`, `records.ts`) i 15 plików testowych/pomocniczych. Dla kontrastu Gemini/Groq wymaga zmiany 2 adapterów i mapowania w 2 trasach.
3. **Os (c) — deklaracja vs kod.** Dokumenty nie żądają wymienialności Supabase, ale `AGENTS.md:7` i `README.md:223` budują oczekiwanie, że `src/lib/supabase.ts` jest granicą konfiguracji/sesji. W praktyce granica ta zwraca surowy `SupabaseClient<Database>` i typ `User`, przez co znajomość SDK rozlewa się na zewnątrz. Wartość projektu także zyska bezpośrednio na wyizolowaniu persystencji: reguły domenowe (`records.ts`) i grounding AI (`grounding.ts`) nie powinny znać składni PostgREST ani kodów SQLSTATE, a `ClientPicker` nie powinien znać nazwy kolumny `full_name`.

---

## KROK 3 — Diagnoza

### 3.1 Duplikacja łańcuchów zapytań

Ten sam wzorzec „policz + pobierz stronę” albo „pobierz jeden wiersz po id” jest powtórzony w kilkunastu miejscach, z różnymi listami kolumn, mapowaniem sortowań i obsługą błędów:

- **Lista klientów (count + strona + sort):** `src/pages/clients/index.astro:56-62` (count z `.or(clientSearchFilter(...))`), `:79-98` (select `id, full_name, phone, created_at, vehicle_count`, mapa sortowań na `full_name_sort`, `vehicle_count`, `created_at`, `id`, potem `.range((page-1)*25, page*25-1)`), `:108-111` (przepisanie `vehicle_count` → `vehicleCount`). Ten sam `clients_with_counts` widok i jego kolumny zna też `database.types.ts:77-88`.
- **Lista aut klienta i lista aut ogółem:** `src/pages/vehicles/index.astro:57-63`, `:80-113` (`.from("vehicles_with_owners")`, filtr `.or(vehicleSearchFilter(...))`, 8 wariantów sortowania z tie-breakerami `id`, `.range`), oraz `src/pages/clients/[id].astro:94-100`, `:117-143` (analogiczny count + lista z `vehicleSearchFilter` i `sort`). Oba pliki powtarzają tę samą logikę sortowań i paginacji.
- **Historia usług auta (count + filtry + lista + sort):** `src/pages/vehicles/[id].astro:157-176` (count z `.eq("vehicle_id")`, `.ilike("description", \`%${escapeLikePattern(filter.q)}%\`)`, `.gte/.lte("service_date", ...)`) i `:193-228`(lista z tymi samymi filtrami + 6 wariantów sortowania +`.range`). Te same zapytania do `services`są też w module AI:`src/lib/ai/account-data.ts:125-143`(stronicowanie),`:184-200`(prefiltrowanie`.or(serviceFilter)`), `:248-291`(dociąganie po`vehicle_id`/`id`).
- **Pojedynczy wiersz po `id`:** `src/pages/clients/[id].astro:73-77`, `src/pages/clients/[id]/edit.astro:72-76`, `src/pages/clients/[id]/delete.astro:39-43`, `src/pages/vehicles/[id]/edit.astro:68-72` i `:145-149`, `src/pages/vehicles/[id]/delete.astro:41-45`, `src/pages/services/[id]/edit.astro:89-93`, `src/pages/services/[id]/delete.astro:89-93`, `src/lib/record-updates.ts:19-24,42-52,70-75` (update + `.select("id").maybeSingle()`), `src/lib/record-deletions.ts:17,27,37` (delete + `.select("id").maybeSingle()`).
- **Kombobox / opcje klientów:** `src/pages/vehicles/new.astro:28` (`.order("full_name")`), `src/pages/vehicles/[id]/edit.astro:45-49` (`.order("full_name_sort").limit(CLIENT_SEARCH_LIMIT)`), `:68-72` (`fetchClientOption`), `src/pages/api/clients/search.ts:34-40` (filtr `.or(clientSearchFilter)` + `.order("full_name_sort").limit(20)`). Cztery warianty tego samego zapytania do `clients` o `(id, full_name, phone)`.
- **AI account data:** `src/lib/ai/account-data.ts:84-292` to praktycznie druga implementacja dostępu do tych samych tabel i widoków (stronicowanie `.range` z `AI_FETCH_PAGE_SIZE`, skanowanie do `AI_MAX_SCAN_ROWS`, filtry `.or`, zapytania relacyjne `fetchVehiclesByIds`/`fetchClientsByIds`, `fetchVehiclesByClientIds`, `fetchServicesByVehicleIds`, `abortSignal`), z własnymi typami wierszy w `src/lib/ai/types.ts:53-81`.

### 3.2 Typy biblioteki w sygnaturach domenowych i kontraktach wire

- **Sygnatury funkcji logiki aplikacji przyjmują `SupabaseClient<Database>`:** `src/lib/record-edit.ts:25,50,75`, `src/lib/record-updates.ts:15,38,66`, `src/lib/record-deletions.ts:16,26,36`, `src/lib/ai/account-data.ts:85,105,125,146,165,184,203,226,249,272,344,477`, `src/lib/ai/search.ts:16`. Domena rekordów i AI nie da się przetestować bez symulowania fluent API biblioteki — dlatego powstaje `src/test/supabase-query-stub.ts` (`:42-51`), a testy sprawdzają wywołania `.range/.order` (`src/lib/ai/account-data.test.ts:52-60,111-115`) i nazwę kolumny sortowania (`src/lib/client-search-route.test.ts:183`).
- **Typ SDK w globalnym kontrakcie:** `src/env.d.ts:3` definiuje `App.Locals.user` jako `import("@supabase/supabase-js").User | null`. Strony polegają na kształcie obiektu SDK: `dashboard.astro:18` czyta `user?.email`, middleware `:116` czyta `user?.id`.
- **Kontrakt wire API → wyspa kliencka używa nazwy kolumny DB:** `src/pages/api/clients/search.ts:34` wybiera `id, full_name, phone`, a `:50,57` zwraca surowy `data` w `{ clients: [...] }`; `src/components/records/ClientPicker.tsx:4-8,19,314` definiuje `ClientOption { id, full_name, phone }` i renderuje `client.full_name`. To dosłowny przeciek słownika persystencji przez granicę serwer → komponent kliencki. Dla porównania `src/lib/ai/grounding.ts:154-221` ręcznie mapuje te same kształty na `AiSource` z camelCase (`fullName`, `registrationNumber`, `serviceDate`), co pokazuje, że konwersja istnieje, ale jest lokalna i niekonsekwentna.
- **DTO modułu AI powielają kształt wierszy:** `src/lib/ai/types.ts:53-75` definiuje `ClientContextRow`/`VehicleContextRow`/`ServiceContextRow` z nazwami kolumn DB, mimo że generowane `Database` (`src/lib/database.types.ts:10,50,24`) ma te same pola. `serializeAccountData` (`grounding.ts:264-345`) serializuje surowe wiersze snake_case do kontekstu modelu, a `toClientRow`/`toVehicleRow`/`toServiceRow` (`:104-132`) ręcznie przepisują pola.

### 3.3 Wiedza SQL/PostgREST w domenie i walidacji UI

- **Składnia `.or()` i escaping LIKE w `src/lib/records.ts`:** `escapeLikePattern` (`:346-348`), `clientSearchFilter` (`:350-354`) i `vehicleSearchFilter` (`:356-360`) produkują stringi `full_name.ilike.%Jan%,phone.ilike.%Jan%`. Funkcja jest importowana przez moduł AI (`src/lib/ai/grounding.ts:19`), a `grounding.ts:245-262` buduje analogiczne filtry `.ilike` dla tabel `clients/vehicles/services` na podstawie `TABLE_SEARCH_COLUMNS` (`:67-71`) z nazwami kolumn `*_sort`.
- **Walidacja użytkownika wynika ze składni PostgREST:** `parseServiceFilter` odrzuca `*` (`records.ts:243`), a `parseListQuery` odrzuca znaki `[,"()*]` (`records.ts:273`), bo są znaczące w filtrze `.or()`; komunikat to `LIST_FILTER_INVALID_MESSAGE` (`records.ts:53`), a zachowanie jest udokumentowane w `README.md:245`. To reguła biznesowa/UX ukształtowana przez bibliotekę, nie przez domenę warsztatu.
- **Kody błędów Postgres/PostgREST w trasach i testach:** `readRecordErrorCode` (`records.ts:362-370`) czyta dowolne `error.code`, a `mapRecordError` (`:372-384`) mapuje `23505` na duplikat rejestracji (dla auta), `23503`/`42501` na brak rodzica. Trasy porównują surowe kody: `api/vehicles.ts:64` (`errorCode === "23505"`), `api/services.ts:63` (`"23503" || "42501"`). `src/lib/ai/account-data.ts:41` zwraca surowy `readRecordErrorCode(error)` jako `errorCode`; trasa AI loguje go dalej (`ask.ts:99-100`) z etykietą `provider: "supabase"` (`:99,108`).
- **Testy utrwalają surowe kody:** `record-updates.test.ts:167-181`, `record-deletions.test.ts:99,140,181`, `record-routes.test.ts:487,514,522`, `service-routes.test.ts:330`, `account-data.test.ts:321-329`, `records.test.ts:610-675`.

### 3.4 Auth i konfiguracja

- **Auth:** `src/lib/auth-errors.ts:9-32` zawiera kody i angielskie fragmenty komunikatów Supabase Auth; `:51-80` czyta `.code`/`.message` z obiektu błędu. Trasy auth wołają `supabase.auth.signInWithPassword` (`signin.ts:32`), `signUp` (`signup.ts:32`) i `signOut` (`signout.ts:19`); decyzja o przekierowaniu na `/auth/signin?info=confirm-email` zależy od `data.session` SDK (`signup.ts:39`). Middleware woła `supabase.auth.getUser()` (`middleware.ts:107`).
- **Surowe błędy SDK w logach:** `signin.ts:35`, `signup.ts:35`, `signout.ts:22` i `middleware.ts:148` logują `...serializeError(error)` dla błędów pochodzących z SDK; `AGENTS.md:16` zakazuje logowania pól mogących zawierać PII z błędów PostgREST, a te same dotyczą błędów auth. ACL powinien tłumaczyć błąd biblioteki na bezpieczny kod domenowy przed Loggerem.
- **Konfiguracja:** `src/lib/config-status.ts:1,12-20` czyta sekrety i buduje status „Supabase” wyświetlany w `Layout.astro:23-36`; `src/lib/supabase.ts:3,6-9` sprawdza obecność sekretów i zwraca `null`. `AGENTS.md:7` wymaga obsłużenia `null` i niewołania `.auth` na potencjalnie pustym kliencie — ten warunek jest dziś powtórzony w każdej stronie/trasie (`index.astro:13-27`, `clients/index.astro:28`, `api/clients.ts:41-45`, `middleware.ts:102-111`, …).

### 3.5 Ryzyko wycieku biblioteki serwerowej do bundla klienta

- **Stan obecny: brak aktywnego wycieku.** `src/components/**` nie importuje `@supabase/*` ani `@/lib/supabase` (weryfikacja grep w warstwie komponentów); `ClientPicker` dostaje wyłącznie JSON z API (`ClientPicker.tsx:4-8,75`), a `AskPanel` importuje tylko moduły client-safe. `src/lib/ai/guardrails.test.ts:9-17` i `scripts/check-bundle.mjs:36` pilnują zakazanych ścieżek serwerowych w grafie klienta.
- **Ryzyko strukturalne jest jednak realne:** strony i API posługują się surowymi wierszami oraz typami `Database`; kontrakt komponentu `ClientPicker` zależy od nazwy kolumny `full_name` (`ClientPicker.tsx:4-8,314`), więc zmiana kolumny lub przełączenie na inny kształt wymaga zmiany komponentu klienckiego. Gdyby ktoś dodał do `ClientOption` typ z `database.types.ts` albo `pick`-a z pełnego wiersza, granica klient/serwer pękłaby także typowo. Wymuszenie portów i DTO domenowych usuwa tę pokusę i utrzymuje `@supabase/*` wyłącznie po stronie serwera w katalogu adaptera.

### 3.6 Testy i koszt utrzymania

- `src/test/supabase-query-stub.ts:42-51,112` odtwarza 12 metod fluent API query buildera i rzutuje obiekt na `SupabaseClient<Database>`; testy tras mockują `@/lib/supabase` (`middleware.test.ts:3`, `auth-routes.test.ts:5`, `client-search-route.test.ts:5`, `record-routes.test.ts:11`, `service-routes.test.ts:11`, `ai-ask-route.test.ts:16`, `ai-ask-route.integration.test.ts:14`). Każda zmiana w SDK lub w sposobie budowania zapytań wymaga zmiany testów, choć reguły domenowe się nie zmieniają.
- `src/lib/logging-static.test.ts:127-154,229-231` wymusza, by `errorCode` w logach pochodziło z `readRecordErrorCode(...) ?? undefined` albo `result.errorCode`. To dobra bariera PII, ale dziś wiąże trasy rekordów z nazwą funkcji PostgREST; po refaktorze powinna akceptować `errorCode` z wyniku portu (mechanizm `result.errorCode` już przewidziany w `:229-230`).

### 3.7 Deklaracje wymienialności a kod (podsumowanie)

- Dla **Gemini/Groq** deklaracja z `01-domain-distillation.md:85` i `AGENTS.md:15` **jest dotrzymana**: providerzy są za wspólnym `ProviderResult<T>` (`src/lib/ai/types.ts:49-51`), z własnymi adapterami `src/lib/ai/gemini.ts` i `src/lib/ai/groq.ts`, bez SDK. Jedyne niedociągnięcie: nazwy providerów (`"gemini"`, `"groq"`) i `"supabase"` pojawiają się w logach tras (`ask.ts:99,108,117-135`, `transcribe.ts:113-148`) — to kosmetyczny wyciek modelu providera do warstwy API, nie główny problem.
- Dla **Supabase** nie ma deklaracji wymienialności, ale też nie ma żadnej realnej granicy: `src/lib/supabase.ts:6-22` jest jedynym miejscem tworzenia klienta, lecz zwraca surowy obiekt SDK, więc `AGENTS.md:7` i `README.md:223` opisują jedynie bootstrap konfiguracji/cookies, nie ACL. To największy rozjazd między oczekiwanym „jednym punktem” a rzeczywistym rozproszeniem wiedzy o bibliotece (36 plików produkcyjnych).

---

## KROK 4 — Projekt ACL

### 4.1 Kierunek zależności

```
src/pages/**  ──┐
src/components/** ──┤   (znają tylko DTO domenowe i wąskie porty)
src/middleware.ts ──┤
src/lib/ai/** ──────┤
                    ▼
           src/lib/domain/**            ← encje, value objecty, porty, wyniki, DTO (czyste, bez SDK)
                    ▲
                    │ implementują
           src/lib/infrastructure/supabase/**   ← JEDYNE miejsce z @supabase/*, Database, PostgREST/Auth
                    │
                    ▼
            Supabase (PostgreSQL + Auth + RLS)
```

**Zasady twarde:**

1. `@supabase/supabase-js`, `@supabase/ssr`, typy `Database` i `astro:env/server` z sekretami Supabase występują wyłącznie w `src/lib/infrastructure/supabase/**` (w tym `client.ts` przeniesiony z `src/lib/supabase.ts` i przeniesiony `database.types.ts`).
2. Encje/value objecty w `src/lib/domain/**` nie importują pakietu SDK. Przyjmują **strukturalne** kształty wierszy/obiektów (`ClientPersistenceRow`, `{ id, email }` użytkownika) — fabryka `fromPersistence`/`fromIdentity` jest jedynym miejscem, które tłumaczy nazwy kolumn/kształt SDK na język domeny.
3. Porty opisują przypadki użycia domeny (lista z filtrem, zapis, usunięcie, wyszukiwanie, sesja), a nie query builder. Nie ma metod typu `select`, `where`, `from`, `or`, `range`.
4. Porty zwracają domenowe wyniki (`Result<T>`, `Page<T>`, kody błędów domenowych) — surowe kody SQLSTATE, obiekty błędów SDK i wiersze PostgREST nie opuszczają adaptera.
5. RLS pozostaje jedyną granicą izolacji danych (`AGENTS.md:10`, `context/archive/2026-12-12-owner-scoped-data-baseline/plan-brief.md:11` — klient działa na anon key i cookies, więc RLS jest jedyną granicą izolacji). Port nie przyjmuje `user_id`; adapter używa wyłącznie klienta per-request z cookies (nigdy service role).
6. `null`/brak konfiguracji jest obsługiwany przez kompozycję (`RequestServices | null`), a nie przez metody portów.

### 4.2 Encje i value objecty — jedyne miejsce wiedzy o kształcie persystencji

Docelowe moduły czyste (bez `@supabase/*`, bez `astro:env/server`, bez typu `Database`):

```
src/lib/domain/
  identity.ts           # OwnerId, ClientId, VehicleId, ServiceId (typy markowane; walidacja UUID)
  result.ts             # Result<T>, Page<T>, DomainErrorCode, AuthFailureReason
  owner.ts              # Owner (z tożsamości auth)
  client.ts             # Client, ClientListItem, ClientOption + ClientPersistenceRow/ClientWithCountRow
  vehicle.ts            # Vehicle, RegistrationNumber, VehicleListItem, VehicleDetails + wiersze widoków
  service.ts            # ServiceRecord, ServiceDate, ServiceDescription, ServiceListItem + ServiceRow
  account-snapshot.ts   # AccountSnapshot (klienci/auta/usługi) + AccountSnapshotRow
  ports.ts              # AuthPort, ClientsPort, VehiclesPort, ServicesPort, OverviewPort, AccountSnapshotPort
```

#### 4.2.1 `Client` + `ClientListItem` + `ClientOption` (pseudokod)

```ts
// src/lib/domain/client.ts
export type ClientId = string & { readonly __brand: "ClientId" };

// Jedyny opis kształtu wiersza tabeli clients — prywatny wobec encji
export interface ClientPersistenceRow {
  id: string;
  full_name: string;
  phone: string;
  created_at: string;
}

// Wiersz widoku clients_with_counts (nazwa widoku i kolumny tylko tutaj)
export interface ClientWithCountRow extends ClientPersistenceRow {
  vehicle_count: number | null;
}

export class Client {
  private constructor(
    readonly id: ClientId,
    readonly fullName: string,
    readonly phone: string,
    readonly createdAt: Date,
  ) {}

  // konwersja z persystencji / obiektu zwróconego przez bibliotekę (strukturalnie)
  static fromPersistence(row: ClientPersistenceRow): Client {
    return new Client(
      parseClientId(row.id),
      FullName.fromPersistence(row.full_name).value,
      PhoneNumber.fromPersistence(row.phone).value,
      parseTimestamp(row.created_at),
    );
  }

  // konwersja do zapisu; user_id NIE występuje — ustawia je domyślna wartość auth.uid() w DB
  toInsertRow(): Pick<ClientPersistenceRow, "full_name" | "phone"> {
    return { full_name: this.fullName, phone: this.phone };
  }

  toUpdateRow(): Pick<ClientPersistenceRow, "full_name" | "phone"> {
    return this.toInsertRow();
  }

  // operacja domenowa
  rename(fullName: string, phone: string): Client {
    return new Client(this.id, FullName.parse(fullName).value, PhoneNumber.parse(phone).value, this.createdAt);
  }
}

export class ClientListItem {
  private constructor(
    readonly id: ClientId,
    readonly fullName: string,
    readonly phone: string,
    readonly createdAt: Date,
    readonly vehicleCount: number,
  ) {}

  static fromPersistence(row: ClientWithCountRow): ClientListItem {
    return new ClientListItem(
      parseClientId(row.id),
      row.full_name,
      row.phone,
      parseTimestamp(row.created_at),
      row.vehicle_count ?? 0,
    );
  }
}

export interface ClientOptionDto {
  id: ClientId;
  fullName: string;
  phone: string;
}
```

#### 4.2.2 `Vehicle` + `RegistrationNumber` (pseudokod)

```ts
// src/lib/domain/vehicle.ts
export class RegistrationNumber {
  private constructor(readonly value: string) {}

  static parse(raw: string): RegistrationNumber | null {
    const value = raw.trim();
    return value.length >= 1 && value.length <= 16 ? new RegistrationNumber(value) : null;
  }

  // ta sama normalizacja co unikalny indeks DB: upper + usunięcie spacji i myślników
  // (supabase/migrations/20261215110307_clients_and_vehicles.sql:53-56)
  get normalizedKey(): string {
    return this.value.toUpperCase().replace(/[\s-]/g, "");
  }

  toString(): string {
    return this.value;
  }
}

export interface VehiclePersistenceRow {
  id: string;
  client_id: string;
  make: string;
  model: string;
  registration_number: string;
  created_at: string;
}

export interface VehicleWithOwnerRow extends VehiclePersistenceRow {
  client_name: string; // kolumna widoku vehicles_with_owners
}

export class Vehicle {
  private constructor(
    readonly id: VehicleId,
    readonly clientId: ClientId,
    readonly make: string,
    readonly model: string,
    readonly registrationNumber: RegistrationNumber,
    readonly createdAt: Date,
  ) {}

  static fromPersistence(row: VehiclePersistenceRow): Vehicle {
    /* mapowanie pól i VO */
  }

  toInsertRow(): { client_id: string; make: string; model: string; registration_number: string } {
    return {
      client_id: this.clientId,
      make: this.make,
      model: this.model,
      registration_number: this.registrationNumber.toString(),
    };
  }

  toUpdateRow(): { client_id: string; make: string; model: string; registration_number: string } {
    return this.toInsertRow();
  }

  reassignTo(clientId: ClientId): Vehicle {
    /* operacja domenowa: zmiana właściciela auta */
  }
}

export class VehicleListItem {
  static fromPersistence(row: VehicleWithOwnerRow): VehicleListItem {
    // ownerName ← row.client_name, registrationNumber ← RegistrationNumber.parse(row.registration_number)
  }
}
```

`VehicleDetails` (dla stron `/vehicles/[id]`, form usług, edycji/usuwania) jest gotowym modelem odczytu: `{ id, clientId, make, model, registrationNumber, ownerName: string | null, createdAt: Date }`. Adapter składa go z auta i opcjonalnie właściciela (obecne zapytanie `vehicles/[id].astro:250`, `services/new.astro:73-77`, `services/[id]/edit.astro:69-73`, `services/[id]/delete.astro:69-73`).

#### 4.2.3 `ServiceRecord` + `ServiceDate` + `ServiceDescription` (pseudokod)

```ts
// src/lib/domain/service.ts
export class ServiceDate {
  private constructor(readonly iso: string) {}

  // reguła domenowa: format YYYY-MM-DD, poprawna data kalendarzowa, nie późniejsza niż dziś (Europe/Warsaw)
  static parse(raw: string, todayIso: string): ServiceDate | null {
    /* ... */
  }
  static fromPersistence(raw: string): ServiceDate {
    /* ... */
  }
  toString(): string {
    return this.iso;
  }
}

export class ServiceDescription {
  private constructor(readonly value: string) {}

  static parse(raw: string): ServiceDescription | null {
    const value = raw.trim();
    return value.length >= 1 && value.length <= 2000 ? new ServiceDescription(value) : null;
  }
  static fromPersistence(raw: string): ServiceDescription {
    return new ServiceDescription(raw);
  }
  toString(): string {
    return this.value;
  }
}

export interface ServicePersistenceRow {
  id: string;
  vehicle_id: string;
  service_date: string;
  description: string;
  created_at: string;
}

export class ServiceRecord {
  private constructor(
    readonly id: ServiceId,
    readonly vehicleId: VehicleId,
    readonly serviceDate: ServiceDate,
    readonly description: ServiceDescription,
    readonly createdAt: Date,
  ) {}

  static fromPersistence(row: ServicePersistenceRow): ServiceRecord {
    /* ... */
  }

  toInsertRow(): { vehicle_id: string; service_date: string; description: string } {
    return {
      vehicle_id: this.vehicleId,
      service_date: this.serviceDate.toString(),
      description: this.description.toString(),
    };
  }

  toUpdateRow(): { service_date: string; description: string } {
    return { service_date: this.serviceDate.toString(), description: this.description.toString() };
  }

  edit(serviceDate: ServiceDate, description: ServiceDescription): ServiceRecord {
    return new ServiceRecord(this.id, this.vehicleId, serviceDate, description, this.createdAt);
  }
}

export class ServiceListItem {
  static fromPersistence(row: ServicePersistenceRow): ServiceListItem {
    /* camelCase gotowe dla UI */
  }
}
```

#### 4.2.4 `Owner` i `AccountSnapshot` (pseudokod)

```ts
// src/lib/domain/owner.ts
export class Owner {
  private constructor(
    readonly id: OwnerId,
    readonly email: string,
  ) {}

  // akceptuje strukturalny kształt obiektu auth (bez importu User z SDK)
  static fromIdentity(identity: { id?: string | null; email?: string | null } | null): Owner | null {
    if (!identity?.id) return null;
    return new Owner(parseOwnerId(identity.id), identity.email ?? "");
  }
}

// src/lib/domain/account-snapshot.ts
export class AccountSnapshot {
  private constructor(
    readonly clients: readonly Client[],
    readonly vehicles: readonly Vehicle[],
    readonly services: readonly ServiceRecord[],
    readonly limited: boolean,
  ) {}

  static fromPersistence(input: {
    clients: ClientPersistenceRow[];
    vehicles: VehiclePersistenceRow[];
    services: ServicePersistenceRow[];
    limited: boolean;
  }): AccountSnapshot {
    return new AccountSnapshot(
      input.clients.map(Client.fromPersistence),
      input.vehicles.map(Vehicle.fromPersistence),
      input.services.map(ServiceRecord.fromPersistence),
      input.limited,
    );
  }

  hasAnyData(): boolean {
    return this.clients.length > 0 || this.vehicles.length > 0 || this.services.length > 0;
  }
}
```

**Dlaczego to spełnia wymóg „jedynego miejsca wiedzy o kształcie zależności”:**

- kolumny DB (`full_name`, `vehicle_count`, `client_id`, `registration_number`, `service_date`, `created_at`, `client_name`) występują tylko w modułach encji (w typach `*PersistenceRow` i `fromPersistence`/`toInsertRow`) — nigdy w stronach, trasach, komponentach ani module AI;
- reguły domenowe (zakresy długości, data `≤ dziś`, normalizacja rejestracji do porównania unikalności) są w encjach/VO, a nie w walidacji formularzy i indeksach DB osobno;
- `user_id` i `*_sort` nigdy nie wchodzą do modelu domenowego (są wewnętrzną sprawą DB/RLS; sortowanie reprezentuje domenowy `ClientSort`/`VehicleSort`/`ServiceSort`, a adapter tłumaczy go na `full_name_sort`, `vehicle_sort` itd.);
- mapowanie na typy biblioteki (np. `User → Owner`, wiersz zwrócony przez Supabase → `*PersistenceRow` → encja) odbywa się w fabrykach encji i adapterze; pakiet SDK nie jest importowany w domenie, więc spełniamy kryterium grepa z KROKU 6.

### 4.3 Wąskie porty domenowe (sygnatury)

```ts
// src/lib/domain/result.ts
export type DomainErrorCode =
  | "duplicate_registration" // 23505 na vehicles (i inne unikalności)
  | "parent_not_found" // 23503 / 42501 (brak rodzica lub odmowa RLS przy zapisie)
  | "not_found" // 0 wierszy (także wiersz ukryty przez RLS)
  | "unavailable" // brak połączenia / 5xx / błąd dostawcy
  | "timeout" // przerwanie przez AbortSignal / deadline
  | "unexpected";

export type Result<T> = { ok: true; value: T } | { ok: false; errorCode: DomainErrorCode };
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type AuthFailureReason =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "user_already_exists"
  | "weak_password"
  | "rate_limited"
  | "signup_disabled"
  | "validation_failed"
  | "session_expired"
  | "session_not_found"
  | "unavailable"
  | "unexpected";

export type AuthResult = { ok: true } | { ok: false; errorCode: AuthFailureReason };

export interface ClientListQuery {
  filter: string;
  sort: ClientSort;
  page: number;
  pageSize: number;
}
export interface VehicleListQuery {
  filter: string;
  sort: VehicleSort;
  page: number;
  pageSize: number;
}
export interface ServiceHistoryQuery {
  vehicleId: VehicleId;
  filter: { text: string; from: string; to: string };
  sort: ServiceSort;
  page: number;
  pageSize: number;
}
export interface NewClientInput {
  fullName: string;
  phone: string;
}
export interface NewVehicleInput {
  clientId: string;
  make: string;
  model: string;
  registrationNumber: string;
}
export interface NewServiceInput {
  vehicleId: string;
  serviceDate: string;
  description: string;
}
```

```ts
// src/lib/domain/ports.ts — wąskie interfejsy domenowe (bez śladu SDK/PostgREST)

export interface AuthPort {
  currentOwner(): Promise<Owner | null>; // weryfikuje sesję po stronie serwera
  signIn(input: { email: string; password: string }): Promise<AuthResult>;
  signUp(input: { email: string; password: string }): Promise<Result<{ sessionEstablished: boolean }>>;
  signOut(): Promise<AuthResult>;
}

export interface ClientsPort {
  list(query: ClientListQuery): Promise<Result<Page<ClientListItem>>>;
  get(id: ClientId): Promise<Result<Client | null>>;
  options(query: { text: string; limit: number | null }): Promise<Result<ClientOptionDto[]>>;
  create(input: NewClientInput): Promise<Result<{ id: ClientId }>>;
  update(id: ClientId, input: { fullName: string; phone: string }): Promise<Result<null>>;
  delete(id: ClientId): Promise<Result<null>>;
}

export interface VehiclesPort {
  list(query: VehicleListQuery): Promise<Result<Page<VehicleListItem>>>;
  listByClient(clientId: ClientId, query: VehicleListQuery): Promise<Result<Page<VehicleListItem>>>;
  getDetails(id: VehicleId): Promise<Result<VehicleDetails | null>>;
  create(input: NewVehicleInput): Promise<Result<{ id: VehicleId }>>;
  update(id: VehicleId, input: NewVehicleInput): Promise<Result<null>>;
  delete(id: VehicleId): Promise<Result<null>>;
}

export interface ServicesPort {
  listForVehicle(query: ServiceHistoryQuery): Promise<Result<Page<ServiceListItem>>>;
  get(id: ServiceId): Promise<Result<ServiceRecord | null>>;
  create(input: NewServiceInput): Promise<Result<{ id: ServiceId; vehicleId: VehicleId }>>;
  update(id: ServiceId, input: { serviceDate: string; description: string }): Promise<Result<null>>;
  delete(id: ServiceId): Promise<Result<null>>;
}

export interface OverviewPort {
  hasAnyData(): Promise<Result<boolean>>; // strona główna: czy istnieje choć jeden klient/auto/usługa
}

export interface AccountSnapshotPort {
  loadForQuestion(input: { question: string; signal?: AbortSignal }): Promise<Result<AccountSnapshot>>;
}

// kompozycja per request; null = brak wymaganej konfiguracji (zachowuje dzisiejszą gałąź createClient() === null)
export interface RequestServices {
  auth: AuthPort;
  clients: ClientsPort;
  vehicles: VehiclesPort;
  services: ServicesPort;
  overview: OverviewPort;
  accountSnapshot: AccountSnapshotPort;
}
```

**Uwagi projektowe do portów:**

- To **sześć wąskich portów** zamiast jednego „super-repozytorium”: strona/usługa zależy tylko od portu, którego używa. Każda metoda odpowiada istniejącemu przypadkowi użycia (np. `ClientsPort.list` zastępuje ręczne count+range+sort z `clients/index.astro:56-113`; `ClientsPort.options` zastępuje cztery warianty `clients` z `vehicles/new.astro:28`, `vehicles/[id]/edit.astro:45-49,68-72`, `api/clients/search.ts:34-40`).
- `Page<T>` przenosi `total` i `page`; adapter zachowuje dotychczasową semantykę „strona poza zakresem → pusta lista + total” (`clients/index.astro:75-77`, `vehicles/index.astro:76-78`, `vehicles/[id].astro:189-191`). Dzięki temu strony nie muszą znać `.range()` ani `count: "exact", head: true`.
- `VehiclesPort.getDetails` zwraca właściciela razem z autem, więc strony usług i auto-detail nie powtarzają zapytań `.from("clients").select("full_name")` (`vehicles/[id].astro:250`, `services/new.astro:73-77`, `services/[id]/edit.astro:69-73`, `services/[id]/delete.astro:69-73`).
- `AccountSnapshotPort` zastępuje `loadAccountData(supabase, question, signal)` (`account-data.ts:476-549`) i `RunGroundedSearchInput.supabase` (`search.ts:16`); wynikiem jest encja/migawka domenowa, nie `AccountData` z surowymi wierszami.
- `OverviewPort.hasAnyData` zastępuje trzy równoległe zapytania `select("id").limit(1)` w `index.astro:25-27`; adapter może je wykonać wewnętrznie w dowolny sposób (trzy zapytania lub RPC), a strona nadal dostaje `Result<boolean>`.

### 4.4 Adaptery i kompozycja (jedyny katalog znający Supabase)

```
src/lib/infrastructure/supabase/
  client.ts                 # przeniesiony src/lib/supabase.ts: createServerClient, cookie getAll/setAll, env
  database.types.ts         # przeniesiony generowany plik (opcjonalnie; patrz 4.6 i 6.3)
  filters.ts                # składnia PostgREST .or(), escaping LIKE, mapowanie ClientSort/VehicleSort/ServiceSort → kolumny *_sort/id
  errors.ts                 # PostgREST/SQLSTATE/AbortError → DomainErrorCode (readRecordErrorCode zostaje tu)
  auth-adapter.ts           # SupabaseAuthAdapter implements AuthPort
  clients-adapter.ts        # SupabaseClientsAdapter implements ClientsPort
  vehicles-adapter.ts       # SupabaseVehiclesAdapter implements VehiclesPort
  services-adapter.ts       # SupabaseServicesAdapter implements ServicesPort
  overview-adapter.ts       # SupabaseOverviewAdapter implements OverviewPort
  account-snapshot-adapter.ts # SupabaseAccountSnapshotAdapter implements AccountSnapshotPort
  status.ts                 # przeniesiony config-status.ts (env + opis Supabase)

src/lib/infrastructure/
  request-services.ts       # neutralny composition root: składa Supabase*Adapter w RequestServices | null
  status.ts                 # neutralna lista statusów konfiguracji (deleguje do supabase/status.ts)
```

Poza katalogiem `src/lib/infrastructure/supabase/**` nie ma żadnego importu `@supabase/*`, `Database` ani sekretów Supabase. `src/middleware.ts` tworzy `RequestServices` na początku żądania przez neutralny `src/lib/infrastructure/request-services.ts` i zapisuje w `context.locals.services` (typ w `src/env.d.ts`), więc **strony i trasy API nie importują nawet katalogu adaptera** — dostają porty przez `Astro.locals.services`. Przy wymianie biblioteki zmienia się zawartość `src/lib/infrastructure/supabase/**` oraz jednolinijkowe podpięcie w `src/lib/infrastructure/request-services.ts`/`status.ts` (warstwa infrastruktury), a strony, API, UI i SQL pozostają nietknięte.

#### 4.4.1 Pseudokod adaptera klientów (wzorzec dla pozostałych)

```ts
// src/lib/infrastructure/supabase/clients-adapter.ts
export class SupabaseClientsAdapter implements ClientsPort {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async list(query: ClientListQuery): Promise<Result<Page<ClientListItem>>> {
    try {
      let countQuery = this.db.from("clients_with_counts").select("id", { count: "exact", head: true });

      if (query.filter) countQuery = countQuery.or(clientFilter(clientsFilterColumns, query.filter));

      const { count, error: countError } = await countQuery;
      if (countError) return failure(toDomainError(countError));

      const total = count ?? 0;
      const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
      if (total > 0 && query.page > totalPages) {
        return { ok: true, value: { items: [], total, page: query.page, pageSize: query.pageSize } };
      }

      let dataQuery = this.db.from("clients_with_counts").select("id, full_name, phone, created_at, vehicle_count");

      if (query.filter) dataQuery = dataQuery.or(clientFilter(clientsFilterColumns, query.filter));

      dataQuery = applyClientSort(dataQuery, query.sort); // mapowanie domenowego sortu na pełne uporządkowanie z id

      const { data, error } = await dataQuery.range((query.page - 1) * query.pageSize, query.page * query.pageSize - 1);
      if (error) return failure(toDomainError(error));

      return {
        ok: true,
        value: {
          items: (data ?? []).map(ClientListItem.fromPersistence), // jedyne wejście do nazw kolumn
          total,
          page: query.page,
          pageSize: query.pageSize,
        },
      };
    } catch (error) {
      return failure(toDomainError(error));
    }
  }

  async create(input: NewClientInput): Promise<Result<{ id: ClientId }>> {
    const row = Client.fromNewInput(input).toInsertRow();
    const { data, error } = await this.db.from("clients").insert(row).select("id").single();
    if (error) return failure(toDomainError(error, "client"));
    return { ok: true, value: { id: parseClientId(data.id) } };
  }

  // update/delete: .update(...).eq("id", id).select("id").maybeSingle(); null → { ok: false, errorCode: "not_found" }
}
```

Adapter AI (pseudokod skrócony):

```ts
// src/lib/infrastructure/supabase/account-snapshot-adapter.ts
export class SupabaseAccountSnapshotAdapter implements AccountSnapshotPort {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async loadForQuestion({ question, signal }: { question: string; signal?: AbortSignal }) {
    const effectiveSignal = signal ?? new AbortController().signal;
    try {
      // 1) zachowane stronicowanie .range() i limity z config.ts (AI_FETCH_PAGE_SIZE / AI_MAX_SCAN_ROWS)
      // 2) przy przekroczeniu limitu: prefiltrowanie po extractSearchTerms(question) przez filters.ts
      // 3) dociąganie relacji po id (fetchVehiclesByIds/fetchClientsByIds/fetchVehiclesByClientIds/fetchServicesByVehicleIds)
      // 4) każdy błąd SDK → toDomainError(error), AbortError → { ok:false, errorCode:"timeout" }
      const snapshot = AccountSnapshot.fromPersistence({ clients, vehicles, services, limited });
      return { ok: true as const, value: snapshot };
    } catch (error) {
      return failure(toDomainError(error));
    }
  }
}
```

`AuthPort` adapter:

```ts
export class SupabaseAuthAdapter implements AuthPort {
  constructor(private readonly db: SupabaseClient<Database>) {}

  async currentOwner(): Promise<Owner | null> {
    const { data } = await this.db.auth.getUser(); // getUser() weryfikuje sesję po stronie serwera
    return Owner.fromIdentity(data.user);
  }

  async signIn({ email, password }): Promise<AuthResult> {
    const { error } = await this.db.auth.signInWithPassword({ email: email.trim(), password });
    return error ? { ok: false, errorCode: toAuthFailure(error) } : { ok: true };
  }

  async signUp({ email, password }): Promise<Result<{ sessionEstablished: boolean }>> {
    const { data, error } = await this.db.auth.signUp({ email: email.trim(), password });
    if (error) return { ok: false, errorCode: toAuthFailure(error) };
    return { ok: true, value: { sessionEstablished: data.session !== null } };
  }

  async signOut(): Promise<AuthResult> {
    /* analogicznie */
  }
}
```

### 4.5 Mapowanie błędów i logowanie (tłumaczenie w ACL, nie w UI/API)

| Sygnał biblioteki (tylko w adapterze)                                                                                                     | Miejsce mapowania                                                                   | Wynik domenowy                                       | Komunikat/HTTP w warstwie wyżej                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| PostgREST `error.code === "23505"` na `vehicles`                                                                                          | `errors.ts` (na podstawie kontekstu `context: "client" \| "vehicle" \| "service"`)  | `{ ok: false, errorCode: "duplicate_registration" }` | `DUPLICATE_REGISTRATION_MESSAGE`, redirect `?error=` (dziś `api/vehicles.ts:64-70` porównuje `"23505"`)                       |
| `23503` lub `42501` (FK / RLS with check)                                                                                                 | `errors.ts`                                                                         | `{ ok: false, errorCode: "parent_not_found" }`       | `CLIENT_NOT_FOUND_MESSAGE` (dla aut/klientów) lub `VEHICLE_NOT_FOUND_MESSAGE` (dla usług) — zgodnie z `records.ts:379-381`    |
| `maybeSingle()` zwraca `data === null`, `error === null`                                                                                  | adapter metod `update/delete`                                                       | `{ ok: false, errorCode: "not_found" }`              | `notFound = true` / HTTP 404 lub 303 zależnie od strony (`record-updates.ts:34,62,85`, `record-deletions.ts:23,33,43`)        |
| `AbortError` / `signal.aborted`                                                                                                           | `account-snapshot-adapter.ts` (`queryError` z `account-data.ts:32-42` przeniesione) | `{ ok: false, errorCode: "timeout" }`                | `GroundedSearchError { kind: "timeout", source: "data" }`, HTTP 504 (`search.ts:47-51`, `ask.ts:105-111`)                     |
| Błąd sieci / 5xx biblioteki                                                                                                               | `errors.ts`                                                                         | `{ ok: false, errorCode: "unavailable" }`            | HTTP 500/503 + komunikat ogólny; w AI `AI_DATA_FAILED_MESSAGE`                                                                |
| Nieznany kod błędu                                                                                                                        | `errors.ts`                                                                         | `{ ok: false, errorCode: "unexpected" }`             | `RECORD_SAVE_FAILED_MESSAGE` / `AI_ANSWER_FAILED_MESSAGE`                                                                     |
| Auth: `error.code === "invalid_credentials"` / `"invalid_grant"` / fragmenty `Invalid login credentials`                                  | `auth-adapter.ts` (`toAuthFailure`, przeniesione z `auth-errors.ts:9-32,51-80`)     | `{ ok: false, errorCode: "invalid_credentials" }`    | `auth-errors.ts` (już tylko mapa `AuthFailureReason → polski komunikat` + allowlista `?error=`)                               |
| Auth: `email_not_confirmed`, `user_already_exists`, `weak_password`, `over_request_rate_limit`, `session_expired`, `session_not_found`, … | `auth-adapter.ts`                                                                   | odpowiedni `AuthFailureReason`                       | komunikat PL z `auth-errors.ts`                                                                                               |
| Auth: `signUp` zwraca `data.session === null` (potwierdzenie e-mail włączone)                                                             | `auth-adapter.ts`                                                                   | `{ ok: true, value: { sessionEstablished: false } }` | redirect `/auth/signin?info=confirm-email` (`signup.ts:39` — decyzja o URL w warstwie API, fakt `sessionEstablished` z portu) |

**Logowanie:** trasy i strony logują wyłącznie `errorCode` z wyniku portu (`result.errorCode`, już wspierane przez `logging-static.test.ts:147-154,229-231`) — bez `serializeError(error)` na błędach SDK (`signin.ts:35`, `signup.ts:35`, `signout.ts:22`, `middleware.ts:148`). Adapter może wyciągać surowy kod tylko wewnętrznie do mapowania; nie może logować `error.message`, `details`, `hint` (mogą zawierać PII, np. numer rejestracyjny — `AGENTS.md:16`). W AI trasy logują `provider` jako wartość neutralną dla dostawcy danych (np. `"records"` zamiast `"supabase"` — `ask.ts:99,108`) albo tylko `operation`/`errorCode`; provider Gemini/Groq zostaje bez zmian.

### 4.6 Otwarte pytania zależne od kontraktu biblioteki — rozstrzygnięcia i miejsce zakodowania

Rozstrzygnięcia wynikają z udokumentowanego kontraktu `@supabase/ssr` / `@supabase/supabase-js` / PostgREST (m.in. cookies SSR przez `getAll`/`setAll`, `getUser()` weryfikujące JWT z serwerem Auth, `signUp` zwracające `data.session: null`, gdy wymagane jest potwierdzenie e-mail, składnia filtrów `.or()` i `maybeSingle()` przy braku wiersza). Każda decyzja jest kodowana w ACL/adapterze lub w typach domenowych — nigdy w warstwie API/UI:

| Pytanie zależne od Supabase                             | Rozstrzygnięcie (na podstawie kontraktu/documentacji SDK/SSR)                                                                                                                                                                                                                                                                                                                                                                                                                              | Gdzie zakodować                                                                                              |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `auth.getUser()` czy `getSession()` w middleware?       | Zostaje `getUser()` — weryfikuje JWT z serwerem Auth (tak jak dziś `middleware.ts:107`); `getSession()` czyta cookie bez weryfikacji i nie powinno być używane do ochrony tras.                                                                                                                                                                                                                                                                                                            | `SupabaseAuthAdapter.currentOwner()` w `auth-adapter.ts`; middleware woła tylko `auth.currentOwner()`        |
| Czy `signUp` utworzył sesję?                            | `data.session !== null` zwracane jako domena `sessionEstablished: boolean`; decyzja o redirectzie w trasie, ale fakt sesji pochodzi z portu.                                                                                                                                                                                                                                                                                                                                               | `auth-adapter.ts` (mapowanie) + `src/lib/domain/result.ts` (typ)                                             |
| Jak obsłużyć `setAll` i nagłówki cache `@supabase/ssr`? | Znane ograniczenie: biblioteka przekazuje nagłówki cache do `setAll`, obecny `src/lib/supabase.ts:15-19` je pomija, a Astro 7 nie udostępnia `context.response` w middleware (`context/archive/2026-12-14-observability-baseline/plan-brief.md:55`, `plan.md:32,339`). Nie zmieniamy cookies w trasach; cała obsługa cookies zostaje w jednym `client.ts` (przeniesionym); ewentualna poprawka cache to osobny temat w `client.ts`, nie w API.                                             | `src/lib/infrastructure/supabase/client.ts` (`cookies.getAll`/`setAll`)                                      |
| Składnia filtrów `.or()` i znaki `, " ( ) *`            | PostgREST traktuje przecinki/nawiasy w filtrze jako składnię; wartości ze znakami specjalnymi wymagają escapowania/cudzysłowów. W refaktorze **zachowujemy dotychczasową walidację UX** (`records.ts:243,270-278`, `README.md:245`) dla pełnej zgodności zachowań, ale budowa i escaping filtrów przenoszą się do `filters.ts` w adapterze. Ewentualne poluzowanie walidacji (np. przez parametryzowane RPC) to osobna decyzja produktowa po stronie domenowej walidacji, nie warstwy API. | `filters.ts` (składnia PostgREST) + `parseListQuery`/`parseServiceFilter` w `src/lib/records.ts` (reguły UX) |
| Paginacja `count: "exact", head: true` i `.range()`     | Kontrakt portu to `Page<T> { items, total, page, pageSize }` z zachowaniem „strona poza zakresem → pusta lista + total”; sposób liczenia `total` i pobierania strony jest wewnętrzną sprawą adaptera.                                                                                                                                                                                                                                                                                      | `clients-adapter.ts` / `vehicles-adapter.ts` / `services-adapter.ts`                                         |
| `maybeSingle()` przy 0 wierszach vs błąd                | 0 wierszy (brak wyniku, także gdy RLS ukrywa wiersz) to domenowy `not_found`; wyjątek zapytania to `unavailable`/`unexpected`. `42501` przy zapisie (próba ustawienia obcego `user_id`) pozostaje mapowane na `parent_not_found` tak jak dziś (`records.ts:379-381`).                                                                                                                                                                                                                      | `errors.ts` + adaptery zapisu                                                                                |
| `abortSignal` i deadline AI                             | Adapter przekazuje sygnał do każdego zapytania `.abortSignal(signal)` (jak dziś `account-data.ts:94,114,135,154,173,192,215,238,261,284`), a przerwanie zwraca `{ ok:false, errorCode:"timeout" }` zamiast surowego błędu SDK; `search.ts` mapuje to na `timeout`/504.                                                                                                                                                                                                                     | `account-snapshot-adapter.ts` + `errors.ts`                                                                  |
| Kształt `User` z SDK w `locals`                         | `Owner.fromIdentity({ id, email })` przyjmuje strukturalny obiekt bez importu typu SDK; `App.Locals.user` zmienia typ na `Owner \| null`.                                                                                                                                                                                                                                                                                                                                                  | `src/lib/domain/owner.ts`, `src/env.d.ts:3`, `auth-adapter.ts`                                               |

---

## KROK 5 — Dowód izolacji + before/after

### 5.1 Dowód izolacji: co zmienia wymiana biblioteki, a co zostaje nietknięte

**Zakres „wymiany biblioteki”:** zastąpienie `@supabase/supabase-js` + `@supabase/ssr` innym klientem tej samej bazy (np. własny cienki klient HTTP/PostgREST albo inne opakowanie Supabase), przy zachowaniu schematu tabel, widoków i RLS. Wtedy:

| Obszar                                      | Zmienia się?                                 | Uzasadnienie / pliki                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Adapter + klient + typy DB + kompozycja** | **TAK — tylko warstwa infrastruktury**       | `src/lib/infrastructure/supabase/**`: `client.ts`, `database.types.ts`, `auth-adapter.ts`, `*-adapter.ts`, `errors.ts`, `filters.ts`, `status.ts`; oraz jednolinijkowe podpięcie w `src/lib/infrastructure/request-services.ts` (składa adaptery w `RequestServices \| null`)                                     |
| Tabele, widoki, RLS, migracje               | NIE                                          | `supabase/migrations/*.sql` (np. `20261215110307_clients_and_vehicles.sql:3,35,53-56`, widoki w `20261215213000_list_views_and_description_sort.sql`), `supabase/tests/database/**`                                                                                                                               |
| Strony SSR (`src/pages/**/*.astro`)         | NIE                                          | Korzystają tylko z `Astro.locals.services` (`RequestServices`) i encji/DTO domenowych; nie znają `.from/.select/.range/.order/.or/.ilike/.auth`                                                                                                                                                                   |
| Trasy API (`src/pages/api/**/*.ts`)         | NIE                                          | Korzystają tylko z portów (`clients/vehicles/services/auth/accountSnapshot`) i mapują `errorCode` domenowy na redirect/JSON                                                                                                                                                                                       |
| Middleware                                  | NIE                                          | `middleware.ts` tworzy `RequestServices` przez neutralny `createRequestServices` z `src/lib/infrastructure/request-services.ts` i woła `services.auth.currentOwner()`; nie zna `.auth.getUser()`, pakietu SDK ani typu `User`                                                                                     |
| Komponenty / wyspy klienckie                | NIE                                          | `ClientPicker.tsx:4-8,19,314` używa `ClientOptionDto` z `fullName`; `AskPanel` pozostaje bez zmian                                                                                                                                                                                                                |
| Logika domenowa rekordów                    | NIE                                          | `records.ts` traci `escapeLikePattern`/`clientSearchFilter`/`vehicleSearchFilter`/`readRecordErrorCode` (przeniesione do adaptera), zostają walidacje, komunikaty i typy domenowe; `record-edit.ts`/`record-updates.ts`/`record-deletions.ts` stają się cienką warstwą nad portami lub znikają na rzecz adapterów |
| Moduł AI                                    | NIE                                          | `search.ts` przyjmuje `AccountSnapshotPort` zamiast `SupabaseClient`; `grounding.ts` działa na encjach i nie zna nazw tabel/kolumn (te przeniesione do `account-snapshot-adapter.ts`/`filters.ts`); `gemini.ts`/`groq.ts` bez zmian                                                                               |
| Skrypty smoke/HTTP/E2E                      | NIE                                          | `scripts/smoke.mjs`, `scripts/http-integration.mjs`, `tests/e2e/**` działają po HTTP; `scripts/db-types.mjs` zmienia ścieżkę wyjścia tylko wtedy, gdy przeniesiemy `database.types.ts` (decyzja w 6.3)                                                                                                            |
| Konfiguracja/CI                             | NIE (poza ścieżką w check-bundle/guardrails) | `wrangler.jsonc`, `astro.config.mjs`, `.github/workflows/ci.yml`; aktualizacja markerów `check-bundle.mjs:36` i `guardrails.test.ts:16` w fazie 5                                                                                                                                                                 |

**Wniosek:** po refaktorze wymiana biblioteki klienta nie wymaga zmian w tabelach, migracjach, stronach, trasach API ani komponentach UI. Wszystkie miejsca, które dziś znają SDK (sekcja 1.2), znikają z tej listy poza katalogiem adaptera (lista w KROKU 6).

### 5.2 Before/after dla zduplikowanych miejsc

#### A. Lista klientów (`src/pages/clients/index.astro`)

**Before (`:45-51,53-114,123-126`):**

```ts
interface ClientListRow {
  id;
  full_name;
  phone;
  created_at;
  vehicleCount;
}
const clients = await withOperation(logger, { name: "records.clients.list" }, async () => {
  let countQuery = supabase.from("clients_with_counts").select("id", { count: "exact", head: true });
  if (filterActive) countQuery = countQuery.or(clientSearchFilter(filter));
  // ... countError, total, totalPages, out-of-range ...
  let query = supabase.from("clients_with_counts").select("id, full_name, phone, created_at, vehicle_count");
  // ... filtr, 6 wariantów .order("full_name_sort" / "vehicle_count" / "created_at", tie-breaker id), .range(...)
  const rows = data.map((client) => ({ ...client, vehicleCount: client.vehicle_count }));
  return { rows, total };
});
```

**After:**

```ts
const page = parsePage(Astro.url.searchParams.get("page"));
const sort = parseClientSort(Astro.url.searchParams.get("sort"));
const result = await withOperation(logger, { name: "records.clients.list" }, () =>
  services.clients.list({ filter, sort, page, pageSize: LIST_PAGE_SIZE }),
);
const clients = result.ok ? result.value : null;
const clientList: ClientListItem[] = clients?.items ?? [];
// UI: client.fullName, client.phone, client.vehicleCount, client.createdAt (gotowe pola domenowe)
```

Z strony znikają: import `createClient`, typ `ClientListRow`, count/list łańcuchy, mapowanie `full_name_sort`/`vehicle_count`, `clientSearchFilter`, logowanie `readRecordErrorCode(countError)`; zostaje wyłącznie `services.clients.list(...)` i obsługa `Result`.

#### B. Historia usług auta (`src/pages/vehicles/[id].astro`)

**Before (`:136-150,157-238,250-264`):**

- trzy osobne zapytania: auto `.from("vehicles").eq("id", vehicleId).maybeSingle()`, count usług z `.ilike/.gte/.lte` + lista usług z tymi samymi filtrami, 6 wariantami `.order(...)` i `.range(...)`, właściciel `.from("clients").select("full_name").eq("id", ownerId).maybeSingle()`;
- surowe `service_date`, `description`, `full_name`, `registration_number` w szablonie strony.

**After:**

```ts
const vehicleResult = await services.vehicles.getDetails(vehicleId); // VehicleDetails: registrationNumber, ownerName, clientId, make, model
const history = await services.services.listForVehicle({
  vehicleId,
  filter: { text: filter?.q ?? "", from: filter?.from ?? "", to: filter?.to ?? "" },
  sort,
  page,
  pageSize: SERVICE_PAGE_SIZE,
});
// UI: vehicle.registrationNumber, vehicle.ownerName, entry.serviceDate, entry.description
```

Filtrowanie dat opiera się na typie `ServiceDate` (lub stringu ISO w `ServiceHistoryQuery` walidowanym na granicy portu), a nie na kolumnach `service_date`; adapter nadal wykonuje `.gte/.lte`/`.ilike` po swojej stronie.

#### C. AI account context (`src/lib/ai/account-data.ts`, `src/lib/ai/types.ts`, `src/lib/ai/grounding.ts`, `src/lib/ai/search.ts`)

**Before:**

- `loadAccountData(supabase: SupabaseClient<Database>, question, signal)` (`account-data.ts:476-549`) z 12 funkcjami-knowerami SDK (`:84-292`) i typami `AccountData`/`ClientContextRow`/`VehicleContextRow`/`ServiceContextRow` (`types.ts:53-81`);
- `RunGroundedSearchInput.supabase: SupabaseClient<Database>` (`search.ts:16`) i `loadAccountData(supabase, question, controller.signal)` (`search.ts:44`);
- `grounding.ts:67-71,245-262` buduje filtr PostgREST `.ilike` na tabelach `clients/vehicles/services`;
- `api/ai/ask.ts:67-76` tworzy surowy klient i przekazuje go do `runGroundedSearch`.

**After:**

```ts
// search.ts
export interface RunGroundedSearchInput {
  accountSnapshot: AccountSnapshotPort; // zamiast SupabaseClient<Database>
  question: string;
  config: GroundedSearchConfig;
  ...
}
const loaded = await input.accountSnapshot.loadForQuestion({ question, signal: controller.signal });
// loaded.value: AccountSnapshot z encjami Client/Vehicle/ServiceRecord (camelCase, bez nazw kolumn DB)
// grounding.ts: hasAnyData(), serializeAccountSnapshot(snapshot) → { text, included, limited }
// api/ai/ask.ts: const services = context.locals.services; services.accountSnapshot
```

`buildTableSearchFilter`, `TABLE_SEARCH_COLUMNS` i `escapeLikePattern` przenoszą się do `filters.ts` w adapterze (już tylko on zna `*_sort` i składnię `.or()`); `serializeAccountData` dostaje encje/snapshot i mapuje je na ustalony format sekcji `KLIENCI/AUTA/USŁUGI` przez jeden mapper w `grounding.ts` (decyzja o zachowaniu kluczy JSON kontekstu należy do warstwy promptu, nie do persystencji).

#### D. Tworzenie rekordów i kod błędów (`api/clients.ts`, `api/vehicles.ts`, `api/services.ts`)

**Before (`api/vehicles.ts:43-71`):**

```ts
const supabase = createClient(...);
if (!supabase) { /* redirect unavailable */ }
const { data, error } = await supabase.from("vehicles").insert({
  client_id: parsed.value.clientId,
  make: parsed.value.make,
  model: parsed.value.model,
  registration_number: parsed.value.registrationNumber,
}).select("id").single();
if (error) {
  const errorCode = readRecordErrorCode(error) ?? undefined;
  if (errorCode === "23505") logger.warn(...); else logger.error(...);
  return redirectWithError(mapRecordError(error, "vehicle"), parsed.value.clientId);
}
return context.redirect(`/vehicles/${data.id}?info=vehicle-created`);
```

**After:**

```ts
const services = context.locals.services;
if (!services) {
  /* ten sam komunikat RECORDS_NOT_CONFIGURED_MESSAGE / 503 */
}
const result = await services.vehicles.create(parsed.value);
if (!result.ok) {
  logger.warn("records.vehicle_failed", { operation: "records.vehicle.create", errorCode: result.errorCode });
  return redirectWithError(messageFor(result.errorCode, "vehicle"), parsed.value.clientId);
}
return context.redirect(`/vehicles/${result.value.id}?info=vehicle-created`);
```

Kluczowe: `"23505"`, `"23503"`, `"42501"`, `.from()`, `.insert()`, `.select().single()` nie występują już w trasach; komunikaty PL zależą od domenowego `errorCode`, a numer rejestracyjny nigdy nie jest logowany.

#### E. Kontrakt search API ↔ `ClientPicker`

**Before:**

- `src/pages/api/clients/search.ts:34,50,57` → JSON `{ clients: [{ id, full_name, phone }] }`;
- `src/components/records/ClientPicker.tsx:4-8,19,314` → `ClientOption.full_name`.

**After:**

- trasa: `const result = await services.clients.options({ text: parsed.value, limit: CLIENT_SEARCH_LIMIT }); return jsonResponse({ clients: result.value });` — DTO `ClientOptionDto { id, fullName, phone }`;
- komponent: `client.fullName`. Warstwa UI dostaje gotowy obiekt domenowy (camelCase), nie wiersz biblioteki/PostgREST.

#### F. Middleware, auth i `locals`

**Before (`middleware.ts:102-117`, `signin.ts:26-36`, `env.d.ts:3`):**

```ts
const supabase = createClient(...); // albo null
if (supabase) {
  const { data: { user } } = await supabase.auth.getUser();
  context.locals.user = user ?? null;
}
```

**After:**

```ts
const services = createRequestServices(context.request.headers, context.cookies); // RequestServices | null
context.locals.services = services;
const owner = services ? await services.auth.currentOwner() : null;
context.locals.user = owner; // typ Owner | null w src/env.d.ts
```

Trasy auth wołają `services.auth.signIn/signUp/signOut` i logują `result.errorCode` (domena) zamiast `serializeError(error)`; `auth-errors.ts` nie zna już kodów Supabase.

### 5.3 Odpowiedź na „jak UI dostaje dane domenowe”

| Ekran                                                                                 | Dziś dostaje                                                                   | Po refaktorze dostaje                                                                                           |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `/clients` (`clients/index.astro:45-51,108-111`)                                      | surowe `full_name`, `created_at`, `vehicle_count` + lokalny `ClientListRow`    | `ClientListItem { id, fullName, phone, createdAt: Date, vehicleCount }`                                         |
| `/clients/[id]` (`clients/[id].astro:23-35`)                                          | `ClientRecord`/`VehicleRecord` snake_case                                      | `Client` + `Page<VehicleListItem>` z `registrationNumber`, `ownerName`, `createdAt: Date`                       |
| `/vehicles` (`vehicles/index.astro:44-52`)                                            | `VehicleListRow` z `registration_number`, `client_name`, `client_id`           | `VehicleListItem { id, make, model, registrationNumber, ownerName, clientId, createdAt }`                       |
| `/vehicles/[id]` (`vehicles/[id].astro:21,137,195,250`)                               | surowe auto, `services` (`service_date`, `description`), `owner?.full_name`    | `VehicleDetails` + `Page<ServiceListItem>` (`serviceDate`, `description`, `createdAt`)                          |
| `/vehicles/[id]/edit` → `ClientPicker` (`edit.astro:248-253`, `ClientPicker.tsx:4-8`) | `full_name` w JSON z API                                                       | `ClientOptionDto { fullName }`                                                                                  |
| `/api/ai/ask` (`ask.ts:81-82`, `search.ts:88-95`)                                     | `AiAskResult` zbudowany z surowych `ClientContextRow` w `grounding.ts:154-221` | `AiAskResult` zbudowany z encji `AccountSnapshot` w jednym serializerze; API i UI bez zmian poza źródłem danych |
| `Astro.locals.user` (`env.d.ts:3`, `dashboard.astro:18`)                              | `User` z `@supabase/supabase-js`                                               | `Owner { id: OwnerId; email: string } \| null`                                                                  |

---

## KROK 6 — Weryfikacja i plan faz

### 6.1 Kryterium sukcesu — grep po nazwie pakietu

Po refaktorze w `src/` (poza katalogiem adaptera i jego testami) nie może być żadnego trafienia. Poniżej wzorce kontrolne (np. dla ripgrep; w PowerShell równoważne `Get-ChildItem` + `Select-String`):

```powershell
# Kryterium 1: tylko katalog adaptera importuje pakiety Supabase
rg -n "@supabase/(supabase-js|ssr)" src
# Oczekiwane: wyłącznie src/lib/infrastructure/supabase/**

# Kryterium 2: żadnych typów generowanych/SDK poza adapterem
rg -n "SupabaseClient|Database\b|database\.types" src --glob "!src/lib/infrastructure/supabase/**"

# Kryterium 3: żadnej składni PostgREST/query buildera poza adapterem
rg -n "\.from\(|\.auth\.|\.ilike\(|\.or\(|\.range\(|\.maybeSingle\(|\.single\(" src --glob "!src/lib/infrastructure/supabase/**"

# Kryterium 4: żadnych surowych SQLSTATE/PostgREST poza adapterem
rg -n "\b(23505|23503|42501)\b|PGRST|readRecordErrorCode" src --glob "!src/lib/infrastructure/supabase/**" --glob "!*.test.ts"

# Kryterium 5: nazwy kolumn DB tylko w fabrykach encji (src/lib/domain/*) i adapterze
rg -n "full_name|registration_number|service_date|vehicle_count|client_name" src --glob "!src/lib/infrastructure/supabase/**" --glob "!src/lib/domain/**" --glob "!*.test.ts"
```

Dodatkowo `npm run check:bundle` (po `npm run build`) musi przejść z markerem `server-module:/lib/infrastructure/supabase` (zaktualizowanym z `/lib/supabase` w `scripts/check-bundle.mjs:36`), a `src/lib/ai/guardrails.test.ts:9-17` musi zaktualizować `FORBIDDEN_MODULES` o ścieżkę nowego adaptera i dodać sprawdzenie, że `@supabase/*` nie jest importowane w modułach klienckich.

### 6.2 Które pliki dziś znają zależność, a które po refaktorze już nie

**Dziś znają Supabase (36 plików produkcyjnych + 15 testowych/pomocniczych):**

| Kategoria                      | Pliki (z KROKU 1)                                                                                                                                                                                                                                                                                                | Po refaktorze                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bezpośredni import SDK (7)     | `src/lib/supabase.ts`, `src/env.d.ts`, `src/lib/record-edit.ts`, `src/lib/record-updates.ts`, `src/lib/record-deletions.ts`, `src/lib/ai/account-data.ts`, `src/lib/ai/search.ts`                                                                                                                                | **Przeniesione/rozwiązane:** `supabase.ts` → `infrastructure/supabase/client.ts`; `account-data.ts` → `infrastructure/supabase/account-snapshot-adapter.ts`; `search.ts` przyjmuje `AccountSnapshotPort` (bez SDK); `env.d.ts:3` → `Owner \| null`; `record-edit.ts`/`record-updates.ts`/`record-deletions.ts` → port `ClientsPort`/`VehiclesPort`/`ServicesPort` lub usunięte (walidacja w `records.ts`)                                                                      |
| Konsumenci `createClient` (22) | 13 stron `src/pages/**` (w tym `index.astro`, `clients/*`, `vehicles/*`, `services/*`), 8 tras API (`auth/*`, `clients.ts`, `vehicles.ts`, `services.ts`, `clients/search.ts`, `ai/ask.ts`), `src/middleware.ts`                                                                                                 | **Nie znają SDK:** używają wyłącznie `Astro.locals.services` / `context.locals.services` i encji/DTO; import `@/lib/supabase` znika z każdego z nich                                                                                                                                                                                                                                                                                                                           |
| Wiedza niejawna (7)            | `src/lib/records.ts`, `src/lib/ai/grounding.ts`, `src/lib/ai/types.ts`, `src/lib/auth-errors.ts`, `src/lib/config-status.ts`, `src/components/records/ClientPicker.tsx`, `src/lib/database.types.ts`                                                                                                             | `records.ts`: tylko walidacja/komunikaty/formatowanie i `ClientSort` itp. (filtry/SQLSTATE przeniesione do adaptera); `grounding.ts`: tylko grounding na encjach; `types.ts`: DTO `AiAskResult`/`AiSource` bez `*ContextRow`; `auth-errors.ts`: tylko `AuthFailureReason → PL`; `config-status.ts` → `infrastructure/supabase/status.ts` (lub adapter); `ClientPicker.tsx` → `ClientOptionDto { fullName }`; `database.types.ts` → `infrastructure/supabase/database.types.ts` |
| Testy/pomoc (15)               | `src/test/supabase-query-stub.ts`, `record-*.test.ts`, `ai/search.test.ts`, `ai/account-data.test.ts`, `middleware.test.ts`, `auth-routes.test.ts`, `client-search-route.test.ts`, `record-routes.test.ts`, `service-routes.test.ts`, `ai-ask-route*.test.ts`, `ai/guardrails.test.ts`, `logging-static.test.ts` | Testy portów używają prostych fake'ów in-memory (bez fluent API); testy adaptera (jeśli zostaną) są w `src/lib/infrastructure/supabase/*.test.ts`; `guardrails.test.ts` i `logging-static.test.ts` dostają nowe reguły; `supabase-query-stub.ts` znika                                                                                                                                                                                                                         |

**Po refaktorze jedyne pliki znające pakiet `@supabase/*` / `Database`:**

- `src/lib/infrastructure/supabase/client.ts`
- `src/lib/infrastructure/supabase/database.types.ts`
- `src/lib/infrastructure/supabase/auth-adapter.ts`
- `src/lib/infrastructure/supabase/clients-adapter.ts`
- `src/lib/infrastructure/supabase/vehicles-adapter.ts`
- `src/lib/infrastructure/supabase/services-adapter.ts`
- `src/lib/infrastructure/supabase/overview-adapter.ts`
- `src/lib/infrastructure/supabase/account-snapshot-adapter.ts`
- `src/lib/infrastructure/supabase/errors.ts`
- `src/lib/infrastructure/supabase/filters.ts`
- `src/lib/infrastructure/supabase/status.ts`
- ewentualne testy adaptera w tym samym katalogu.

Poza tym katalogiem nie ma trafień `@supabase/*`/`Database`; `src/lib/infrastructure/request-services.ts` i `src/lib/infrastructure/status.ts` są neutralnymi plikami kompozycji/wyjścia (bez importu pakietu SDK), więc kryterium grepa z 6.1 pozostaje spełnione.

### 6.3 Plan faz (zgodny z konwencją projektu: małe, weryfikowalne fazy, testy-first tam gdzie to możliwe, bez zmian schematu/RLS)

#### Faza 0 — Decyzje i kontrakt (bez kodu produkcyjnego)

**Cel:** zatwierdzić nazwy portów/encji, zakres zmiany kontraktu wire i politykę walidacji filtrów.

- Potwierdzić listę portów i nazwy (`Owner`, `Client`, `Vehicle`, `ServiceRecord`, `RegistrationNumber`, `ServiceDate`, `ServiceDescription`, `ClientListItem`, `VehicleDetails`, `AccountSnapshot`) oraz nazwy katalogów (`src/lib/domain`, `src/lib/infrastructure/supabase`).
- Zatwierdzić decyzję o kontrakcie `GET /api/clients/search`: `{ clients: [{ id, fullName, phone }] }` (zmiana z `full_name`; aktualizacja `ClientPicker.tsx:4-8,19,314` i testów `client-search-route.test.ts`).
- Zatwierdzić przeniesienie `database.types.ts` do katalogu adaptera: aktualizacja `scripts/db-types.mjs:8`, `.prettierignore`, `eslint.config.js`, `.github/workflows/ci.yml` (krok „rejects a stale src/lib/database.types.ts” wg `AGENTS.md:50`), `README.md`/`AGENTS.md.
- Zatwierdzić politykę filtrów: zachowanie dotychczasowego odrzucania `[,"()*]` w `records.ts:243,270-278` w tej iteracji (brak zmiany UX) i przeniesienie budowy filtrów do `filters.ts`.
- Zatwierdzić mapę kodów domenowych (`duplicate_registration`, `parent_not_found`, `not_found`, `unavailable`, `timeout`, `unexpected`) i `AuthFailureReason`; ustalić, że logi tras używają `result.errorCode` (domena), nie surowych SQLSTATE.
- Zaktualizować dokumenty po zatwierdzeniu (AGENTS.md krytyczne zasady: nowe ścieżki, zakaz importu adaptera w stronach/komponentach, reguła RLS).

**Weryfikacja:** brak zmian kodu; checklista decyzji zaakceptowana; `git status` czysty poza dokumentem.

#### Faza 1 — Domena, porty i testy jednostkowe (test-first)

**Cel:** wydzielić czyste encje/VO/porty i zastąpić stub SDK w testach domenowych fake'ami portów.

- Dodać `src/lib/domain/{identity,result,owner,client,vehicle,service,account-snapshot,ports}.ts` wraz z testami jednostkowymi: `fromPersistence`/`toInsertRow`/`toUpdateRow`, walidacje `FullName`/`PhoneNumber`/`RegistrationNumber` (normalizacja `normalizedKey` zgodna z indeksem DB `upper(regexp_replace(...))`), `ServiceDate` (format + `≤ dziś`), `ServiceDescription` (1–2000), mapowanie widoków (`vehicle_count`, `client_name`), `Page`/`Result`.
- Przenieść czystą logikę z `records.ts` (walidacje, komunikaty, daty, sort-uniony) do modułów domenowych lub zostawić `records.ts` jako cienką warstwę importującą domenę; usunąć z niej PostgREST/SQLSTATE (po przeniesieniu w Fazie 3).
- Napisać fake'y in-memory dla portów (w `src/lib/domain/testing/` lub w testach) i prosty test „port contract”; w przyszłych testach tras nie używać `vi.mock("@/lib/supabase")`.

**Weryfikacja:** `npm test` (testy encji/portów zielone); `astro check`; w `src/lib/domain/**` brak importów `@supabase`, `astro:env` i globali `Astro`.

#### Faza 2 — Auth + middleware

**Cel:** usunąć SDK z middleware, tras auth i `env.d.ts`.

- `src/lib/infrastructure/supabase/client.ts` = przeniesiony `src/lib/supabase.ts` (z zachowaniem cookie `getAll`/`setAll` i gałęzi `null`; skomentować w planie decyzję o cache headers z 4.6).
- `supabase/auth-adapter.ts`: `currentOwner` (z `supabase.auth.getUser()`), `signIn`, `signUp` (`sessionEstablished`), `signOut`; `toAuthFailure` z kodów/fragmentów `auth-errors.ts:9-32,51-80`.
- `src/lib/auth-errors.ts` (lub przeniesiony do `src/lib/domain/` jako komunikaty): tylko mapa `AuthFailureReason → polski komunikat` i allowlista `?error=`; usunąć kody/fragmenty Supabase.
- `src/env.d.ts`: `user: Owner | null`, `services?: RequestServices | null`; `middleware.ts` tworzy `services`, woła `services.auth.currentOwner()`, loguje błędy bez `serializeError(error)` na obiekcie SDK; trasy auth wołają port i logują `result.errorCode`.
- Zmienić `src/middleware.test.ts`, `src/lib/auth-routes.test.ts` na fake `AuthPort` / mock `request-services`, zachowując asercje redirectów, statusów i logów (`errorCode: "invalid_credentials"` w `auth-routes.test.ts:204`).
- Zaktualizować `scripts/check-bundle.mjs:36` i `guardrails.test.ts:16` o nową ścieżkę adaptera (przed buildem).

**Weryfikacja:** `npm test -- middleware auth-routes`; `npm run verify`; ręcznie: logowanie/rejestracja/wylogowanie, brak konfiguracji → banner + redirect + 503.

#### Faza 3 — Rekordy: adaptery read/write + strony/API

**Cel:** wszystkie odczyty/zapisy rekordów przez `ClientsPort`, `VehiclesPort`, `ServicesPort`, `OverviewPort`; zero query buildera w `src/pages/**`.

- `filters.ts`: przeniesienie `escapeLikePattern`, `clientSearchFilter`, `vehicleSearchFilter`, `buildTableSearchFilter` (z `grounding.ts:245-262`) i mapowań sortowań (`clients/index.astro:85-96`, `vehicles/index.astro:88-111`, `clients/[id].astro:126-141`, `vehicles/[id].astro:212-226`, `api/clients/search.ts:40`, `vehicles/[id]/edit.astro:45-49`).
- `errors.ts`: `readRecordErrorCode` + mapowanie SQLSTATE/AbortError → `DomainErrorCode`, z zachowaniem reguł z `records.ts:372-384`.
- Adaptery: `clients-adapter.ts` (count+list, get, options/create/update/delete), `vehicles-adapter.ts` (list/listByClient, getDetails z właścicielem, create/update/delete), `services-adapter.ts` (listForVehicle z filtrami dat/tekstu, get, create/update/delete), `overview-adapter.ts` (`hasAnyData` z trzech `limit(1)` jak `index.astro:25-27`).
- `src/lib/infrastructure/request-services.ts` (i `src/lib/infrastructure/status.ts`): `createRequestServices(headers, cookies)` składa adaptery Supabase w `RequestServices | null`; middleware przypisuje `locals.services`; każda strona/trasa czyta port i zachowuje dotychczasowe zachowania: `withOperation`, logi `operation` + `errorCode` z wyniku, redirecty `?error=`/`?info=` z allowlistą, 404/400/500/503, paginację i „stronę poza zakresem”, sortowania z tie-breakerami, `user_id` nigdy w formularzach.
- Zmienić trasy: `api/clients.ts:41-58`, `api/vehicles.ts:43-70`, `api/services.ts:43-69`, `api/clients/search.ts:20-57` (JSON camelCase) i `vehicles/[id]/edit.astro:24-72` (opcje + wybrany klient).
- Zmienić strony: `index.astro:13-34`, `clients/index.astro:20-114`, `clients/[id].astro:63-143`, `clients/[id]/edit.astro:7-15,72-76`, `clients/[id]/delete.astro:7-21,39-43`, `vehicles/index.astro:19-123`, `vehicles/new.astro:11-28`, `vehicles/[id].astro:21,126-264`, `vehicles/[id]/edit.astro:16-24,45-72,145-154`, `vehicles/[id]/delete.astro:7-23,41-45`, `services/new.astro:12-20,51-87`, `services/[id]/edit.astro:7-28,51-93`, `services/[id]/delete.astro:7-30,51-93`.
- Usunąć/zredukować `record-updates.ts`, `record-deletions.ts`, `record-edit.ts` do funkcji przyjmujących porty (lub wchłonąć je w adaptery); `src/lib/records.ts` traci funkcje przeniesione do adaptera.
- Zaktualizować `ClientPicker.tsx:4-8,19,314` na `fullName`; testy: `record-routes.test.ts`, `service-routes.test.ts`, `client-search-route.test.ts`, `record-updates.test.ts`, `record-deletions.test.ts`, `record-edit.test.ts`, `records.test.ts`, `logging-static.test.ts` (przyjąć `result.errorCode`).

**Weryfikacja:** `npm run verify`; `npm run build && npm run check:bundle`; lokalny Supabase: `npm run db:reset && npm run db:test` (bez zmian w migracjach); `npm run test:http`, `npm run smoke` (z `SMOKE_WRITE_STEPS=1`), `npm run test:e2e`.

#### Faza 4 — AI: `AccountSnapshotPort` zamiast `SupabaseClient`

**Cel:** wyjąć Supabase i składnię PostgREST z modułu AI.

- Przenieść logikę `src/lib/ai/account-data.ts` (stronicowanie, limity `AI_FETCH_PAGE_SIZE`/`AI_MAX_SCAN_ROWS`, prefiltrowanie, dociąganie relacji, `abortSignal`) do `src/lib/infrastructure/supabase/account-snapshot-adapter.ts`; adapter zwraca `AccountSnapshot.fromPersistence(...)` lub `Result<AccountSnapshot>` z `DomainErrorCode`.
- `src/lib/ai/search.ts:15-21,30-51`: zamiast `supabase: SupabaseClient<Database>` przyjmuje `accountSnapshot: AccountSnapshotPort`; mapuje `errorCode: "timeout"` na `timeout` i pozostałe na `data_failed` (zachować logi `operation`/`provider`/`errorCode` bez PII — `ask.ts:85-137`).
- `src/pages/api/ai/ask.ts:67-79`: `const services = context.locals.services;` → `services.accountSnapshot`; brak `createClient`; log `provider: "records"` zamiast `"supabase"` (lub neutralny identyfikator wg decyzji z Fazy 0).
- `grounding.ts`: usunąć `TABLE_SEARCH_COLUMNS`/`buildTableSearchFilter`/`escapeLikePattern`; `hasAnyAccountData`/`serializeAccountData`/`resolveSource` przyjmują `AccountSnapshot`/encje (mapowanie `fullName`, `registrationNumber`, `serviceDate`) — zachować kontrakt odpowiedzi `AiAskResult { answer, sources, limited }` i `AiSource` (`types.ts:8-39`).
- `types.ts`: usunąć `ClientContextRow`/`VehicleContextRow`/`ServiceContextRow`/`AccountData` (zostaje `AiSource`, `AiAskResult`, `ProviderErrorCode`, `ProviderResult`).
- Zaktualizować testy: `ai/account-data.test.ts` → testy adaptera (lub fake portu) z zachowaniem asercji o paginacji/limitach/braku `user_id`; `ai/search.test.ts`, `ai-ask-route*.test.ts`, `grounding.test.ts` (kształt kontekstu i źródeł), `guardrails.test.ts` (brak wywołań zapisu w module AI, brak SDK w klienckim grafie) i `logging-static.test.ts`.

**Weryfikacja:** `npm test` (wszystkie testy AI); `npm run verify`; `npm run build && npm run check:bundle`; sprawdzić `npx wrangler tail`/logi lokalne: brak pytań, odpowiedzi, kontekstu i surowych błędów w logach; E2E AI ze stubami `page.route` zielone.

#### Faza 5 — Guardraile, dokumentacja i domknięcie

**Cel:** utrwalić granicę i usunąć resztki wiedzy o Supabase ze ścieżek innych niż adapter.

- Dodać test statyczny (np. w `src/lib/ai/guardrails.test.ts` lub nowym `src/lib/architecture-guardrails.test.ts`): import `@supabase/*`, `@/lib/database.types` i `astro:env/server` z `SUPABASE_*` dozwolony tylko w `src/lib/infrastructure/supabase/**`; brak `Astro`/`astro:env` w `src/lib/domain/**`; brak `@/lib/infrastructure/supabase` w `src/components/**`.
- Zaktualizować `scripts/check-bundle.mjs:36` (marker `server-module:/lib/infrastructure/supabase`), `scripts/db-types.mjs:1,8` (jeśli przenosimy `database.types.ts`), `.github/workflows/ci.yml` (ścieżka świeżości typów), `.prettierignore`, `eslint.config.js`.
- Zaktualizować `AGENTS.md` (krytyczne zasady: `createClient`/`createRequestServices` w nowym katalogu, porty w `src/lib/domain`, zakaz SDK poza adapterem, RLS bez zmian, logowanie tylko `errorCode` domenowego), `README.md` (architektura, testy, opis `/api/clients/search` `fullName`, ścieżka typów), `context/domain/glossary.md` (ew. rozdzielenie „klient warsztatu” vs „adapter Supabase”).
- Usunąć `src/test/supabase-query-stub.ts` i osierocone funkcje w `records.ts`; sprawdzić brak martwych importów.

**Weryfikacja końcowa:** wszystkie kryteria grepa z 6.1 (0 trafień poza adapterem); `npm run verify`; `npm run build`; `npm run check:bundle`; `npm run db:reset`; `npm run db:test`; `npm run smoke`; `npm run test:http`; `npm run test:e2e`; przegląd logów PII-safe; brak zmian w `supabase/migrations/**`, `supabase/tests/**` i `wrangler.jsonc`.

### 6.4 Ryzyka i zabezpieczenia

| Ryzyko                                                                                                   | Zabezpieczenie                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regresja RLS/izolacji przez obejście klienta użytkownika                                                 | Adapter wyłącznie na kliencie per-request z cookies (`anon key`); zakaz service role w `src/**`; port nie przyjmuje `user_id`; pgTAP i `test:http` bez zmian muszą przejść                                                                                                               |
| Utrata zachowania stron (404/503, redirecty `?error`/`?info`, out-of-range, sortowania z tie-breakerami) | Testy tras i E2E jako siatka bezpieczeństwa; `Page<T>` i `Result` odwzorowują obecne gałęzie; smoke w trybie zapisu i E2E po każdej fazie                                                                                                                                                |
| Zmiana formatu odpowiedzi AI / ugruntowania                                                              | `AiAskResult` i `AiSource` bez zmian; `serializeAccountData`/`resolveGroundedAnswer` przeniesione 1:1 na encje; testy `grounding.test.ts` i E2E AI                                                                                                                                       |
| Wyciek PII do logów przy mapowaniu błędów                                                                | Logowanie tylko `result.errorCode`; adapter nie loguje `message/details/hint`; `logging-static.test.ts` rozszerzony o nowe reguły                                                                                                                                                        |
| Koszt migracji `database.types.ts` (skrypty/CI/ESLint/Prettier)                                          | Faza 0 decyduje o przeniesieniu; alternatywa minimalna: zostawić plik na miejscu, ale importować wyłącznie w adapterze i objąć go kryterium 2 grepa — wybrać świadomie i zapisać w Fazie 0                                                                                               |
| Rozjazd z `02-invariant-aggregate-refactor.md` (agregat migawki AI)                                      | `AccountSnapshotPort`/`AccountSnapshot` z tego planu jest miejscem implementacji `AccountSnapshotRepository` z `02` (interfejs i początek implementacji: `context/domain/02-invariant-aggregate-refactor.md:351-367`); fazy 4 z 03 i fazy 3–6 z 02 należy uzgodnić, nie duplikować typów |
| Rozrost zakresu (zmiana UX filtrów, zmiana dostawcy AI, zmiany RLS)                                      | Poza zakresem: filtry zachowują dotychczasową walidację; Gemini/Groq i STT pozostają bez zmian; zero migracji w tym refaktorze                                                                                                                                                           |

---

## Podsumowanie decyzji

1. **Zależność #1:** Supabase (`@supabase/supabase-js` + `@supabase/ssr` + `Database` + PostgREST/Auth) — 7 plików z bezpośrednim importem `@supabase/*`, 22 pliki wołające surowy klient z `@/lib/supabase` i 7 plików z niejawną wiedzą o kształcie/SQLSTATE/Auth; łącznie co najmniej 36 plików produkcyjnych i 15 testowych/pomocniczych.
2. **Deklaracje:** dokumenty nie obiecują wymienialności Supabase; jedyna jawna deklaracja wymienialności dotyczy dostawców Gemini/Groq (`01-domain-distillation.md:85`) i jest w kodzie w większości dotrzymana. Dla Supabase `AGENTS.md:7`/`README.md:223` dają tylko „jeden punkt tworzenia” (`src/lib/supabase.ts:6-22`), który nie jest granicą abstrakcji, bo zwraca surowy `SupabaseClient<Database>`.
3. **Projekt ACL:** encje/VO w `src/lib/domain/**` (`Client`, `Vehicle`, `RegistrationNumber`, `ServiceRecord`, `ServiceDate`, `ServiceDescription`, `Owner`, `AccountSnapshot`) są jedynym miejscem znajomości kształtu wierszy; sześć wąskich portów (`AuthPort`, `ClientsPort`, `VehiclesPort`, `ServicesPort`, `OverviewPort`, `AccountSnapshotPort`) oddziela przypadki użycia od SDK; adaptery w `src/lib/infrastructure/supabase/**` tłumaczą zapytania, błędy, filtry i auth, a `RequestServices` jest podawane stronom przez `Astro.locals`.
4. **Kryterium sukcesu:** po refaktorze `rg -n "@supabase/(supabase-js|ssr)" src` zwraca wyłącznie pliki w `src/lib/infrastructure/supabase/**`; żadna strona, trasa, komponent, moduł AI ani `src/env.d.ts` nie zna SDK/`Database`/SQLSTATE; tabele, migracje, RLS, API i UI pozostają nietknięte przy wymianie biblioteki.
5. **Plan:** sześć faz (0 decyzje → 1 domena/porty → 2 auth/middleware → 3 rekordy/API/UI → 4 AI snapshot → 5 guardraile i dokumentacja) z bramkami `npm run verify`, `build`/`check:bundle`, `db:reset/db:test`, `smoke`, `test:http`, `test:e2e`.
