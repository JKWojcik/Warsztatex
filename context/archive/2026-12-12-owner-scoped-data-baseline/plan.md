# Fundament izolacji danych per konto — plan implementacji

## Overview

F-01 z roadmapy dostarcza fundament warstwy danych: działający mechanizm migracji Supabase, powtarzalny wzorzec izolacji każdej tabeli per konto oraz wykonywalną ścieżkę weryfikacji, że konto A nie widzi danych konta B. Plan nie tworzy tabel produktowych — klienci, auta i usługi pozostają w S-02/S-03, które skopiują ten wzorzec.

## Current State Analysis

- `supabase/config.toml` istnieje, ale katalog `supabase/migrations/` i plik `supabase/seed.sql` nie istnieją. Seed jest włączony i wskazuje `./seed.sql` (`supabase/config.toml:60-65`), więc reset bazy nie ma jeszcze deterministycznego punktu startu.
- `src/lib/supabase.ts:5-20` tworzy klienta SSR na anon key i cookies. Aplikacja nie ma service role, więc jedyną granicą izolacji danych musi być RLS w bazie.
- `src/middleware.ts:4,18-22` chroni wyłącznie `/dashboard`; nie ma tras ani tabel produktowych.
- `package.json:5-14` definiuje `dev`, `build`, `lint`, `format` i `smoke`; `supabase` jest w `devDependencies` (`package.json:52`), więc CLI jest przypięte do repozytorium. Nie ma JS-owego runnera testów.
- `scripts/smoke.mjs` to zero-zależnościowy test HTTP przepływu auth. Job `smoke` w CI uruchamia go po zbudowaniu preview.
- `.github/workflows/ci.yml:27-55` (job `smoke`) już stawia lokalny Supabase, więc jest naturalnym miejscem na migracje i testy RLS. Job `deploy` (`ci.yml:57-103`) pozostaje bez zmian.
- `AGENTS.md` wymaga migracji `YYYYMMDDHHmmss_*.sql` i polityk RLS na każdej nowej tabeli. `README.md:15-22,188` potwierdza brak tabel, migracji i testów produktowych.
- `context/foundation/prd.md:116-122` definiuje izolację danych per konto jako warunek ochronny; `context/foundation/roadmap.md:66-79` nazywa „ścieżkę weryfikacji izolacji danych między kontami” elementem F-01.
- Nie istnieje `src/lib/database.types.ts`; klient Supabase nie jest typowany z bazy.
- `supabase/config.toml:5` ma `project_id = "10x-astro-starter"`; zmiana tej wartości nie należy do F-01.
- Lokalnie Docker nie jest na Windows PATH, ale działa w WSL Ubuntu (serwer 27.5.1); Node w WSL nie jest zainstalowany. CI na `ubuntu-latest` ma Docker, więc stanowi główną ścieżkę walidacji DB.

## Desired End State

Nowa tabela właścicielska może powstać przez skopiowanie szablonu z `supabase/migrations/README.md`: kolumna `user_id` z `default auth.uid()`, FK do `auth.users`, indeks oraz cztery polityki RLS. `npm run db:reset` aplikuje migracje i seed, `npm run db:test` udowadnia izolację między dwoma kontami i pilnuje, że każda tabela w `public` ma RLS i politykę, a `npm run db:types` odświeża typowany klient. CI wykonuje te same kroki i odrzuca migrację, która łamie wzorzec.

### Key Discoveries:

- Brakuje `supabase/migrations/` i `supabase/seed.sql`, mimo że seed jest włączony w `supabase/config.toml:60-65`.
- Klient działa wyłącznie na anon key (`src/lib/supabase.ts:5-20`); RLS jest jedyną ochroną, a nie dodatkową warstwą.
- Job `smoke` już ma lokalny Supabase (`ci.yml:39-53`) — dodanie `db reset`, `db test` i kontroli typów nie wymaga nowego runnera DB.
- Supabase CLI ma wbudowane pgTAP: testy w `supabase/tests/**/*.sql`, uruchamiane przez `supabase test db`, każdy plik w transakcji z rollbackiem. Tożsamość użytkownika ustawia się przez `set local role authenticated` i `set local request.jwt.claims`.
- Generator typów dla pustego schematu `public` zwraca `Tables: { [_ in never]: never }`; plik jest generowany, więc nie może być jednocześnie formatowany przez Prettier ani lintowany przez ESLint.
- `supabase test db` i `gen types --local` wymagają lokalnego stacku Supabase (Docker); w tym środowisku Docker jest tylko w WSL, a CI zapewnia Docker na runnerze.

