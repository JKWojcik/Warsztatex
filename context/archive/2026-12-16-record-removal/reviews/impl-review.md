<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Usuwanie zapisanych danych klientów, aut i usług (S-06)

- **Plan**: context/changes/record-removal/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-16
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

## Findings

### F1 — Stub `eq` w testach usuwania nie wykrywa dodatkowych filtrów

- **Severity**: ℹ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/record-deletions.test.ts:43-46
- **Detail**: Stub `eq()` nadpisuje `capture.eqColumn`/`capture.eqValue`, więc asercje sprawdzają tylko ostatnie wywołanie `.eq`. Regresja łańcucha `.eq("user_id", ...).eq("id", id)` nadal przeszłaby test, osłabiając regułę „delete filtruje wyłącznie po id, nigdy nie wysyła user_id” (analogiczny test `record-updates.test.ts` ma `expectNoTechnicalColumns`).
- **Fix**: Zbierać wszystkie wywołania `eq` w tablicę i asertować pełną listę `[["id", id]]` oraz brak `user_id`.
- **Decision**: FIXED via Fix now (eq calls captured as array; tests 15/15, eslint PASS)

## Notes

- **Plan adherence**: wszystkie elementy faz 1–5 mają werdykt MATCH (w tym literały komunikatów, nazwy operacji/logów, statusy 404/500/503, redirecty `303`, allowlisty `info`, linki „Usuń” jako `<a>` obok „Edytuj” i zachowane `data-href`).
- **Scope**: brak elementów EXTRA/MISSING/DRIFT; brak zmian schematu, migracji, `database.types.ts`, CI, `wrangler.jsonc`, middleware ani allowlisty `?error=`.
- **Zaakceptowana adaptacja**: `scripts/smoke.mjs` — `bodyIncludes` przyjmuje tablicę (istniejące stringi działają bez zmian).
- **Zaakceptowane ryzyko**: strony auta/usługi wczytują rekord przed DELETE (potrzebne do redirectu i re-renderu po błędzie); równoległa edycja przepisująca auto między odczytem a usunięciem może skierować komunikat `vehicle-deleted` na stronę byłego klienta — zachowanie nieszkodliwe w obrębie jednego konta.
- **Housekeeping**: `context/foundation/roadmap.md` ma niezatwierdzoną lokalną zmianę statusu S-06 na `in-progress` (zgodnie z zasadą nie była stagingowana, bo plik był brudny przed implementacją); do zatwierdzenia przed archiwizacją.
