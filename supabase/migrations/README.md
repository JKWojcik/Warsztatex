# Migracje Supabase

Ten katalog jest jedynym źródłem prawdy o schemacie bazy. Każda zmiana schematu to nowy plik migracji — nie edytuj migracji, która została już zaaplikowana lokalnie ani na produkcji.

## Nazewnictwo i tworzenie

Pliki nazywają się `<YYYYMMDDHHmmss>_<opis>.sql`, a timestamp generuje CLI:

```bash
npx supabase migration new <opis>
```

Opis pisz małymi literami z podkreśleniami, np. `baseline_private_schema`. Jeden plik to jedna logiczna zmiana schematu.

## Zasada addytywności

Migracje są wyłącznie addytywne i forward-only — Supabase nie cofa ich automatycznie, a `supabase db push` wykonuje je w kolejności na produkcji. Migracji, która trafiła na jakiekolwiek środowisko, nie zmieniaj i nie usuwaj; zmiany łamiące kompatybilność wprowadzaj nową, zgodną wprzód migracją.

Schemat `private` (migracja `baseline_private_schema`) jest zarezerwowany na funkcje wewnętrzne i nie jest wystawiany przez PostgREST — lista schematów API w `supabase/config.toml` pozostaje bez zmian.

## Szablon tabeli właścicielskiej

Każdą nową tabelę produktową w `public` twórz według tego szablonu:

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

### Obowiązkowe elementy i ich rola

- `id uuid primary key default gen_random_uuid()` — techniczny klucz wiersza, niezależny od tożsamości użytkownika.
- `user_id uuid not null default auth.uid() references auth.users (id) on delete cascade` — kolumna właściciela. Domyślna wartość bierze tożsamość z JWT, FK pilnuje spójności z `auth.users`, a `on delete cascade` usuwa dane konta razem z użytkownikiem.
- `created_at timestamptz not null default now()` — znacznik czasu w standardzie tabel w tym projekcie.
- `create index <table>_user_id_idx on public.<table> (user_id)` — RLS filtruje po `user_id` przy każdym zapytaniu; bez indeksu rośnie pełny skan tabeli.
- `alter table public.<table> enable row level security` — bez włączonego RLS polityki nie mają zastosowania, a anon key widzi całą tabelę.
- Cztery polityki (`select`, `insert`, `update`, `delete`) z `to authenticated` — polityki dotyczą wyłącznie zalogowanych użytkowników. `(select auth.uid())` pozwala Postgresowi obliczyć tożsamość raz na zapytanie zamiast dla każdego wiersza. `using` w `select`, `update` i `delete` ukrywa cudze wiersze, a `with check` w `insert` i `update` odrzuca zapis wiersza z cudzym `user_id` (błąd `42501`).

## Tabele powiązane

Każda tabela powiązana (np. `vehicles` wskazujące na `clients`) dostaje własne `user_id` z tym samym `default auth.uid()` i kompletem czterech polityk. Nie polegaj na FK do tabeli nadrzędnej ani na `join` wewnątrz polityki: RLS działa per tabela, a polityka z `join` jest wolniejsza i łatwo ją ominąć. Relację do rodzica trzymaj przez FK (`references public.<parent> (id) on delete cascade`), a `user_id` jest jej niezależnym zabezpieczeniem.

Żeby FK nie pozwolił wskazać rodzica innego konta, tabela nadrzędna dostaje `unique (id, user_id)`, a tabela powiązana — composite FK po obu kolumnach:

```sql
-- na tabeli nadrzędnej
alter table public.clients
  add constraint clients_id_user_id_key unique (id, user_id);

-- w tabeli powiązanej
client_id uuid not null,
foreign key (client_id, user_id)
  references public.clients (id, user_id) on delete cascade
```

## Weryfikacja lokalna

Po każdej zmianie schematu uruchom po kolei (wymaga Dockera i `npx supabase start`):

```bash
npm run db:reset   # aplikuje wszystkie migracje i supabase/seed.sql od zera
npm run db:test    # uruchamia testy pgTAP z supabase/tests/database
npm run db:types   # regeneruje src/lib/database.types.ts z lokalnego schematu
```

Kolejność jest istotna: testy i typy muszą powstać na bazie odtworzonej wyłącznie z migracji, a nie na ręcznych zmianach w lokalnej bazie. `db:reset` czyści i odtwarza lokalną bazę; testy pgTAP tworzą fixture w transakcji i rollbackują je, więc nie zostawiają danych. Pliku `src/lib/database.types.ts` nie edytuj ręcznie — odświeżaj go wyłącznie przez `npm run db:types`.

## Produkcja

Produkcja nie jest aktualizowana automatycznie. Po zielonym CI i przejrzeniu migracji wykonaj ręcznie:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`supabase db reset` działa wyłącznie lokalnie — nigdy nie kieruj go na projekt zdalny. `db push` uruchamia wszystkie nieaplikowane migracje po kolei i nie cofa zmian, dlatego błąd w migracji naprawia się nową, korygującą migracją.