## What We're NOT Doing

- Nie tworzymy tabel `clients`, `vehicles`, `services`, `profiles` ani `workshops` — to zakres S-02/S-03 albo poza PRD.
- Nie dodajemy UI, tras API ani CRUD dla danych produktowych.
- Nie dodajemy HTTP-owego smoke testu izolacji z dwoma kontami; wymagałby realnej tabeli produktowej, więc wraca w S-02.
- Nie dodajemy event triggera automatycznie włączającego RLS ani automatycznego generowania polityk.
- Nie automatyzujemy `supabase db push` na produkcję i nie dodajemy nowych sekretów CI; produkcja pozostaje ręczna.
- Nie dodajemy guardu dla widoków (`security_invoker`) ani funkcji `SECURITY DEFINER` — w F-01 nie ma takich obiektów.
- Nie dodajemy JS-owego runnera testów ani zależności walidacyjnych.
- Nie zmieniamy `project_id` w `supabase/config.toml` ani nie wykonujemy migracji na produkcji w ramach F-01.
- Nie zmieniamy istniejącego przepływu auth ani polityki deployu Workera.

## Implementation Approach

Traktujemy konwencję jak kod: jedna migracja bazowa tworzy schemat `private`, `seed.sql` domyka reset, a `supabase/migrations/README.md` jest kanonicznym szablonem. Wzorzec jest natychmiast wykonywalny dzięki testowi pgTAP z fixture dwóch kont oraz meta-testowi, który skanuje katalog `public`. CI uruchamia oba testy na lokalnym Supabase i sprawdza, że wygenerowane typy są aktualne. Produkcja pozostaje ręczna i addytywna, zgodnie z decyzją o braku automatycznego `db push`.

## Critical Implementation Details

- **Docker i lokalny stack** — `db:reset`, `db:test` i `db:types` wymagają uruchomionego `supabase start` (Docker). Na tej maszynie Docker działa w WSL Ubuntu, a nie na Windows PATH; użyj samodzielnego CLI Supabase w WSL w wersji zgodnej z `package.json` albo Docker Desktop. Lokalny `npm run db:reset` może poprosić o potwierdzenie; CI używa `--yes`. CI jest autorytatywną walidacją. Nigdy nie kieruj testów na `--linked`/`--remote` ani nie uruchamiaj `db reset` przeciw produkcji.
- **Tożsamość w pgTAP** — polityki są `to authenticated`, więc test musi wykonać `set local role authenticated` i ustawić `request.jwt.claims` jako JSON z `sub`; `auth.uid()` czyta `sub`. Do inspekcji danych bez RLS użyj `reset role`. Każdy plik testowy otwiera `begin` i kończy `rollback`; CLI również rollbackuje testy.
- **Fixture użytkowników** — oficjalny wzorzec to `insert into auth.users (id, email)`. Jeśli lokalny schemat auth wymaga więcej kolumn NOT NULL, dodaj standardowe wartości (`instance_id`, `aud`, `role`, `encrypted_password`, `email_confirmed_at`) zamiast osłabiać FK w fixture.
- **Generowane typy** — `src/lib/database.types.ts` jest artefaktem CLI. Nie edytuj go ręcznie; regeneruj przez `npm run db:types`. Plik jest wykluczony z ESLint i Prettier, a CI regeneruje go i sprawdza `git diff`, żeby wykryć dryf.
- **Migracje produkcyjne** — Supabase nie cofa migracji automatycznie. Każda migracja musi być addytywna i zgodna wprzód; `supabase db push` wykonuje się ręcznie po `supabase link`, po zielonym CI.

## Phase 1: Fundament migracji i konwencja RLS

### Overview

Ta faza tworzy infrastrukturę migracji i kanoniczny szablon tabeli właścicielskiej, nie dodając żadnej tabeli produktowej. Po jej zakończeniu `db reset` działa deterministycznie, a kolejne wycinki mają jedno miejsce, z którego kopiują model właściciela i polityki.

### Changes Required:

#### 1. Migracja bazowa ze schematem `private`

