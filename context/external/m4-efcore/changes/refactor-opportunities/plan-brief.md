# Refactor opportunities — Plan Brief

> Full plan: `context/changes/refactor-opportunities/plan.md`
> Change: `context/changes/refactor-opportunities/change.md`
> Research: `context/changes/refactor-opportunities/research.md`

## What & Why

Research zmiany `refactor-opportunities` wyłonił pięć kandydatów refaktoringowych i zaproponował ranking: K4 (agregaty SQLite) → K2 (kontrakt nieudanego tłumaczenia) → K1 (wyodrębnienia z hotspotów), odkładając K3 (publiczne API) i K5 (DEBUG-owy strażnik immutability). Ten plan realizuje cały ranking jako trzy niezależnie shippowalne fazy plus finałową bramkę weryfikacji — celem jest redukcja długu wiedzy (duplikat typów, ręczna księgowość stanu, mieszanie odpowiedzialności w `SelectExpression`) bez zmiany publicznego API i z jedną zamierzoną zmianą zachowania (granica foldingu w K4, pokryta testem).

## Starting Point

EF Core `main` @ `e8b2fabdf0` zawiera: `SqliteAggregateFunctionExpression` (212 linii, duplikat relacyjnego `AggregateFunctionExpression`, 4 użycia w 1 projekcie, 0 testów), rozproszoną decyzję o nieudanym tłumaczeniu (publiczny sentinel + nullable `ShapedQueryExpression?` + `TranslationErrorDetails` w 14 plikach `src`, ręczna księgowość `_untranslatedExpression`) oraz 5594-liniowy `SelectExpression` łączący drzewo SQL z kodem budowy zapytań (komentarz #31049 w `Quote()`). Siatka regresji to ~18,8 tys. asercji `AssertSql` i ~1418 `AssertTranslationFailed*`, ale brakuje bezpośrednich testów pipeline'u (N2).

## Desired End State

SQLite używa relacyjnego `AggregateFunctionExpression` (bez własnego typu, generatora i nullability), wszyscy providerzy korzystają z jednego pubternalnego typu wyniku tłumaczenia (publiczny sentinel, nullable sygnatury, `TranslationErrorDetails` i komunikaty bez zmian), a kod budowy zapytań `SelectExpression` mieszka w osobnym partialu z własnymi testami charakteryzującymi — przy zerowym diffie 14 plików `*.baseline.json` i zielonych bramkach każdej fazy.

## Key Decisions Made

| Decision         | Choice                                                                                                                             | Why (1 sentence)                                                                                       | Source |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ |
| Zakres planu     | K4 + K2 + K1 w fazach (kolejność rankingu); K3/K5 poza planem                                                                      | Odpowiada na cały ranking researchu i pozwala zatrzymać się po każdej fazie.                           | Plan   |
| K4 kształt       | Przejście na relacyjny `AggregateFunctionExpression` + usunięcie `SqliteAggregateFunctionExpression` i duplikatów po bramce parity | Typ jest pubternal i poza baseline, a bazowe ścieżki (generator/nullability/folding) pokrywają SQLite. | Plan   |
| Guardrail API    | Zero diffu 14 plików `*.baseline.json`; zmiany tylko w `.Internal`/`[EntityFrameworkInternal]`                                     | Brak breaking change dla providerów i użytkowników.                                                    | Plan   |
| Testy            | Testy charakteryzujące przed każdą zmianą kodu                                                                                     | Chronią wewnętrzne inwarianty niewidoczne w SQL baseline'ach (N2).                                     | Plan   |
| K2 podejście     | Pubternalny typ wyniku (`Translated` / `NotTranslated(node, reason)` / `Failed(details)`) za adapterem sentinela                   | Zastępuje rozproszoną decyzję i księgowość jawnym kontraktem bez zmiany publicznego API.               | Plan   |
| K2 rollout       | Wszystkie providery w jednej fazie, ścieżka po ścieżce: Relational → InMemory/Cosmos → SQL Server → SQLite                         | Faza zamyka spójny kontrakt, a kolejne kroki są osobno weryfikowalne.                                  | Plan   |
| K1 pierwszy szew | `SelectExpression` wg #31049 — mechaniczne wyodrębnienie do nowego partiala                                                        | Najsilniejszy sygnał autorski w kodzie i pierwszy krok bez zmiany API i zachowania.                    | Plan   |
| Weryfikacja      | Celowane bramki per faza + pełny `build.cmd`/`test.cmd`/`ApiBaselineTest` na końcu                                                 | Szybki feedback bez utraty pełnej siatki na końcu.                                                     | Plan   |

## Scope

**In scope:** K4 (testy charakteryzujące, rebase translatora, usunięcie typu i duplikatów, parity ścieżek generycznych), K2 (macierz testów, pubternalny typ wyniku, migracja rdzenia i 5 providerów, sprzątanie), K1 (testy charakteryzujące, przeniesienie członków `SelectExpression` do partiala), Faza 4 (pełny build/test i pełny `ApiBaselineTest`).

**Out of scope:** K3 (publiczne API/obsolete), K5 (DEBUG immutability/guard), równoległe pipeline'y Cosmos/InMemory, breaking changes w publicznym API, głębsza ekstrakcja współpracowników `SelectExpression`/`ExpressionTreeFuncletizer`/`ShaperProcessing`, korekta `context/map/repo-map.md`, migracje DB, nowe zależności, zmiany CI.

## Architecture / Approach

Trzy przyrostowe, zachowawcze refaktory w kolejności K4 → K2 → K1. Każda faza: testy charakteryzujące (zielone na obecnym kodzie) → zmiana produkcyjna → celowana bramka testowa i kontrola API baseline. K4 ścina równoległy typ SQLite do bazowego `AggregateFunctionExpression`; K2 wprowadza pubternalny typ wyniku mapowany na publiczny sentinel/nullable na granicy; K1 przenosi kod budowy zapytań do nowego partiala tej samej klasy (`SelectExpression` jest `sealed partial`). Finał to pełny build/test + pełny `ApiBaselineTest`.

## Phases at a Glance

| Phase                          | What it delivers                                                             | Key risk                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1. K4: agregaty SQLite         | Relacyjny `AggregateFunctionExpression` dla SQLite, usunięty typ i duplikaty | Różnica zachowania ścieżek generycznych (folding/type mapping) po przejściu na bazę     |
| 2. K2: typ wyniku tłumaczenia  | Pubternalny typ wyniku + migracja wszystkich providerów za adapterem         | Niezmienione komunikaty (1418 asercji) i escape'y sentinela (null vs sentinel vs throw) |
| 3. K1: szew `SelectExpression` | Kod budowy zapytań w osobnym partialu + testy charakteryzujące               | Rozmiar `SelectExpression` (6377 linii) i 53-członkowe API baseline                     |
| 4. Weryfikacja końcowa         | Pełny build/test i pełny `ApiBaselineTest`                                   | Niedostępne usługi (LocalDB/emulator Cosmos) mogą dać skips zamiast pełnego pokrycia    |

**Prerequisites:** `.\restore.cmd` i `. .\activate.ps1` (SDK .NET nie jest zainstalowany w workspace); LocalDB/emulator Cosmos dla odpowiednich testów funkcjonalnych; build/test wg skryptów repo (`build.cmd`, `test.cmd`).
**Estimated effort:** ~4 sesje implementacyjne (K4 ~1, K2 ~2, K1 ~1) + końcowa weryfikacja; przy wykonaniu agentowym mogą one zostać skrócone.

## Open Risks & Assumptions

- K4: generyczne ścieżki factory/folding zaczną obejmować SQLite (kierunek #39775) — granica foldingu zmienia SQL dla agregatu z zagnieżdżonym agregatem w orderingu; pokryte dedykowanym testem (Faza 1), wymaga przeglądu SQL.
- K2: `_untranslatedExpression` ma nieudokumentowane niuanse (pierwszy węzeł przez `??=`, brak resetu, sentinel w `Convert`) — macierz testów charakteryzujących musi je utrwalić przed zmianą.
- K2: typ wyniku musi być pubternal (IVT `EFCore` obejmuje tylko assembly testowe `Microsoft.EntityFrameworkCore.Tests`); jest to spójne z brakiem diffu baseline, ale wymaga przeglądu API.
- K1: mechaniczne wyodrębnienie do partiala porządkuje plik, ale nie odcina `SqlAliasManager` od `SelectExpression` — pełny kierunek #31049 to późniejsza zmiana.
- Środowisko bez SDK .NET/LocalDB/emulatora Cosmos ogranicza lokalną weryfikację pełnego zakresu do dostępnych projektów; pozostałe spadają na CI.

## Success Criteria (Summary)

- Uporządkowane agregaty SQLite działają identycznie przez relacyjny typ, a `SqliteAggregateFunctionExpression` i duplikaty znikają bez pojedynczej zmiany SQL baseline.
- Wszyscy providerzy podejmują decyzję o wyniku tłumaczenia w jednym miejscu, a publiczny kontrakt i komunikaty pozostają niezmienione.
- `SelectExpression` ma czytelnie wyodrębnioną odpowiedzialność budowy zapytań z testami charakteryzującymi, przy zerowym diffie `*.baseline.json` i zielonym pełnym build/test.
