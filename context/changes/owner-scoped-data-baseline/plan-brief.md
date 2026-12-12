# Fundament izolacji danych per konto — plan brief

> Full plan: `context/changes/owner-scoped-data-baseline/plan.md`

## What & Why

F-01 z roadmapy ma przygotować warstwę danych pod cały MVP: mechanizm migracji Supabase i wzorzec izolacji każdej tabeli per konto. PRD traktuje izolację danych jako warunek ochronny — konto jednego warsztatu nigdy nie może widzieć danych innego — więc fundament musi być wykonywalny i egzekwowany, zanim powstaną pierwsze tabele produktowe.

## Starting Point

Aplikacja ma działający Supabase Auth i chroniony `/dashboard`, ale nie ma katalogu migracji, pliku seed, tabel produktowych ani typów TypeScript z bazy. Klient działa na anon key i cookies, więc RLS jest jedyną granicą izolacji. CI już uruchamia lokalny Supabase w jobie `smoke`, a `AGENTS.md` wymaga migracji i RLS na każdej nowej tabeli.

## Desired End State

Deweloper dodaje nową tabelę, kopiując jeden szablon: `user_id` z `default auth.uid()`, FK do `auth.users`, indeks i cztery polityki RLS. `npm run db:reset` aplikuje migracje, `npm run db:test` udowadnia izolację dwóch kont i pilnuje RLS na wszystkich tabelach w `public`, a `npm run db:types` odświeża typowany klient. CI wykonuje te kroki i odrzuca migrację łamiącą wzorzec.

## Key Decisions Made

| Decision                  | Choice                                                                                                  | Why (1 sentence)                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Zakres pierwszej migracji | Tylko fundament: schemat `private`, seed i szablon; bez tabel produktowych                              | F-01 nie przesądza modelu klientów/aut, który należy do S-02.                         |
| Weryfikacja izolacji      | pgTAP: fixture dwóch kont + meta-test                                                                   | Testuje realne polityki RLS bez nowych zależności i działa w istniejącym jobie smoke. |
| Egzekwowanie RLS          | Meta-test w CI wymagający RLS i polityki na każdej tabeli w `public`                                    | Zamienia warunek ochronny PRD w automatyczny guard zamiast polegać na pamięci.        |
| Model właściciela         | `user_id` w każdej tabeli właścicielskiej                                                               | Upraszcza i przyspiesza polityki oraz czyni każdą tabelę niezależnie bezpieczną.      |
| Konwencja polityk         | `user_id uuid not null default auth.uid()` + cztery polityki `to authenticated` z `(select auth.uid())` | Zgodne z zaleceniami Supabase, precyzyjne per operacja i wydajne.                     |
| Dostarczanie migracji     | Ręcznie na produkcję po zielonym CI                                                                     | Brak nowych sekretów i przypadkowych destrukcyjnych zmian; pełna kontrola solo.       |
| Typy TypeScript           | Generować już teraz i commitować `src/lib/database.types.ts`                                            | Domyka łańcuch migracja → typy → typowany klient przed S-02.                          |

## Scope

**In scope:** migracja bazowa `private`, `seed.sql`, szablon i dokumentacja migracji, skrypty `db:reset`/`db:test`/`db:types`, test pgTAP izolacji, meta-test RLS, generowane typy, typowany klient, wyłączenia ESLint/Prettier, CI i dokumentacja operacyjna.

**Out of scope:** tabele `clients`/`vehicles`/`services`/`profiles`, UI i API produktowe, HTTP-owy smoke izolacji, event trigger auto-RLS, automatyczny `db push`, guard widoków, JS-owy runner testów, zmiana `project_id`, migracja produkcji w F-01.

## Architecture / Approach

Konwencja jest kodem: `supabase/migrations/README.md` zawiera kanoniczny szablon, testy pgTAP są wykonywalnym kontraktem, a meta-test skanuje katalog `public`. CI uruchamia lokalny Supabase, aplikuje migracje, wykonuje testy i sprawdza, że wygenerowane typy są aktualne. Produkcja pozostaje ręczna i addytywna.

## Phases at a Glance

| Phase                                 | What it delivers                                      | Key risk                                                                   |
| ------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- |
| 1. Fundament migracji i konwencja RLS | Baseline `private`, seed, szablon i skrypty npm       | Szablon może nie zostać wiernie skopiowany przez późniejsze wycinki.       |
| 2. Testy izolacji i guard RLS         | pgTAP fixture dwóch kont + meta-test RLS              | Fixture musi wiernie odpowiadać szablonowi i zachowaniom `auth.uid()`.     |
| 3. Typy TypeScript z bazy             | `db:types`, generowany plik, typowany klient, ignores | Pusty schemat daje prawie pusty plik; ryzykiem jest dryf przy regeneracji. |
| 4. CI i dokumentacja                  | Reset/testy/kontrola typów w CI, README i AGENTS      | Różnice CLI lub Docker mogą ujawnić się dopiero w CI.                      |

**Prerequisites:** Docker z lokalnym Supabase (na tej maszynie Docker jest w WSL Ubuntu; alternatywnie Docker Desktop lub CI) oraz Supabase CLI z `devDependencies`.
**Estimated effort:** około 2–3 sesji roboczych na cztery fazy; bez nowych zależności runtime.

## Open Risks & Assumptions

- Docker nie jest na Windows PATH; lokalne `db:reset`, `db:test` i `db:types` wymagają CLI w WSL albo Docker Desktop. CI na GitHub Actions jest autorytatywną walidacją.
- Fixture `auth.users` korzysta z oficjalnego wzorca `(id, email)`; jeśli lokalny schemat auth wymaga więcej kolumn NOT NULL, test trzeba uzupełnić standardowymi wartościami bez osłabiania FK.
- Generowany plik typów zależy od wersji CLI; skrypty używają wersji z `package.json`, a CI sprawdza `git diff`, więc dryf zostanie wykryty.
- F-01 nie zawiera tabel produktowych, więc wartość typów i testów izolacji w pełni ujawni się w S-02; nie należy dodawać tabel tylko po to, by zapełnić schemat.
- Ręczny `db push` na produkcję wymaga dyscypliny przed deployem; pominięcie migracji przy pierwszej tabeli produktowej może ujawnić się dopiero w runtime.
- Metryka sukcesu nie obejmuje zachowania Supabase Free (pauza projektu), bo F-01 weryfikuje wyłącznie lokalny stack i CI.

## Success Criteria (Summary)

- Nowa tabela skopiowana z szablonu ma RLS, cztery polityki i indeks; tabela bez RLS wywala meta-test i CI.
- Test pgTAP dowodzi, że konto A nie widzi ani nie modyfikuje danych konta B, a `user_id` domyślnie pochodzi z `auth.uid()`.
- `npm run db:types` i CI utrzymują typy w zgodzie ze schematem, a auth i deploy Workera pozostają bez regresji.