**File**: `supabase/migrations/<timestamp>_baseline_private_schema.sql` (wygenerowany przez `npx supabase migration new baseline_private_schema`)

**Intent**: Udowodnić, że mechanizm migracji działa, i zarezerwować schemat `private` na przyszłe funkcje wewnętrzne, które nie są wystawiane przez PostgREST.

**Contract**: Migracja tworzy `private` przez `create schema if not exists private` i dodaje komentarz do schematu. Nie tworzy tabel, nie przyznaje grantów i nie zmienia listy schematów w `supabase/config.toml` (tylko `public` i `graphql_public` są wystawione).

#### 2. Seed bazy

**File**: `supabase/seed.sql`

**Intent**: Zaspokoić `[db.seed]` z `supabase/config.toml:60-65` i zapewnić, że `supabase db reset` kończy się sukcesem bez danych produktowych.

**Contract**: Plik zawiera wyłącznie komentarz wyjaśniający, że F-01 nie dodaje danych seed, a fixture testowe budują się i rollbackują w transakcjach.

#### 3. Dokumentacja i szablon wzorca

**File**: `supabase/migrations/README.md`

**Intent**: Dać jedną, kanoniczną instrukcję, z której S-02–S-07 kopiują model właściciela i polityki, wraz z komendami lokalnymi i produkcyjnymi.

**Contract**: Dokument opisuje nazewnictwo migracji, zasadę addytywności, obowiązkowe elementy tabeli właścicielskiej, indeks, RLS, cztery polityki, `to authenticated`, `(select auth.uid())`, regułę `user_id` w tabelach powiązanych, kolejność `db reset` → `db test` → `db types` oraz ręczne `link` + `db push`. Zawiera następujący szablon:

```sql
create table public.<table> (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- kolumny produktowe
  created_at timestamptz not null default now()
);

create index <table>_user_id_idx on public.<table> (user_id);

alter table public.<table> enable row level security;

create policy "<table>_select_own" on public.<table>
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "<table>_insert_own" on public.<table>
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "<table>_update_own" on public.<table>
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "<table>_delete_own" on public.<table>
  for delete to authenticated
  using ((select auth.uid()) = user_id);
```

#### 4. Skrypty npm dla bazy

**File**: `package.json`

**Intent**: Wystawić powtarzalne komendy lokalne i CI bez nowych zależności.

**Contract**: Skrypty `db:reset` (`supabase db reset`), `db:test` (`supabase test db`) i `db:types` (`supabase gen types typescript --local --schema public > src/lib/database.types.ts`). `db:types` zapisuje plik poza `node_modules`, w `src/lib/database.types.ts`.

### Success Criteria:

#### Automated Verification:

- Po `npx supabase start` migracja bazowa i seed aplikują się bez błędów: `npm run db:reset`.
- Lint przechodzi: `npm run lint`.
- Typecheck przechodzi: `npx astro sync && npx astro check`.

#### Manual Verification:

- `supabase/migrations/README.md` zawiera wszystkie elementy szablonu: `user_id`, FK z `on delete cascade`, indeks, RLS, cztery polityki, `to authenticated`, `(select auth.uid())` i regułę dla tabel powiązanych.
- `supabase/migrations/` zawiera migrację bazową, a `supabase/seed.sql` istnieje; reset nie tworzy żadnej tabeli produktowej i nie wystawia schematu `private` przez API.

**Implementation Note**: Po tej fazie i zielonych automatycznych kontrolach zatrzymaj się po potwierdzenie człowieka, że szablon i reset są zrozumiałe, przed przejściem do testów.

---

## Phase 2: Testy izolacji i guard RLS

### Overview

Ta faza zamienia wzorzec w wykonywalny kontrakt. Fixture test sprawdza semantykę polityk na dwóch kontach, a meta-test pilnuje, że każda przyszła tabela w `public` ma włączony RLS i co najmniej jedną politykę.

### Changes Required:

#### 1. Test izolacji właściciela

**File**: `supabase/tests/database/owner_isolation_test.sql`

**Intent**: Udowodnić, że szablon z Fazy 1 faktycznie izoluje konta we wszystkich operacjach i że `user_id` domyślnie przyjmuje tożsamość zalogowanego użytkownika.

