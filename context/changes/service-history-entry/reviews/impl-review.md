<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Zapis usługi i lista usług auta (S-03) — plan implementacji

- **Plan**: context/changes/service-history-entry/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-15
- **Verdict**: APPROVED
- **Findings**: 0 critical 1 warning 3 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — `q=*` zachowuje się jak wildcard w PostgREST `ilike`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/records.ts:195-197 (użycie: src/pages/vehicles/[id].astro:85)
- **Detail**: `escapeLikePattern` eskejpuje `\`, `%` i `_`, ale PostgREST traktuje `*` jako alias `%` w `like`/`ilike`. Potwierdzone realnym żądaniem: przy dwóch usługach `GET /vehicles/<id>?q=*` zwrócił obie, a `?q=%25` i `?q=_` poprawnie nie zwróciły żadnej. Filtr nie jest więc w pełni „fragmentem opisu”, jak deklaruje plan i README, choć nie jest to wstrzyknięcie (wartości są parametryzowane).
- **Fix**: Odrzucać `*` w `parseServiceFilter` (`SERVICE_FILTER_INVALID_MESSAGE`) i dodać przypadek jednostkowy oraz krok smoke `?q=*`; alternatywę (udokumentować `*` jako wildcard) wybierz tylko świadomie.
- **Decision**: FIXED (Fix) — parser odrzuca `*`, test jednostkowy i krok smoke przechodzą

### F2 — Brak limitu historii usług przy `max_rows = 1000`

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/vehicles/[id].astro:81-99
- **Detail**: Zapytanie o usługi nie ma `.limit()`; przy `max_rows = 1000` długa historia zostanie po cichu ucięta do najnowszych wpisów bez informacji dla użytkownika. Plan świadomie odkłada paginację, więc to trade-off, nie drift.
- **Fix**: Dodać jawny limit z komunikatem „najnowsze N” albo założyć follow-up paginacji przed osiągnięciem skali 1000 wpisów.
- **Decision**: FIXED (Fix) — paginacja po 25 wpisów (`?page=N`, `SERVICE_PAGE_SIZE`, count-first, strona poza zakresem z linkiem do ostatniej); zweryfikowana na 26 usługach

### F3 — Wspólny `loadFailed` przypisuje błąd usług do danych auta

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/vehicles/[id].astro:141,177-184
- **Detail**: `loadFailed` łączy błąd zapytania o auto i o usługi; awaria samych usług pokazuje „Nie udało się pobrać danych auta” i ukrywa całą historię, choć auto wczytano poprawnie. Awaria właściciela jest już osobno oznaczona.
- **Fix**: Rozdzielić `vehicleFailed` i `servicesFailed` (neutralny komunikat dla części danych); listę ukrywać tylko przy błędzie usług.
- **Decision**: PENDING

### F4 — Formularz usługi akceptuje dowolny allowlistowany kod `info`

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/services/new.astro:68
- **Detail**: Sąsiednie strony zawężają `info` do własnego kodu (np. `vehicle-created`), a `/services/new` przyjmuje każdy kod z `RECORD_INFO_MESSAGES`; `/services/new?info=created` pokaże „Klient został dodany.” na formularzu usługi. Wartość jest allowlistowana, więc to nieszkodliwa niespójność, ale żaden redirect nie ustawia tam `info`.
- **Fix**: Zawęzić obsługę do `info === "service-created"` albo usunąć obsługę `info` z formularza.
- **Decision**: FIXED (Fix) — `info` zawężone do `service-created`
