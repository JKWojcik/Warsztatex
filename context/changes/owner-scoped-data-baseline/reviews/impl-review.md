<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Fundament izolacji danych per konto — plan implementacji

- **Plan**: context/changes/owner-scoped-data-baseline/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-14
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Meta-test RLS nie egzekwuje pełnego wzorca, mimo że dokumentacja to sugeruje

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: supabase/tests/database/rls_guard_test.sql:5-24
- **Detail**: Guard sprawdza wyłącznie `relrowsecurity` i istnienie jakiejkolwiek polityki. Tabela z jedną permisywną polityką `using (true)`, bez `with check`, bez kolumny `user_id`, indeksu i FK przejdzie CI. Tymczasem plan.md:23 i plan.md:262 oraz plan-brief.md:15 twierdzą, że CI „odrzuca migrację łamiącą wzorzec”. Dodatkowo zakres obejmuje tylko `relkind in ('r','p')`, więc widoki/matview/foreign tables w `public` (widok bez `security_invoker` omija RLS) oraz schemat `graphql_public` są poza kontrolą. Plan świadomie odłożył guard widoków, ale opis „wzorzec egzekwowany przez CI” jest silniejszy niż implementacja.
- **Fix A ⭐ Recommended**: Rozszerzyć meta-test (lub dodać drugi plik) o wierność szablonowi: cztery polityki z `cmd` SELECT/INSERT/UPDATE/DELETE, `to authenticated`, niepuste `with_check` dla INSERT/UPDATE, default `auth.uid()` w `pg_attrdef`, indeks na `user_id` i FK do `auth.users`; fail-fast dla widoków w `public` bez `security_invoker`.
  - Strength: Zamyka lukę, zanim S-02 skopiuje wzorzec; CI staje się realnym egzekwatorem warunku ochronnego PRD.
  - Tradeoff: Ok. 40–60 linii SQL w pgTAP; więcej katalogowych zapytań do utrzymania.
  - Confidence: MED — zapytania katalogowe są wykonalne, ale wymagają testu na lokalnym stacku (Docker niedostępny na Windows PATH).
  - Blind spot: Nie zweryfikowano zachowania zapytań katalogowych na wersji Postgresa używanej przez Supabase CLI.
- **Fix B**: Poprawić dokumentację (plan.md:23, plan.md:262, plan-brief.md:15), że guard egzekwuje RLS i co najmniej jedną politykę, a pełny guard wzorca przenieść do S-02.
  - Strength: Zgodne z literalnym kontraktem fazy 2; zero zmian w kodzie.
  - Tradeoff: Migracja łamiąca wzorzec (np. jedna permisywna polityka) przejdzie CI niezauważona.
  - Confidence: HIGH — dokumentacja przestaje obiecywać więcej niż kod robi.
  - Blind spot: None significant.
- **Decision**: FIXED via Fix A — meta-test rozszerzony do plan(8): wierność szablonowi (user_id/default, FK cascade, indeks, cztery polityki, security_invoker). Zweryfikowane lokalnie w WSL: Result: PASS (16 testów) + ad-hoc probe wykrywa permisywną politykę, brak user_id/FK/indeksu i widok bez security_invoker.

### F2 — Test izolacji nie pokrywa pozytywnego UPDATE/DELETE własnych wierszy ani roli anon

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/tests/database/owner_isolation_test.sql:63-76
- **Detail**: Test pokrywa wyłącznie negatywne ścieżki UPDATE/DELETE na cudzym wierszu. Polityka `using (false)` na UPDATE/DELETE przeszłaby suite — izolacja byłaby zachowana, ale aplikacja po cichu nie pozwalałaby właścicielowi modyfikować własnych danych. Brak też asercji, że rola `anon` widzi 0 wierszy.
- **Fix**: Dodać asercje: A aktualizuje własny wiersz (1 wiersz), A usuwa własny wiersz (1 wiersz) oraz rola `anon` widzi 0 wierszy; podnieść `plan()` i dostosować końcową asercję kaskady.
- **Decision**: FIXED — plan(11) plus asercje własnego UPDATE/DELETE i widoczności anon. Zweryfikowane lokalnie w WSL: Result: PASS (19 testów).

### F3 — Reguła dla tabel powiązanych nie chroni przed wskazaniem rodzica innego konta

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architecture
- **Location**: supabase/migrations/README.md:66
- **Detail**: Kanoniczna reguła wymaga własnego `user_id` w tabeli powiązanej, ale FK do rodzica sprawdza tylko `id`. Wiersz `vehicles` z `user_id = A` i `client_id` klienta B przechodzi RLS i FK, tworząc referencję do zasobu innego konta. Reguła obowiązuje od S-02, więc decyzja teraz kształtuje schemat produktowy.
- **Fix**: Dopisać do README wymóg `unique (id, user_id)` na tabeli nadrzędnej i composite FK `(parent_id, user_id) references public.<parent> (id, user_id)` w tabeli powiązanej; alternatywą jest jawna walidacja właściciela rodzica w polityce.
  - Strength: Wymusza spójność właściciela na poziomie bazy, bez `join` w politykach (które README odradza).
  - Tradeoff: Szablon robi się bardziej złożony; każda tabela nadrzędna musi mieć dodatkowy unikalny klucz.
  - Confidence: HIGH — standardowy wzorzec composite FK.
  - Blind spot: Nie sprawdzono, czy przyszły model S-02 wymaga relacji wielopoziomowych, gdzie reguła wymagałaby rozszerzenia.
- **Decision**: FIXED — dodana reguła `unique (id, user_id)` + composite FK wraz z przykładem w `supabase/migrations/README.md`; `prettier --check` PASS.

### F4 — `db:types` z przekierowaniem `>` może obciąć commitowany plik typów przy błędzie generacji

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: package.json:16
- **Detail**: Shell najpierw czyści `src/lib/database.types.ts`, potem uruchamia `supabase gen types`. Gdy lokalny stack nie działa, plik zostaje pusty, a `git diff` pokazuje dryf typów zamiast faktycznej przyczyny; łatwo przypadkowo zacommitować pusty artefakt.
- **Fix**: Generować do pliku tymczasowego i podmieniać docelowy dopiero po sukcesie (np. skrypt Node w `scripts/`), zachowując komendę `npm run db:types` bez zmian dla użytkownika.
- **Decision**: FIXED — dodany `scripts/db-types.mjs`; `db:types` buforuje stdout i podmienia plik po sukcesie. Zweryfikowane: ścieżka błędu zostawia plik nietknięty (exit 1), ścieżka sukcesu regeneruje typy bajtowo identyczne (`git diff` = 0), ESLint i Prettier skryptu PASS.

### F5 — Procedura produkcyjna nie zawiera kroku backupu przed ręcznym `db push`

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: README.md:244-253
- **Detail**: README opisuje ręczne `link` + `db push` po zielonym CI, ale nie wymaga backupu ani planu przywrócenia. Migracje są forward-only, a `on delete cascade` do `auth.users` usuwa całą historię konta; błędna migracja na produkcji jest nieodwracalna. Faza 1 nie dotyka produkcji, więc to luka procesowa na pierwszy produkcyjny `db push` w S-02.
- **Fix**: Dopisać do sekcji produkcyjnej wymóg backupu/point-in-time recovery i weryfikacji przywrócenia przed pierwszym `db push` oraz po zmianach schematu.
- **Decision**: FIXED — dopisany wymóg aktualnego backupu/point-in-time recovery i weryfikacji przywrócenia przed pierwszym produkcyjnym `db push` w README.