**Contract**: Test jest opakowany w `begin`/`rollback`, deklaruje `plan(8)`, tworzy dwóch użytkowników `auth.users` (A i B), tworzy tabelę `public.owner_isolation_probe` dokładnie według szablonu, seeduje dwa wiersze A i jeden B, a następnie wykonuje asercje jako `authenticated` z `request.jwt.claims`. Zakres asercji: A widzi tylko swoje dwa wiersze; B widzi tylko swój; A nie aktualizuje i nie usuwa wiersza B; A nie wstawia wiersza z `user_id` B (`42501`); A nie zmienia `user_id` własnego wiersza na B (`42501`); insert bez `user_id` dostaje A; usunięcie użytkownika A kaskaduje wiersze A, a wiersz B zostaje. Kluczowy fragment tożsamości:

```sql
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
```

#### 2. Meta-test guardu RLS

**File**: `supabase/tests/database/rls_guard_test.sql`

**Intent**: Wymusić warunek ochronny PRD: żadna tabela w `public` nie może istnieć bez RLS i polityki. Test ma też sprawdzić sam siebie, żeby awaria zapytania nie była cicho ignorowana.

**Contract**: Test deklaruje `plan(2)`. Pierwsza asercja uruchamia zapytanie katalogowe po `pg_class`/`pg_policies` i oczekuje zera tabel w `public`, które mają wyłączony RLS albo zero polityk. Druga asercja tworzy w transakcji `public.rls_guard_probe` bez RLS i oczekuje, że zapytanie wskaże dokładnie tę tabelę; rollback usuwa fixture. Zapytanie:

```sql
select count(*)::int
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and (
    not c.relrowsecurity
    or not exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = c.relname
    )
  );
```

### Success Criteria:

#### Automated Verification:

- `npm run db:reset && npm run db:test` przechodzi i uruchamia dwa pliki testowe.
- Test izolacji potwierdza widoczność A/B, blokadę cross-account UPDATE/DELETE, `42501` dla cross-account INSERT i zmiany właściciela, domyślne `user_id` oraz kaskadę.
- Meta-test potwierdza zero naruszeń w realnym schemacie i wykrywa tabelę-probe bez RLS.
- Drugie uruchomienie `npm run db:test` bez resetu również przechodzi (brak pozostałości fixture).

#### Manual Verification:

- Wyjście `pg_prove` kończy się `Result: PASS`, bez `Bad plan` ani błędów psql; oba pliki są opakowane w transakcję i ustawiają tożsamość przez `set local`.

**Implementation Note**: Po tej fazie i zielonych testach zatrzymaj się po potwierdzenie człowieka, że scenariusze izolacji pokrywają oczekiwany model.

---

## Phase 3: Typy TypeScript z bazy

### Overview

Ta faza domyka łańcuch „migracja → wygenerowane typy → typowany klient”. Ponieważ F-01 nie ma tabel produktowych, plik typów będzie prawie pusty, ale mechanizm i wyłączenia formatterów są gotowe na S-02.

### Changes Required:

#### 1. Wygenerowany plik typów

**File**: `src/lib/database.types.ts`

**Intent**: Dostarczyć commitowany artefakt `Database` generowany z lokalnego schematu `public`, który S-02 odświeży po dodaniu pierwszej tabeli.

**Contract**: Plik powstaje wyłącznie przez `npm run db:types`; nie jest edytowany ręcznie. Generuj go po `npm run db:reset`, żeby typy odzwierciedlały migracje, a nie ręczne zmiany w lokalnej bazie. Zawiera eksport `Database` i standardowe helpery generatora dla pustego schematu `public`. Nie dodajemy do niego nagłówka ani komentarzy, żeby regeneracja była czysta.

#### 2. Typowany klient Supabase

**File**: `src/lib/supabase.ts`

**Intent**: Powiązać klienta SSR z typami bazy, żeby przyszłe zapytania były sprawdzane przez TypeScript bez zmiany zachowania auth.

**Contract**: Import typu `Database` z `@/lib/database.types` i `createServerClient<Database>(...)`; gałąź `null` przy braku `SUPABASE_URL`/`SUPABASE_KEY` pozostaje bez zmian.

#### 3. Wyłączenia formattera i lintera

**Files**: `eslint.config.js`, `.prettierignore`

