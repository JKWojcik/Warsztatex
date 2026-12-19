<!-- PLAN-REVIEW-REPORT -->

# Plan Review: Refactor opportunities — Plan implementacji

- **Plan**: `context/changes/refactor-opportunities/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-18
- **Verdict**: REVISE → SOUND (po poprawkach z triage)
- **Findings**: 0 critical · 2 warnings · 1 observation

## Verdicts

| Dimension             | Verdict |
| --------------------- | ------- |
| End-State Alignment   | PASS    |
| Lean Execution        | PASS    |
| Architectural Fitness | WARNING |
| Blind Spots           | WARNING |
| Plan Completeness     | WARNING |

## Grounding

54/54 paths ✓, 10/10 symbols ✓, brief↔plan ✓ (Progress 25/25 ✓)

## Findings

### F1 — K4: folding boundary zmienia SQL dla agregatu z zagnieżdżonym agregatem; brak przypadku i decyzji

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Faza 1 — punkty 1 i 4; kryteria 1.1/1.3
- **Detail**: Po przejściu na relacyjny `AggregateFunctionExpression` uporządkowany agregat staje się granicą w `GroupingAggregateFoldingExpressionVisitor` (`:63-66,95-103`); wcześniej `SqliteAggregateFunctionExpression` przechodził domyślnym traversalem. Kształt `GroupBy(...).Select(g => string.Join("|", g.OrderBy(e => g.Count()).Select(e => e.String)))` przed zmianą foldował `COUNT(*)` w `ORDER BY` wewnątrz `group_concat`, a po zmianie emituje skorelowany fallback (`RelationalSqlTranslatingExpressionVisitor.cs:1999-2016,2243`). Istniejące baseline'y SQLite tego nie pokrywają (`StringTranslationsSqliteTest.Join_with_ordering` `:1615-1627` sortuje po zwykłej kolumnie; testy foldingu w `NorthwindGroupByQuerySqliteTest` `:85-205` używają niezorderowanych agregatów). Plan mówił warunkowo „jeśli folding zmieni kształt zapytania, utrwalić testem”, a kryteria 1.1/1.3 wymagały testów zielonych przed zmianą i niezmienionych baseline'ów bez wskazania przypadku i oczekiwanego SQL. (Nowe pokrycie `ApplyTypeMapping` `:44-49` to mniejszy efekt — `:47` short-circuit dla niepustego `TypeMapping`.)
- **Fix ⭐ Recommended**: Dopisać do Fazy 1 (pkt 1) jawny test SQLite dla uporządkowanego `group_concat` z zagnieżdżonym agregatem w orderingu (np. `g.OrderBy(e => g.Count())`), utrwalić jego SQL przed zmianą i po zmianie (jako akceptowaną parity z SQL Server, gdzie agregat już jest granicą), i dostosować kryteria 1.1/1.3: istniejące baseline'y bez zmian, nowy kształt może zmienić SQL świadomie.
  - Strength: Zamyka realną lukę i zamienia warunkowe „jeśli” na konkretny, recenzowalny przypadek.
  - Tradeoff: Jedna dodatkowa para test/baseline i decyzja o akceptacji nowego SQL dla rzadkiego kształtu.
  - Confidence: HIGH — zmiana ścieżki potwierdzona w kodzie (`GroupingAggregateFoldingExpressionVisitor.cs:63,95-103`; `RelationalSqlTranslatingExpressionVisitor.cs:1999-2016`).
  - Blind spot: Testu nie uruchomiono (SDK .NET nie jest zainstalowany lokalnie); dokładny SQL do potwierdzenia po `.\restore.cmd`.
- **Decision**: FIXED — Fix in plan (2026-12-18)

### F2 — K2: typ wyniku nie zastąpi public/protected sygnatur — granicę adapterów trzeba doprecyzować

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architectural Fitness
- **Location**: Faza 2 — punkty 2–4; Desired End State
- **Detail**: Plan twierdził, że wszyscy providerzy używają nowego typu wyniku „ścieżka po ścieżce” i że jeden punkt decyzyjny zastępuje porównania sentinela — przy zakazie zmian publicznego API. W kodzie: publiczny `Translate` zwraca nie-nullowalne `Expression` i sentinel (`QueryableMethodTranslatingExpressionVisitor.cs:38,50-73`), 42 metody zwracają `ShapedQueryExpression?` (1 publiczna + 41 protected: 38 abstract + 3 virtual; `EFCore.baseline.json:20448-20603`), `NotTranslatedExpression` to publiczne pole (`QueryCompilationContext.cs:41`), a providerowe `Translate` jest `public virtual SqlExpression?` (`RelationalSqlTranslatingExpressionVisitor.cs:120-133`, baseline `:15331`). Pubternalny typ wyniku może więc obsłużyć tylko prywatne/wewnętrzne helpery za adapterami — nie może stać się kontraktem 41 protected override'ów ani publicznego `Translate`.
- **Fix ⭐ Recommended**: Dopisać w Fazie 2 (pkt 2–4) i Desired End State granicę stosowania: typ wyniku obsługuje decyzję w `QueryableMethodTranslatingExpressionVisitor` i nowe współdzielone prywatne/wewnętrzne helpery; istniejące public/protected sygnatury (`Translate`, `TranslateSubquery`, 42 nullable metod, `TranslationErrorDetails`, `AddTranslationErrorDetails`) zostają adapterami wynik↔sentinel/null; providerowe `Translate` nadal zwracają null/sentinel, a prywatne helpery `TranslationFailed` delegują do wspólnego helpera.
  - Strength: Usuwa niejednoznaczność i czyni cel „jeden punkt decyzyjny” osiągalnym bez diffu baseline.
  - Tradeoff: Dłuższy opis kontraktu w Fazie 2 i jawny podział adapter vs helper.
  - Confidence: HIGH — sygnatury i filtr ApiChief potwierdzone w kodzie (`PublicFilterVisitor.cs:24-50,190-197`; `InternalsVisibleTo.cs:6-7`).
  - Blind spot: Nazwy i dokładny kształt helpera pozostają decyzją implementacyjną.
- **Decision**: FIXED — Fix in plan (2026-12-18)

### F3 — Kryteria automatyczne: nieaktualne liczby asercji i niesprawdzone filtry --filter-method

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Faza 2 — kryterium 2.4; Fazy 1–3 — komendy `--filter-method`
- **Detail**: `AssertTranslationFailed(` = 1106 linii / 123 pliki (zgodne), ale `AssertTranslationFailedWithDetails` = 312 linii / 40 plików (plan/research: 310/39). Plan używa filtrów `--filter-method "*ClassName.*"`, a dokumentacja repo pokazuje tylko wzorzec `*Class.Method` (`.github/copilot-instructions.md:14`); SDK nie jest zainstalowany lokalnie, więc trailing-wildcard nie został zweryfikowany.
- **Fix**: Zaktualizować liczby do 1106/123 i 312/40 oraz zweryfikować filtr `*ClassName.*` po `.\restore.cmd` (w razie potrzeby użyć konkretnych `*Class.Method` lub pełnego przebiegu projektu).
- **Decision**: FIXED — Fix in plan (2026-12-18)