**Intent**: Zapobiec konfliktowi między generowanym plikiem a `npm run lint` i `npm run format`; bez tego regeneracja i formatowanie walczyłyby o kształt pliku.

**Contract**: `eslint.config.js` dostaje globalny wpis `ignores: ["src/lib/database.types.ts"]`. Nowy `.prettierignore` zawiera `src/lib/database.types.ts` z komentarzem, że plik jest generowany przez `npm run db:types`, oraz `supabase/**/*.sql`, bo Prettier nie ma parsera SQL.

### Success Criteria:

#### Automated Verification:

- `npm run db:reset && npm run db:types` generuje plik, a drugie uruchomienie nie zostawia diffu: `git diff --exit-code -- src/lib/database.types.ts`.
- Lint przechodzi z wyłączonym plikiem: `npm run lint`.
- Typecheck przechodzi z typowanym klientem: `npx astro sync && npx astro check`.
- Build produkcyjny przechodzi: `npm run build`.

#### Manual Verification:

- `npm run format` nie modyfikuje `src/lib/database.types.ts` (`git diff` czysty dla tego pliku).
- Logowanie, `/dashboard` i wylogowanie nadal działają w `npm run dev` z skonfigurowanym Supabase; typowany klient nie zmienił zachowania auth.

**Implementation Note**: Po tej fazie i zielonych kontrolach zatrzymaj się po potwierdzenie człowieka, że typowany klient i wyłączenia formatterów są akceptowalne.

---

## Phase 4: CI i dokumentacja operacyjna

### Overview

Ta faza sprawia, że wzorzec jest egzekwowany przez CI i opisany dla człowieka oraz agenta. CI używa CLI z `devDependencies`, aplikuje migracje, uruchamia testy DB i odrzuca nieaktualne typy; deploy Workera pozostaje bez zmian.

### Changes Required:

#### 1. Job `smoke` w CI

**File**: `.github/workflows/ci.yml`

**Intent**: Uruchamiać migracje, testy RLS i kontrolę typów na tym samym lokalnym Supabase, którego używa smoke, bez nowych sekretów i bez drugiego CLI.

**Contract**: Usuń krok `supabase/setup-cli@v1` i używaj `npx supabase` (wersja z `package.json`) dla `start`, `status` i `stop`. Po starcie stacku dodaj reset z `--yes`, `npm run db:test`, regenerację typów i `git diff --exit-code -- src/lib/database.types.ts`. Kolejność: start → reset → testy DB → kontrola typów → build → preview → smoke. Job `deploy` pozostaje bez zmian.

```yaml
- name: Reset database and run RLS tests
  run: |
    npx supabase db reset --yes
    npm run db:test
- name: Verify generated database types
  run: |
    npm run db:types
    git diff --exit-code -- src/lib/database.types.ts
```

#### 2. README

**File**: `README.md`

**Intent**: Opisać rzeczywisty stan po F-01 i dać instrukcję lokalną oraz produkcyjną bez odwołań do nieistniejących migracji.

**Contract**: Zaktualizuj status (fundament migracji/RLS i testy pgTAP są zaimplementowane; model klientów/aut/usług pozostaje planowany), strukturę projektu (`supabase/migrations/`, `supabase/tests/database/`, `supabase/seed.sql`, `src/lib/database.types.ts`), szybki start (reset po starcie Supabase), tabelę skryptów (`db:reset`, `db:test`, `db:types`), sekcję testów (Docker, pgTAP, transakcje) oraz CI/deploy (reset/testy/typy w jobie smoke; ręczne `supabase link` + `supabase db push` na produkcję, bez nowych sekretów). Zaktualizuj też akapit o `supabase/` i zdanie o braku migracji/testów (`README.md:22,188,192`), a w wymaganiach wstępnych oznacz Docker jako wymagany do lokalnego Supabase i testów DB (opcjonalny tylko przy pracy z chmurą).

#### 3. AGENTS.md

**File**: `AGENTS.md`

**Intent**: Dać przyszłym agentom jednoznaczne reguły, których nie mogą wywnioskować z kodu, i usunąć nieaktualne stwierdzenie o braku testów bazy.

**Contract**: Zaktualizuj pierwszy akapit, że fundament danych/RLS istnieje, a funkcje produktowe pozostają planowane. W `Commands` dodaj `npm run db:reset`, `npm run db:test`, `npm run db:types` i wymaganie Dockera. W `Critical rules` dodaj: każda nowa tabela w `public` kopiuje `supabase/migrations/README.md` (`user_id`, FK, indeks, RLS, cztery polityki), a `src/lib/database.types.ts` jest generowany i nieedytowalny. Zmień zdanie o braku runnera na: brak JS-owego runnera, testy DB przez pgTAP. W `CI and git` dopisz ręczne `supabase link` + `supabase db push` dla produkcji.

### Success Criteria:

#### Automated Verification:

- `npx astro sync && npm run lint && npx astro check && npm run build` przechodzi lokalnie.
- `npm run db:reset && npm run db:test && npm run db:types` przechodzi lokalnie i `git diff --exit-code -- src/lib/database.types.ts` jest czysty.
- Po pushu `gh run list --workflow=ci.yml --limit 1` pokazuje zielony najnowszy run.

#### Manual Verification:

- Log CI pokazuje kroki reset/reset testów/kontroli typów oraz brak nowych sekretów; job `deploy` i konfiguracja Workera są niezmienione.
- Instrukcja README pozwala przejść od czystego checkoutu przez `supabase start`, `db:reset`, `db:test` i `db:types`; procedura produkcyjna `link` + `db push` jest opisana i nie jest wykonywana automatycznie.

**Implementation Note**: Po tej fazie zatrzymaj się po potwierdzenie człowieka, że CI i dokumentacja operacyjna są zaakceptowane.

---

## Testing Strategy

### Unit Tests:

- Brak JS-owego runnera; testy jednostkowe warstwy danych są realizowane przez pgTAP.
- `owner_isolation_test.sql` pokrywa: widoczność SELECT per konto, blokadę UPDATE/DELETE na cudzym wierszu, odrzucenie INSERT z cudzym `user_id`, odrzucenie zmiany `user_id` na cudze, domyślne `user_id` z `auth.uid()` i kaskadę przy usunięciu konta.
- `rls_guard_test.sql` pokrywa: zero naruszeń w realnym schemacie oraz wykrycie tabeli bez RLS (self-check).

### Integration Tests:

- CI job `smoke` uruchamia lokalny Supabase, aplikuje migracje, wykonuje testy pgTAP, sprawdza świeżość typów, buduje aplikację i uruchamia istniejący smoke auth.
- Brak HTTP-owego testu izolacji do czasu pierwszej tabeli produktowej w S-02.

### Manual Testing Steps:

1. Uruchom `npx supabase start`, następnie `npm run db:reset` i sprawdź, że migracja bazowa oraz pusty seed kończą się sukcesem.
2. Uruchom `npm run db:test` i przeczytaj wyjście `pg_prove`; potwierdź `Result: PASS` i brak błędów planu.
3. Uruchom `npm run db:reset`, potem `npm run db:types` i sprawdź, że `src/lib/database.types.ts` nie zmienia się przy drugim uruchomieniu.
4. Uruchom `npm run format` i potwierdź, że generowany plik typów nie jest modyfikowany.
5. Uruchom aplikację z Supabase i przejdź logowanie → `/dashboard` → wylogowanie; potwierdź brak regresji auth.

## Performance Considerations

- Każda tabela właścicielska dostaje indeks na `user_id`, więc filtrowanie RLS nie wymaga pełnego skanu przy rosnącej historii.
- Polityki używają `(select auth.uid())`, co pozwala Postgresowi obliczyć tożsamość raz na zapytanie zamiast per wiersz.
- Osobne polityki per operacja są czytelne i pozwalają później różnicować reguły bez przepisywania jednej polityki `for all`.
- F-01 nie dodaje tabel ani zapytań runtime, więc nie zmienia czasu odpowiedzi aplikacji; koszt pojawi się dopiero w S-02.

## Migration Notes

- Migracja bazowa jest addytywna i nie dotyka danych; można ją wdrożyć na produkcję razem z pierwszą migracją produktową w S-02 albo wcześniej ręcznie.
- Wszystkie migracje są forward-only; Supabase nie cofa ich automatycznie. Zmiany łamiące kompatybilność wymagają osobnej, addytywnej migracji i ręcznej decyzji.
- `supabase db reset` działa wyłącznie lokalnie; produkcja używa `supabase link` + `supabase db push` po zielonym CI.
- `supabase/seed.sql` jest celowo pusty; testy pgTAP tworzą własne fixture i rollbackują je, więc nie zostawiają danych w lokalnej bazie.
- Zmiana `project_id` w `supabase/config.toml` nie jest częścią F-01; jej ewentualne wykonanie wymaga osobnej decyzji, bo zmienia nazwy kontenerów i wolumenów lokalnych.

## References

- PRD: `context/foundation/prd.md` — Access Control (`:116-122`), Guardrails (`:40-45`), NFR.
- Roadmapa: `context/foundation/roadmap.md` — F-01 (`:66-79`), zależności S-02/S-03.
- Zasady repozytorium: `AGENTS.md` (critical rules, commands), `README.md` (`:15-22,188`).
- Obecny klient i middleware: `src/lib/supabase.ts:5-20`, `src/middleware.ts:4-22`.
- CI: `.github/workflows/ci.yml:27-55` (smoke), `:57-103` (deploy).
- Supabase: `supabase/config.toml:53-65` (seed/migrations), brak `supabase/migrations/` i `supabase/seed.sql` przed F-01.
- Dokumentacja Supabase: [Testing your database](https://supabase.com/docs/guides/database/testing), [Test RLS policies with pgTAP](https://supabase.com/docs/guides/database/postgres/testing-row-level-security), [CLI test db](https://supabase.com/docs/reference/cli/supabase-test-db), [Generating TypeScript types](https://supabase.com/docs/guides/api/generating-types).
- Lekcje projektu: `context/foundation/lessons.md:5-10` (praca solo, bezpośrednie commity na `master`).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Fundament migracji i konwencja RLS

#### Automated

- [x] 1.1 Reset bazy aplikuje migrację bazową i pusty seed bez błędów — 4384fbd
- [x] 1.2 Lint przechodzi — 4384fbd
- [x] 1.3 Typecheck przechodzi — 4384fbd

#### Manual

- [x] 1.4 Szablon w `supabase/migrations/README.md` zawiera wszystkie wymagane elementy wzorca — 4384fbd
- [x] 1.5 Migracja bazowa i `seed.sql` istnieją, a reset nie tworzy tabel produktowych — 4384fbd

### Phase 2: Testy izolacji i guard RLS

#### Automated

- [x] 2.1 `db:reset` i `db:test` przechodzą z dwoma plikami testowymi — 57cd4ab
- [x] 2.2 Test izolacji potwierdza SELECT/INSERT/UPDATE/DELETE, domyślne `user_id` i kaskadę — 57cd4ab
- [x] 2.3 Meta-test potwierdza zero naruszeń i wykrywa tabelę-probe bez RLS — 57cd4ab
- [x] 2.4 Drugie uruchomienie `db:test` bez resetu przechodzi — 57cd4ab

#### Manual

- [x] 2.5 Wyjście `pg_prove` kończy się `Result: PASS`, a testy są transakcyjne — 57cd4ab

### Phase 3: Typy TypeScript z bazy

#### Automated

- [x] 3.1 `db:types` generuje plik, a drugie uruchomienie nie zostawia diffu — 7ab5f00
- [x] 3.2 Lint przechodzi z wyłączonym generowanym plikiem — 7ab5f00
- [x] 3.3 Typecheck przechodzi z typowanym klientem — 7ab5f00
- [x] 3.4 Build produkcyjny przechodzi — 7ab5f00

#### Manual

- [x] 3.5 `npm run format` nie modyfikuje generowanego pliku typów — 7ab5f00
- [x] 3.6 Logowanie, `/dashboard` i wylogowanie nadal działają — 7ab5f00

### Phase 4: CI i dokumentacja operacyjna

#### Automated

- [x] 4.1 `lint`, `astro check` i `build` przechodzą lokalnie — 339912d
- [x] 4.2 `db:reset`, `db:test` i `db:types` przechodzą lokalnie bez diffu typów — 339912d
- [x] 4.3 Najnowszy run CI na `master` jest zielony — 339912d

#### Manual

- [x] 4.4 Log CI pokazuje reset/testy/kontrolę typów, brak nowych sekretów i niezmieniony deploy — 339912d
- [x] 4.5 README i AGENTS.md poprawnie opisują workflow lokalny i ręczną migrację produkcyjną — 339912d
