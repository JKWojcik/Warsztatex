# Refactor opportunities — Plan implementacji

## Overview

Przyrostowy refaktor rdzenia pipeline'u zapytań EF Core w trzech niezależnie shippowalnych fazach według rankingu z researchu (K4 → K2 → K1), zamknięty finałową bramką pełnej weryfikacji:

- **Faza 1 (K4)** — ujednolicenie uporządkowanych agregatów SQLite z relacyjnym `AggregateFunctionExpression` i usunięcie `SqliteAggregateFunctionExpression` oraz duplikatów w generatorze/nullability SQLite.
- **Faza 2 (K2)** — pubternalny typ wyniku tłumaczenia z jednym punktem decyzyjnym/rzucania za adapterem publicznego sentinela, z migracją wszystkich providerów ścieżka po ścieżce.
- **Faza 3 (K1)** — testy charakteryzujące i mechaniczne wyodrębnienie kodu budowy zapytań z `SelectExpression` (szew #31049) do nowego partiala bez zmiany public/protected API.
- **Faza 4** — pełny build/test i pełny `ApiBaselineTest` po wszystkich fazach.

Wszystkie fazy są zachowawcze względem zachowania (jedyny wyjątek to zamierzona granica foldingu w K4, pokryta dedykowanym testem): publiczne API (14 plików `*.baseline.json`) pozostaje bez diffu, a zmiany dotyczą wyłącznie kodu wewnętrznego i typów pubternal (`.Internal`/`[EntityFrameworkInternal]`). Przed każdą zmianą struktury dodawane są testy charakteryzujące (najpierw zielone na obecnym kodzie), a istniejące SQL baseline'y (~18,8 tys. asercji `AssertSql`) i `AssertTranslationFailed*` (~1418 asercji) stanowią siatkę regresji.

## Current State Analysis

- **Punkt wyjścia**: `main` @ `e8b2fabdf0`; w worktree tylko nieśledzony folder `context/`. SDK .NET nie jest zainstalowany w workspace do czasu `.\restore.cmd`; przed komendami `dotnet` trzeba wykonać `. .\activate.ps1`.
- **K4 — równoległa implementacja agregatów SQLite**:
  - `SqliteAggregateFunctionExpression` (`src/EFCore.Sqlite.Core/Query/Internal/SqlExpressions/SqliteAggregateFunctionExpression.cs:15`, 212 linii) duplikuje relacyjny `AggregateFunctionExpression` (`src/EFCore.Relational/Query/SqlExpressions/AggregateFunctionExpression.cs:16-231`): quoting (`QuoteConstructorArguments`, `:191-204`), `Update`, `ApplyTypeMapping`, equality. Typ jest pubternal (public w `.Internal`, poza `*.baseline.json`), ma 4 użycia w 1 projekcie i 0 odwołań w testach.
  - SQLite ma własną ścieżkę generowania SQL, aby wstawić `ORDER BY` wewnątrz `group_concat(...)` (`src/EFCore.Sqlite.Core/Query/Internal/SqliteQuerySqlGenerator.cs:71-73,345-377`) oraz własny `VisitAggregateFunction` (`src/EFCore.Sqlite.Core/Query/Internal/SqliteSqlNullabilityProcessor.cs:44-45,95-142`) — oba są kopiami bazy relacyjnej (`src/EFCore.Relational/Query/QuerySqlGenerator.cs:475-513`, `src/EFCore.Relational/Query/SqlNullabilityProcessor.cs:349-350,509-556`).
  - Translator `SqliteStringAggregateMethodTranslator` tworzy ten typ wyłącznie dla zapytań z orderings (`src/EFCore.Sqlite.Core/Query/Internal/Translators/SqliteStringAggregateMethodTranslator.cs:97-104`), z bramką SQLite ≥ 3.44 (`:18-20`) i odrzucaniem DISTINCT (`:59-63`).
  - Ponieważ typ nie dziedziczy po relacyjnym, generyczne ścieżki go pomijają: `SqlExpressionFactory.ApplyTypeMapping` (`src/EFCore.Relational/Query/SqlExpressionFactory.cs:49`), `GroupingAggregateFoldingExpressionVisitor` (`src/EFCore.Relational/Query/Internal/GroupingAggregateFoldingExpressionVisitor.cs:63`), bazowy `SqlNullabilityProcessor` i `QuerySqlGenerator.VisitExtension` (`QuerySqlGenerator.cs:155`). Przejście na bazę daje SQLite te ścieżki (kierunek #39775).
  - Pokrycie: `StringTranslationsSqliteTest.Join_with_ordering` (`test/EFCore.Sqlite.FunctionalTests/Query/Translations/StringTranslationsSqliteTest.cs:1615-1628`, gated 3.44), `Join_with_predicate` (`:1601-1613`), `NorthwindGroupByQuerySqliteTest` (`test/EFCore.Sqlite.FunctionalTests/Query/NorthwindGroupByQuerySqliteTest.cs:125-144`), relacyjny `QuerySqlGeneratorTest.AggregateFunction_*` (`test/EFCore.Relational.Tests/Query/Internal/QuerySqlGeneratorTest.cs:83-118`). SQL Server ma subclass `SqlServerAggregateFunctionExpression` (`src/EFCore.SqlServer/Query/Internal/SqlServerAggregateFunctionExpression.cs:14-79`) i `WITHIN GROUP` (`src/EFCore.SqlServer/Query/Internal/SqlServerQuerySqlGenerator.cs:660-670`) — pozostaje bez zmian.
- **K2 — rozproszona decyzja o nieudanym tłumaczeniu**:
  - Trzy kanały niepowodzenia: publiczny sentinel `QueryCompilationContext.NotTranslatedExpression` (`src/EFCore/Query/QueryCompilationContext.cs:41`, prywatny `NotTranslatedExpressionType` `:273`), nullable zwroty `ShapedQueryExpression?` (42 metody na `QueryableMethodTranslatingExpressionVisitor`) oraz `TranslationErrorDetails` + wyjątki (`src/EFCore/Query/QueryableMethodTranslatingExpressionVisitor.cs:38-73,651-698`).
  - Ręczna księgowość: `_untranslatedExpression` z pierwszym-węzłem przez `??=` (`:658`), bez resetu; escape bez rzucania, gdy sentinel wraca z client evaluation (`:56`) i w member access w podzapytaniu (`:678,694`); sentinel bywa osadzany w drzewie (`src/EFCore.Relational/Query/Internal/RelationalProjectionBindingExpressionVisitor.cs:129,166,641,667-684`).
  - Porównania sentinela w 14 plikach `src` (core 2, Relational 3, Cosmos 4, InMemory 2, SqlServer 2, SQLite 1); 32 bezpośrednie `throw` z `CoreStrings.TranslationFailed*` w 14 plikach; prywatne helpery `TranslationFailed` providerów (`RelationalSqlTranslatingExpressionVisitor.cs:2333-2342`, `InMemoryExpressionTranslatingExpressionVisitor.cs:1544-1547`, `CosmosSqlTranslatingExpressionVisitor.cs:1106-1109`); kopie propagacji `TranslationErrorDetails` (`RelationalSqlTranslatingExpressionVisitor.cs:120-124`, `CosmosSqlTranslatingExpressionVisitor.cs:46,70-76`, `InMemoryExpressionTranslatingExpressionVisitor.cs:131-136,144`, `CosmosQueryableMethodTranslatingExpressionVisitor.cs:291-293`).
  - Siatka regresji: 1106 linii `AssertTranslationFailed` w 123 plikach i 312 linii `AssertTranslationFailedWithDetails` w 40 plikach — asercje pinują dokładny tekst komunikatów. Brak bezpośrednich testów decyzji wewnętrznej (research N2).
  - Ograniczenie widoczności: `src/EFCore/Properties/InternalsVisibleTo.cs:6` odsłania internals tylko `Microsoft.EntityFrameworkCore.Tests`; providery są osobnymi assembly, więc nowy typ wyniku dla providerów musi być pubternal (`public` w `.Internal` lub `[EntityFrameworkInternal]`), nie `internal`.
- **K1 — hotspoty z mieszaniem odpowiedzialności**:
  - `SelectExpression` (`src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs`, 5594 linie + `SelectExpression.Helper.cs`, 783) łączy reprezentację drzewa SQL z kodem budowy zapytań: mutatory `Apply*`/`AddToProjection` (`:289-2383,2828`), joiny (`:4131-4314`), `PushdownIntoSubquery`/`PushdownIntoSubqueryInternal` (`:4315-4316,4442`), `ApplySetOperation` (`:2385` i dalej). Komentarz w `Quote()` (`:5359-5363`) wprost wskazuje `#31049`: „actual query code that requires [SqlAliasManager] should not live in SelectExpression, which should be a bare expression”.
  - Typ jest `public sealed partial class SelectExpression` — partiale dzielą prywatny stan; API baseline ma 53 członki; typ jest referowany w 50–75 plikach (Relational 35, SqlServer 8, Sqlite 6 + testy).
  - Brak bezpośrednich testów zachowania `SelectExpression` w `test/EFCore.Relational.Tests` (poza użyciem w `QuerySqlGeneratorTest.cs:66-79,120-153`); dostęp friend przez `src/EFCore.Relational/Properties/InternalsVisibleTo.cs:6-8`.
- **Kontekst testowy**: projekty testowe używają Microsoft.Testing.Platform + xUnit v3 (`test/Directory.Build.props`), filtrowanie przez `--filter-method "*Class.Method"` (`.github/copilot-instructions.md:14`). `test/EFCore.Sqlite.Tests` istnieje jako projekt unit-test referujący `EFCore.Sqlite.Core`, `EFCore.Relational.Tests` i `EFCore.Sqlite.FunctionalTests`. `EFCore.Sqlite.FunctionalTests` ma już testy precompiled (`test/EFCore.Sqlite.FunctionalTests/Query/PrecompiledQuerySqliteTest.cs`, `AdHocPrecompiledQuerySqliteTest.cs`).

## Desired End State

- **K4**: `SqliteStringAggregateMethodTranslator` konstruuje relacyjny `AggregateFunctionExpression`; `SqliteAggregateFunctionExpression` nie istnieje; `SqliteQuerySqlGenerator` i `SqliteSqlNullabilityProcessor` nie mają już równoległych metod obsługi agregatu, a uporządkowane agregaty SQLite korzystają z bazowego generatora (`ORDER BY` w nawiasach), bazowego nullability i generycznych ścieżek factory/folding. SQL baseline'y SQLite i SQL Server pozostają bez zmian. Jedyna zamierzona zmiana zachowania: granica foldingu — uporządkowany agregat z zagnieżdżonym agregatem w orderingu emituje fallback (parity z SQL Server) zamiast foldowanego agregatu; pokrywa to dedykowany test z Fazy 1.
- **K2**: wynik tłumaczenia jest reprezentowany przez jeden pubternalny kontrakt (translated / not-translated z węzłem / failed z detalami) z jednym punktem decyzyjnym i rzucania w `QueryableMethodTranslatingExpressionVisitor` oraz we współdzielonych prywatnych/wewnętrznych helperach używanych przez providerów ścieżka po ścieżce; istniejące public/protected sygnatury (`Translate`, `TranslateSubquery`, 42 nullable metody, `TranslationErrorDetails`, `AddTranslationErrorDetails`) zostają adapterami wynik↔sentinel/null, a providerowe `Translate` nadal zwracają null/sentinel; wyjątki i ich komunikaty oraz 14 plików `*.baseline.json` pozostają bez zmian; ręczna księgowość `_untranslatedExpression` znika.
- **K1**: kod budowy zapytań z `SelectExpression` żyje w osobnym partialu tej samej klasy (spójna odpowiedzialność, bez zmian sygnatur ani zachowania), pokryty nowymi testami charakteryzującymi w `EFCore.Relational.Tests`; głębsze wyodrębnienie współpracowników jest odłożone.
- **Weryfikacja**: bramki zdefiniowane w każdej fazie są zielone; końcowy pełny build/test i pełny `ApiBaselineTest` potwierdzają brak zmian publicznego API i brak regresji SQL.

### Key Discoveries:

- `SqliteAggregateFunctionExpression` to pubternalny duplikat poza `*.baseline.json`, z 4 użyciami w jednym projekcie i 0 odwołaniami w testach (`SqliteAggregateFunctionExpression.cs:15`; wywołanie `SqliteStringAggregateMethodTranslator.cs:97-104`).
- Domyślny relacyjny generator stawia `ORDER BY` wewnątrz nawiasów (`QuerySqlGenerator.cs:504-512`) — dokładnie składnia SQLite; SQL Server nadpisuje hook dla `WITHIN GROUP` (`SqlServerQuerySqlGenerator.cs:660-670`).
- Bazowy `SqlNullabilityProcessor.Visit` dispatchuje `AggregateFunctionExpression` wprost (`SqlNullabilityProcessor.cs:349-350`), więc SQLite'owy override po zmianie typu staje się martwy.
- `EFCore` ma `InternalsVisibleTo` tylko do assembly testowego (`src/EFCore/Properties/InternalsVisibleTo.cs:6`) — typ wyniku K2 dla providerów musi być pubternal.
- Komunikaty błędów tłumaczenia są pinowane przez 1106 + 312 asercji `AssertTranslationFailed*` — K2 musi zachować dokładny tekst i wybór komunikatu (w tym `QueryUnhandledQueryRootExpression`).
- `_untranslatedExpression` ma semantykę pierwszego węzła (`??=`) i brak resetu (`QueryableMethodTranslatingExpressionVisitor.cs:38,119,658`) — do scharakteryzowania przed zmianą.
- `SelectExpression` jest `sealed partial` — przeniesienie do partiala nie wymaga zmian sygnatur ani API, a `#31049` jest zapisane wprost w `Quote()` (`SelectExpression.cs:5360-5362`).
- Pokrycie K4 jest wąskie (3 miejsca SQL + 1 precompiled SQL Server), więc testy charakteryzujące są prerekwizytem przed usunięciem typu.
- SDK .NET nie jest obecnie zainstalowany w workspace — przed komendami `dotnet` potrzeba `.\restore.cmd` i `. .\activate.ps1`.

## What We're NOT Doing

- **K3** — polityka publicznego API (usuwanie `[Obsolete]`/`[EntityFrameworkInternal]`, rewizja pakietów zewnętrznych providerów) — odrzucone w researchu i sprzeczne z guardrailem zero diffu baseline.
- **K5** — DEBUG-only asercje immutability/kolejności i strażnik w `RelationalQueryTranslationPostprocessor.Process` — odłożone jako osobny ticket, poza tą zmianą.
- Facet K4 — ujednolicenie równoległych pipeline'ów Cosmos/InMemory (brak wspólnej abstrakcji w EFCore; EFCore nie referuje Relational).
- K2 — zmiany w publicznym sentinelu, 42 nullable sygnaturach, `Translate`/`TranslateSubquery`/`TranslationErrorDetails` lub komunikatach błędów; breaking changes dla zewnętrznych providerów.
- K1 — wyodrębnienie niezależnych klas współpracowników i usunięcie zależności `SelectExpression` od `SqlAliasManager` (pełny kierunek #31049), a także dekompozycja `ExpressionTreeFuncletizer`, `ShaperProcessingExpressionVisitor` i `RelationalQueryableMethodTranslatingExpressionVisitor`.
- Korekty dokumentacji kontekstowej (np. błędny opis referencji Cosmos/InMemory w `context/map/repo-map.md:232`) — housekeeping poza planem.
- Nowe funkcje tłumaczeń, migracje bazy danych, nowe zależności i zmiany w CI.

## Implementation Approach

Fazy realizowane są w kolejności rankingu: K4 (najmniejszy blast radius) → K2 (średni) → K1 (największy). Każda faza jest samodzielnie shippowalna i ma własną bramkę weryfikacji; jeśli implementacja zatrzyma się po fazie 1 lub 2, repozytorium pozostaje spójne.

W każdej fazie obowiązuje ta sama sekwencja: najpierw testy charakteryzujące (zielone na bieżącym kodzie), potem zmiana produkcyjna (mechaniczna tam, gdzie to możliwe), na końcu bramka weryfikacji oraz kontrola `*.baseline.json`. Zmiany powierzchni publicznej są zabronione poza usunięciem pubternalnego `SqliteAggregateFunctionExpression`; nowe typy wewnętrzne powstają w `.Internal`/`[EntityFrameworkInternal]` (pubternal), z zachowaniem konwencji repo (standardowy XML doc „internal API”, brak zmian baseline).

Faza 2 migruje providerów w ramach jednej fazy, ale kolejno (Relational → InMemory/Cosmos → SQL Server → SQLite), z zielonymi testami po każdym providerze. Faza 3 to przeniesienie do partiala poprzedzone testami charakteryzującymi. Faza 4 uruchamia pełny `build.cmd`, pełny `test.cmd` i pełny `ApiBaselineTest` (z udokumentowanymi pominięciami środowiskowymi). Uwaga do komend: filtry `--filter-method "*ClassName.*"` użyte w kryteriach nie są poświadczone w dokumentacji repo (pokazuje ona `*Class.Method`, `.github/copilot-instructions.md:14`) i nie zostały zweryfikowane bez SDK — po pierwszym `.\restore.cmd` potwierdź składnię; w razie potrzeby zamień je na konkretne `*Class.Method` lub pełny przebieg projektu.

## Critical Implementation Details

- **K2 — widoczność typu wyniku**: `src/EFCore/Properties/InternalsVisibleTo.cs:6` odsłania internals EFCore wyłącznie `Microsoft.EntityFrameworkCore.Tests`; Relational/Cosmos/InMemory/SQL Server/SQLite to osobne assembly. Nowy typ wyniku tłumaczenia musi być `public` w namespace `.Internal` lub `[EntityFrameworkInternal]` (pubternal) — inaczej nie skompiluje się w providerach. ApiChief ignoruje `.Internal`/`[EntityFrameworkInternal]`, więc baseline pozostaje bez zmian.
- **K4 — bajtowa zgodność SQL**: SQLite emituje `group_concat(arg1, arg2 ORDER BY ...)` (przecinki `", "` i `ORDER BY` wewnątrz nawiasów). Bazowy `QuerySqlGenerator.VisitAggregateFunction` + domyślne `GenerateAggregateFunctionOrderings(insideArgumentList: true)` dają identyczny string (`QuerySqlGenerator.cs:475-513`, `GenerateList` `:1316-1332`). Nie dodawać nadpisania `GenerateAggregateFunctionOrderings` w SQLite i nie przenosić `WITHIN GROUP` z SQL Server.
- **K4 — zamierzona zmiana zachowania ścieżek generycznych**: po przejściu na bazowy typ SQLite wpada w `SqlExpressionFactory.ApplyTypeMapping` (`:49`) i jest rozpoznawalny jako granica agregatu w `GroupingAggregateFoldingExpressionVisitor` (`:63`). To pożądana parity, ale wymaga potwierdzenia testami (folding/type mapping) i przeglądu ewentualnych różnic w SQL — nie maskować różnic specjalnymi przypadkami dla SQLite w Relational.
- **K2 — niezmienniki komunikatów i księgowości**: 1106 + 312 asercji `AssertTranslationFailed*` pinują teksty wyjątków; zachować wybór `QueryUnhandledQueryRootExpression` vs `TranslationFailed` vs `TranslationFailedWithDetails`, pierwszy węzeł (`??=`) oraz escape „sentinel bez zarejestrowanego węzła wraca jako sentinel” (`QueryableMethodTranslatingExpressionVisitor.cs:56,658`).
- **K1 — granica przeniesienia**: `SelectExpression` jest `sealed partial`; przeniesienie członków do nowego partiala tej samej klasy nie zmienia zachowania ani API tylko wtedy, gdy nie zmienia się żadna logika, widoczność, sygnatura ani komentarz (`#31049` w `Quote()` zostaje na miejscu). Ekstrakcja do odrębnych klas współpracowników wymaga przekazania prywatnego stanu — świadomie poza tą zmianą.

## Faza 1: K4 — Testy charakteryzujące i ujednolicenie agregatów SQLite

### Overview

Przenieść uporządkowane agregaty SQLite na relacyjny `AggregateFunctionExpression`, usunąć `SqliteAggregateFunctionExpression` oraz duplikaty w generatorze i nullability SQLite, poprzedzając to testami charakteryzującymi, które utrwalają tekst SQL, quoting/precompiled, nullability i folding.

### Changes Required:

#### 1. Testy charakteryzujące uporządkowane agregaty SQLite (przed zmianą kodu)

**File**: `test/EFCore.Sqlite.FunctionalTests/Query/Translations/StringTranslationsSqliteTest.cs`

**Intent**: Przed jakąkolwiek zmianą produkcyjną dodać testy SQLite-only (wzorzec `Join_with_distinct` w `:1633`) utrwalające zachowanie uporządkowanego `group_concat`: wiele orderings o mieszanych kierunkach, ordering z predykatem (`CASE`), quoting separatora, nullability (`COALESCE`) oraz `string.Concat` z orderings (jeśli wyrażalne w LINQ). Każdy test z `AssertSql` i `Assert.SkipUnless(SqliteTestEnvironment.VersionAtLeast3_44, ...)` (jak `Join_with_ordering` `:1617-1618`). Istniejące `Join_with_ordering` (`:1615-1628`) i `Join_with_predicate` (`:1601-1613`) mają pozostać zielone bez zmian.

**Contract**: Nowe metody testowe na `StringTranslationsSqliteTest`; bez zmian w `StringTranslationsTestBase` (unikamy wymuszania override'ów u innych providerów) i bez zmian istniejących `AssertSql`.

**Intent (przypadek foldingu)**: Dodać test SQLite-only dla uporządkowanego `group_concat` z zagnieżdżonym agregatem w orderingu (np. `g.OrderBy(e => g.Count())` w `string.Join`), który przed zmianą kodu utrwala dotychczasowy SQL z foldowanym `COUNT(*)` w `ORDER BY`; po rebase ten sam test ma pokazywać fallback jako oczekiwaną parity z SQL Server (`GroupingAggregateFoldingExpressionVisitor.cs:63-66,95-103`; `RelationalSqlTranslatingExpressionVisitor.cs:1999-2016,2243`).

**Contract**: Test jest zielony przed zmianą z baseline'em „sprzed”; po rebase aktualizowany jest wyłącznie jego oczekiwany SQL (fallback) — to jedyna dozwolona zmiana baseline'u w tej fazie, recenzowana w opisie PR; istniejące baseline'y (w tym `Join_with_ordering`) pozostają nietknięte.

**File**: `test/EFCore.Sqlite.FunctionalTests/Query/PrecompiledQuerySqliteTest.cs`

**Intent**: Dodać test precompiled dla SQLite będący odpowiednikiem `PrecompiledQuerySqlServerTest.SqlServerAggregateFunctionExpression` (`test/EFCore.SqlServer.FunctionalTests/Query/PrecompiledQuerySqlServerTest.cs:2358-2375`): `string.Join(", ", g.OrderBy(b => b.Name).Select(b => b.Name))` przez `Test(...)` + `AssertSql`, z bramką wersji 3.44. Ma on utrwalić ścieżkę quoting/precompiled, zanim typ SQLite zostanie usunięty.

**Contract**: Nowa metoda w `PrecompiledQuerySqliteTest`; oczekiwany SQL ustalany jako baseline charakteryzujący obecne zachowanie (bez zgadywania treści SQL w planie).

**File**: `test/EFCore.Relational.Tests/Query/Internal/QuerySqlGeneratorTest.cs` (lub nowa klasa w `test/EFCore.Relational.Tests/Query/...`)

**Intent**: Pokryć generyczne ścieżki, które SQLite odziedziczy po przejściu na bazowy typ, tam gdzie brakuje bezpośrednich testów: `SqlExpressionFactory.ApplyTypeMapping` dla `AggregateFunctionExpression` (`src/EFCore.Relational/Query/SqlExpressionFactory.cs:49`) oraz rozpoznanie granicy agregatu w `GroupingAggregateFoldingExpressionVisitor` (`:63`). Domyślne renderowanie `ORDER BY` w nawiasach jest już pokryte (`QuerySqlGeneratorTest.cs:94-108`).

**Contract**: Testy w assembly friend (`src/EFCore.Relational/Properties/InternalsVisibleTo.cs:6-8`); bez zmian produkcyjnych.

#### 2. Przemapowanie translatora na relacyjny `AggregateFunctionExpression`

**File**: `src/EFCore.Sqlite.Core/Query/Internal/Translators/SqliteStringAggregateMethodTranslator.cs`

**Intent**: W gałęzi z orderings (`:97-104`) tworzyć relacyjny `AggregateFunctionExpression` (ten sam namespace `Microsoft.EntityFrameworkCore.Query.SqlExpressions`, już importowany w `:5`) zamiast `SqliteAggregateFunctionExpression`, przekazując identyczne argumenty: nazwa `"group_concat"`, `functionArguments`, `source.Orderings`, `nullable: true`, `argumentsPropagateNullability: Statics.FalseArrays[2]`, `typeof(string)`, `sqlExpression.TypeMapping`. Bramka SQLite ≥ 3.44 (`:18-20`), odrzucanie DISTINCT (`:59-63`), CASE dla predykatu (`:69-79`) i `COALESCE` (`:65-67,107-110`) pozostają bez zmian.

**Contract**: Typ wyrażenia to `AggregateFunctionExpression`; SQL wyjściowy ma pozostać identyczny (`group_concat(value, separator ORDER BY ...)`), co potwierdzają niezmienione baseline'y `AssertSql`.

#### 3. Usunięcie `SqliteAggregateFunctionExpression` i duplikatów SQLite

**File**: `src/EFCore.Sqlite.Core/Query/Internal/SqlExpressions/SqliteAggregateFunctionExpression.cs`

**Intent**: Usunąć plik typu (pubternalny, 0 wpisów w `*.baseline.json`, 0 odwołań w testach).

**Contract**: Brak pliku; `git grep -n "SqliteAggregateFunctionExpression" -- src test` zwraca 0 wierszy.

**File**: `src/EFCore.Sqlite.Core/Query/Internal/SqliteQuerySqlGenerator.cs`

**Intent**: Usunąć gałąź `case SqliteAggregateFunctionExpression` (`:71-73`) oraz prywatną metodę `GenerateAggregateFunction` (`:345-377`), oddając renderowanie bazowemu `QuerySqlGenerator.VisitExtension`/`VisitAggregateFunction` (`src/EFCore.Relational/Query/QuerySqlGenerator.cs:155,475-513`), które domyślnie wstawia `ORDER BY` wewnątrz nawiasów.

**Contract**: `SqliteQuerySqlGenerator` nie ma już SQLite'owego generatora agregatu ani nadpisania `GenerateAggregateFunctionOrderings` (w przeciwieństwie do `SqlServerQuerySqlGenerator.cs:660-670`).

**File**: `src/EFCore.Sqlite.Core/Query/Internal/SqliteSqlNullabilityProcessor.cs`

**Intent**: Usunąć przypadek `SqliteAggregateFunctionExpression` z `VisitCustomSqlExpression` (`:44-45`) i metodę `VisitAggregateFunction` (`:89-142`); bazowy `SqlNullabilityProcessor.Visit` dispatchuje `AggregateFunctionExpression` bezpośrednio (`src/EFCore.Relational/Query/SqlNullabilityProcessor.cs:349-350,509-556`), a usuwana metoda była jego kopią. Metody `VisitGlob`/`VisitRegexp` zostają nietknięte.

**Contract**: Zachowanie nullability identyczne; brak SQLite'owego override agregatu.

#### 4. Potwierdzenie parity ścieżek generycznych

**Intent**: Po usunięciu duplikatów potwierdzić, że ścieżki generyczne obejmują agregaty SQLite bez regresji SQL Server: `SqlExpressionFactory.ApplyTypeMapping` (`:44-49` — efekt tylko przy pustym `TypeMapping`, bo `:47` short-circuit; translator przekazuje mapping), `GroupingAggregateFoldingExpressionVisitor` (granica agregatu `:63-66,95-103`), `SqlServerAggregateFunctionExpression` (`src/EFCore.SqlServer/Query/Internal/SqlServerAggregateFunctionExpression.cs:14-79`) oraz SQL Serverowe `WITHIN GROUP` (`SqlServerQuerySqlGenerator.cs:660-670`). Zamierzoną zmianą zachowania jest przejście foldingu na granicę agregatu: uporządkowany agregat z zagnieżdżonym agregatem w orderingu (test z punktu 1) po rebase emituje fallback zamiast foldowanego `COUNT(*)` — to parity z SQL Server, nie regresja; nie dodawać specjalnych przypadków SQLite w Relational.

**Contract**: Bez dodatkowego kodu produkcyjnego; pokrycie w testach z punktu 1 i istniejących baseline'ach providerów.

### Success Criteria:

#### Automated Verification:

- 1.1 Testy charakteryzujące SQLite (nowe + `Join_with_ordering`/`Join_with_predicate`, w tym test foldingu z zagnieżdżonym agregatem w orderingu z baseline'em sprzed zmiany) zielone przed zmianą kodu: `dotnet test .\test\EFCore.Sqlite.FunctionalTests\EFCore.Sqlite.FunctionalTests.csproj -- --filter-method "*StringTranslationsSqliteTest.*"` oraz filtr nowego testu precompiled w `PrecompiledQuerySqliteTest`.
- 1.2 Testy jednostkowe ścieżek generycznych zielone: `dotnet test .\test\EFCore.Relational.Tests\EFCore.Relational.Tests.csproj -- --filter-method "*QuerySqlGeneratorTest.*"` (oraz nowa klasa testowa, jeśli dodana).
- 1.3 Po zmianie kodu testy SQLite z punktu 1.1 zielone: istniejące baseline'y `AssertSql` bez zmian (w tym `Join_with_ordering`), zaktualizowany wyłącznie recenzowany baseline nowego testu foldingu (fallback = parity z SQL Server).
- 1.4 SQL Server: testy uporządkowanych agregatów zielone (LocalDB; odnotować, jeśli niedostępne): `dotnet test .\test\EFCore.SqlServer.FunctionalTests\EFCore.SqlServer.FunctionalTests.csproj -- --filter-method "*StringTranslationsSqlServerTest.Join_with_ordering*"` oraz filtr `*PrecompiledQuerySqlServerTest.SqlServerAggregateFunctionExpression*`.
- 1.5 Brak odwołań do `SqliteAggregateFunctionExpression`: `git grep -n "SqliteAggregateFunctionExpression" -- src test` zwraca 0 wierszy, plik źródłowy usunięty.
- 1.6 API baseline bez zmian: `dotnet test .\test\EFCore.ApiBaseline.Tests\EFCore.ApiBaseline.Tests.csproj` zielone; brak diffu w `src/**/*.baseline.json`.

#### Manual Verification:

- 1.7 Przegląd diffu fazy: usunięte duplikaty generatora/nullability, zachowane bramki SQLite ≥ 3.44 / DISTINCT / CASE / COALESCE, brak zmian w Relational i SQL Server.

**Implementation Note**: Po zakończeniu tej fazy i przejściu wszystkich automatycznych weryfikacji zatrzymaj się po potwierdzenie manualne od człowieka, czy testy manualne się powiodły, przed przejściem do kolejnej fazy.

---

## Faza 2: K2 — Wewnętrzny typ wyniku tłumaczenia za adapterem sentinela

### Overview

Wprowadzić pubternalny kontrakt wyniku tłumaczenia (translated / not-translated z węzłem / failed z detalami) z jednym punktem decyzyjnym i rzucania w rdzeniu oraz providerach, zachowując publiczny sentinel, nullable sygnatury, `Translate`, `TranslateSubquery`, `TranslationErrorDetails`, komunikaty i API baseline jako adaptery. Następnie zmigrować wszystkich providerów ścieżka po ścieżce.

### Changes Required:

#### 1. Macierz testów charakteryzujących decyzję tłumaczenia (przed zmianą kodu)

**File**: `test/EFCore.Tests/Query/...` (friend assembly przez `src/EFCore/Properties/InternalsVisibleTo.cs:6`), `test/EFCore.Relational.Tests/Query/...` (`src/EFCore.Relational/Properties/InternalsVisibleTo.cs:6-8`) oraz istniejące projekty testowe providerów.

**Intent**: Utrwalić obecne wyniki decyzji tłumaczenia przed wprowadzeniem typu wyniku dla reprezentatywnych ścieżek:

- wybór wyjątku i komunikatu w `Translate` (`QueryableMethodTranslatingExpressionVisitor.cs:50-73`): `QueryUnhandledQueryRootExpression` vs `TranslationFailed` vs `TranslationFailedWithDetails`;
- escape zwracający sentinel bez rzucania (`:56`, member access w podzapytaniu `:678,694`);
- pierwszy węzeł przez `??=` i brak resetu między wywołaniami (`:119,658`);
- akumulacja i propagacja `TranslationErrorDetails` (`:79-89,721-731`);
- ścieżki providerów: retry projekcji na sentinelu i sentinel w `Convert` (`RelationalProjectionBindingExpressionVisitor.cs:129,166,641,667-684`), Contains fallback (`RelationalQueryableMethodTranslatingExpressionVisitor.cs:903`), prywatne helpery i propagacja detali w Relational (`RelationalSqlTranslatingExpressionVisitor.cs:120-124,2333-2342`), InMemory (`InMemoryExpressionTranslatingExpressionVisitor.cs:131-136,144,1544-1547`), Cosmos (`CosmosSqlTranslatingExpressionVisitor.cs:46,70-76,1106-1109`) i SQLite (`SqliteSqlTranslatingExpressionVisitor.cs:136-150`);
- minimum jednej reprezentatywnej ścieżki per provider.

**Contract**: Testy asertują typ wyjątku + dokładny komunikat oraz zwróconą wartość (null vs sentinel vs wyrażenie); istniejące ~1418 asercji `AssertTranslationFailed*` pozostają niezmienione.

#### 2. Pubternalny typ wyniku w rdzeniu

**File**: nowy plik w `src/EFCore/Query/Internal/` (np. `QueryTranslationResult.cs`).

**Intent**: Wprowadzić wynik tłumaczenia z trzema wariantami — `Translated` (wyrażenie), `NotTranslated` (węzeł + opcjonalny powód), `Failed` (detale) — oraz pomocniki mapujące go na dotychczasowe kształty (`ShapedQueryExpression?`, sentinel, `TranslationErrorDetails`) i z powrotem, aby providerzy mieli jeden punkt decyzyjny. Typ musi być `public` w `.Internal` lub `[EntityFrameworkInternal]` (pubternal), bo internals `EFCore` są widoczne tylko dla assembly testowego (`src/EFCore/Properties/InternalsVisibleTo.cs:6`) — `internal` nie skompiluje się w providerach.

**Contract**: Pubternalny typ z wariantami `Translated`, `NotTranslated(node, reason)`, `Failed(details)` i standardowym XML doc „internal API”; używany w decyzji `QueryableMethodTranslatingExpressionVisitor` i nowych współdzielonych prywatnych/wewnętrznych helperach, nigdy jako return type public/protected (w szczególności nie zastępuje 42 nullable metod `ShapedQueryExpression?` — 1 publicznej + 41 protected, 38 abstract + 3 virtual; `EFCore.baseline.json:20448-20603`); brak zmian w publicznym `NotTranslatedExpression`, `Translate`, `TranslateSubquery`, `TranslationErrorDetails`, `AddTranslationErrorDetails`.

#### 3. Rdzeń na typie wyniku

**File**: `src/EFCore/Query/QueryableMethodTranslatingExpressionVisitor.cs`

**Intent**: Zastąpić ręczną księgowość `_untranslatedExpression` (`:38,119,658`) i rozproszone rzucanie (`:60-69,680-682,696-698`) decyzją opartą o typ wyniku z jednym punktem rzucania; zachować semantykę publicznego `Translate` (sentinel na escape client-evaluation `:56`, wybór komunikatu `QueryUnhandledQueryRootExpression`/`TranslationFailed`/`TranslationFailedWithDetails`), `TranslateSubquery` (`:721-731`) i `TranslationErrorDetails`/`AddTranslationErrorDetails` (`:43,79-89`).

**Contract**: Public/protected sygnatury bez zmian; publiczny `Translate` zwraca nie-nullowalne `Expression` i sentinel (adapter: wynik↔sentinel), typy i teksty wyjątków identyczne; pierwszy węzeł (`??=`) i brak resetu zachowane; member access w podzapytaniu nadal zwraca sentinel (`:678,694`).

#### 4. Migracja providerów ścieżka po ścieżce

**Files** (kolejność):

1. Relational — `src/EFCore.Relational/Query/RelationalSqlTranslatingExpressionVisitor.cs`, `RelationalQueryableMethodTranslatingExpressionVisitor.cs`, `Internal/RelationalProjectionBindingExpressionVisitor.cs` (plus pozostałe miejsca z `CoreStrings.TranslationFailed*`: `SqlExpressions/ScalarSubqueryExpression.cs:36`, `Internal/GroupingAggregateFoldingExpressionVisitor.cs`).
2. InMemory — `src/EFCore.InMemory/Query/Internal/InMemoryExpressionTranslatingExpressionVisitor.cs`, `InMemoryProjectionBindingExpressionVisitor.cs`, `InMemoryQueryableMethodTranslatingExpressionVisitor.cs`, `InMemoryQueryTranslationPreprocessor.cs`.
3. Cosmos — `src/EFCore.Cosmos/Query/Internal/CosmosSqlTranslatingExpressionVisitor.cs` (+ `.StructuralEquality.cs`), `CosmosProjectionBindingExpressionVisitor.cs`, `CosmosQueryableMethodTranslatingExpressionVisitor.cs`, `CosmosQueryTranslationPostprocessor.cs`, `CosmosShapedQueryCompilingExpressionVisitor.ShaperProcessingExpressionVisitor.cs`.
4. SQL Server — `src/EFCore.SqlServer/Query/Internal/SqlServerSqlTranslatingExpressionVisitor.cs`, `SqlServerQueryableMethodTranslatingExpressionVisitor.cs`.
5. SQLite — `src/EFCore.Sqlite.Core/Query/Internal/SqliteSqlTranslatingExpressionVisitor.cs`, `SqliteQueryableMethodTranslatingExpressionVisitor.cs`.

**Intent**: Kolejno migrować każdego providera: zamienić porównania sentinela, prywatne helpery `TranslationFailed` i bezpośrednie rzucanie `CoreStrings.TranslationFailed*` na wspólny kontrakt/helper decyzyjny; zachować wszystkie fallbacki (sentinel w podzapytaniu, retry projekcji, Contains fallback, specyficzne detale providera) i identyczne komunikaty. Providerowe `Translate` pozostają public/protected adapterami (np. `public virtual SqlExpression?` w `RelationalSqlTranslatingExpressionVisitor.cs:120-133`, baseline `EFCore.Relational.baseline.json:15331`) i nadal zwracają null/sentinel; nowy typ obsługuje wyłącznie prywatne/wewnętrzne helpery i wspólną decyzję. Po każdym providerze pełny zielony test jego projektu przed przejściem dalej.

**Contract**: Inwentarz miejsc wyznaczają `git grep -l "NotTranslatedExpression" -- src` (14 plików), `git grep -l "TranslationErrorDetails" -- src` (11 plików) i `git grep -n "CoreStrings.TranslationFailed" -- src` (14 plików); po migracji brak odwołań do prywatnych helperów tam, gdzie kontrakt je zastępuje; komunikaty bez zmian.

#### 5. Sprzątanie po migracji

**Intent**: Usunąć martwą ręczną księgowość (`_untranslatedExpression`), duplikaty helperów i zbędne gałęzie; utrzymać publiczny sentinel i adapter jako warstwę kompatybilności dla zewnętrznych providerów.

**Contract**: `git grep -n "_untranslatedExpression" -- src` zwraca 0 wierszy; publiczny sentinel nadal produkowany/konsumowany przez adapter; 42 nullable sygnatury i `TranslationErrorDetails` bez zmian.

### Success Criteria:

#### Automated Verification:

- 2.1 Nowe testy charakteryzujące macierz decyzji zielone przed zmianą kodu i po niej: `dotnet test .\test\EFCore.Tests\EFCore.Tests.csproj` (rdzeń, w tym nowe klasy testowe).
- 2.2 Po każdym kroku Relational: `dotnet test .\test\EFCore.Relational.Tests\EFCore.Relational.Tests.csproj` zielone (w tym nowe klasy testowe).
- 2.3 Po migracji wszystkich providerów: `dotnet test .\test\EFCore.Sqlite.Tests\EFCore.Sqlite.Tests.csproj`, `dotnet test .\test\EFCore.InMemory.FunctionalTests\EFCore.InMemory.FunctionalTests.csproj` i `dotnet test .\test\EFCore.Cosmos.Tests\EFCore.Cosmos.Tests.csproj` zielone; wybrane klasy SQLite funkcjonalnych (np. `--filter-method "*NorthwindGroupByQuerySqliteTest.*"` i `*StringTranslationsSqliteTest.*`) bez zmian `AssertSql`; testy SQL Server/Cosmos funkcjonalne, jeśli LocalDB/emulator dostępne (odnotować skips).
- 2.4 Komunikaty i asercje `AssertTranslationFailed*` bez zmian: brak diffu w istniejących testach oczekujących komunikatów (1106 linii `AssertTranslationFailed` w 123 plikach + 312 linii `AssertTranslationFailedWithDetails` w 40 plikach).
- 2.5 Brak pozostałości ręcznej księgowości: `git grep -n "_untranslatedExpression" -- src` zwraca 0 wierszy.
- 2.6 API baseline bez zmian: `dotnet test .\test\EFCore.ApiBaseline.Tests\EFCore.ApiBaseline.Tests.csproj` zielone; brak diffu w `src/**/*.baseline.json`.

#### Manual Verification:

- 2.7 Przegląd diffu: jeden punkt decyzyjny/rzucania, publiczny sentinel i nullable sygnatury jako adaptery, brak zmian public/protected.

**Implementation Note**: Po zakończeniu tej fazy i przejściu wszystkich automatycznych weryfikacji zatrzymaj się po potwierdzenie manualne od człowieka, czy testy manualne się powiodły, przed przejściem do kolejnej fazy.

---

## Faza 3: K1 — Mechaniczne wyodrębnienie kodu budowy zapytań z `SelectExpression` (szew #31049)

### Overview

Poprzedzić przeprowadzkę bezpośrednimi testami charakteryzującymi szew, a następnie mechanicznie przenieść kod budowy zapytań z `SelectExpression.cs` do nowego partiala tej samej klasy w `EFCore.Relational` — bez zmian public/protected API, logiki i zachowania.

### Changes Required:

#### 1. Testy charakteryzujące szew `SelectExpression`

**File**: nowa klasa testowa w `test/EFCore.Relational.Tests/Query/SqlExpressions/` (np. `SelectExpressionQueryBuildingTest.cs`) z pomocnikiem budującym `SelectExpression` i renderującym SQL przez dummy `QuerySqlGenerator` (wzorzec: `test/EFCore.Relational.Tests/Query/Internal/QuerySqlGeneratorTest.cs:66-79,120-153`).

**Intent**: Utrwalić zachowanie przed przeniesieniem:

- `ApplyProjection` (freeze/`IsMutable`/podwójne wywołanie), `ApplyPredicate`, `ApplyOrdering`, `ApplyLimit`, `ApplyOffset`, `ApplyGrouping`, `ApplyDistinct`, `ApplyTags`, `AddToProjection`, `AddToIdentifier`, `ApplyDefaultIfEmpty`;
- joiny `AddInnerJoin`/`AddLeftJoin`/`AddRightJoin`/`AddFullJoin`/`AddCrossJoin`/`AddCrossApply`/`AddOuterApply` (`SelectExpression.cs:4131-4314`) z zachowaniem markerów nullability (#22517/#30915);
- set operations `ApplyExcept`/`ApplyIntersect`/`ApplyUnion` (`:2366-2383`) i `ApplySetOperation` (`:2385` i dalej);
- `PushdownIntoSubquery`/`PushdownIntoSubqueryInternal` (`:4315-4316,4442`) — aliasy i remapping z `SqlAliasManager`;
- docelowy SQL przez dummy generator.

**Contract**: Wszystkie asercje przechodzą przed przeniesieniem i po nim bez modyfikacji; assembly friend `Microsoft.EntityFrameworkCore.Relational.Tests` (`src/EFCore.Relational/Properties/InternalsVisibleTo.cs:6-8`).

#### 2. Mechaniczne wyodrębnienie do nowego partiala

**File**: `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs` + nowy plik partial, np. `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.QueryBuilding.cs`.

**Intent**: Przenieść z `SelectExpression.cs` do jednego nowego partiala tej samej klasy `public sealed partial class SelectExpression` regiony budowy zapytań: mutatory `ApplyTags`/`ApplyDistinct`/`ApplyProjection` (obie przeciążenia)/`AddToProjection`/`ApplyPredicate`/`ApplyGrouping`/`AddToIdentifier`/`ApplyOrdering`/`ApplyLimit`/`ApplyOffset`/`ApplyExcept`/`ApplyIntersect`/`ApplyUnion`/`ApplyDefaultIfEmpty` (`:289-2383,2828`), implementację `ApplySetOperation` (`:2385` i dalej), metody joinów (`:4131-4314`) oraz `PushdownIntoSubquery`/`PushdownIntoSubqueryInternal` (`:4315-4316,4442`). Pola, konstruktory, `Quote`, `Print`, `Update`, `VisitChildren`, equality i komentarz `#31049` (`:5359-5363`) zostają w pliku głównym; `SelectExpression.Helper.cs` zostaje nietknięty. Przeniesienie jest wyłącznie relokacją — bez zmian sygnatur, widoczności, logiki, komentarzy i treści; ewentualnie tylko `using` przeniesione za kodem.

**Contract**: Public/protected API bez zmian (`EFCore.Relational.baseline.json`, 53 członki); zachowanie i SQL identyczne; plik główny nie zawiera przeniesionych regionów; nowy plik deklaruje `public sealed partial class SelectExpression` w `Microsoft.EntityFrameworkCore.Query.SqlExpressions`.

#### 3. Kontrola mechaniczności zmiany

**Intent**: Potwierdzić, że diff jest czystą przeprowadzką (przeniesienia linii bez zmian logiki), plik główny jest mniejszy o przeniesione regiony, a zachowanie pokryte testami i baseline'ami.

**Contract**: Bez zmian produkcyjnych poza przeniesieniem; brak zmian w `SelectExpression.Helper.cs`.

### Success Criteria:

#### Automated Verification:

- 3.1 Nowe testy charakteryzujące `SelectExpression` zielone przed przeniesieniem i po nim bez zmian w testach: `dotnet test .\test\EFCore.Relational.Tests\EFCore.Relational.Tests.csproj -- --filter-method "*SelectExpressionQueryBuildingTest.*"`.
- 3.2 Pełny projekt `test\EFCore.Relational.Tests` zielony (w tym `QuerySqlGeneratorTest`): `dotnet test .\test\EFCore.Relational.Tests\EFCore.Relational.Tests.csproj`.
- 3.3 Wybrane klasy SQLite funkcjonalne zielone bez zmian `AssertSql` (SelectExpression wpływa na generowanie SQL): `dotnet test .\test\EFCore.Sqlite.FunctionalTests\EFCore.Sqlite.FunctionalTests.csproj -- --filter-method "*NorthwindSelectQuerySqliteTest.*"` oraz filtry `*NorthwindGroupByQuerySqliteTest.*` i `*StringTranslationsSqliteTest.*`.
- 3.4 API baseline bez zmian: `dotnet test .\test\EFCore.ApiBaseline.Tests\EFCore.ApiBaseline.Tests.csproj` zielone; `EFCore.Relational.baseline.json` bez diffu.
- 3.5 Plik główny `SelectExpression.cs` nie zawiera przeniesionych regionów: grep deklaracji przeniesionych metod w pliku głównym zwraca 0 wierszy, wszystkie są w nowym partialu.

#### Manual Verification:

- 3.6 Przegląd diffu: wyłącznie przeniesienie kodu (brak zmian logiki/sygnatur), spójne grupowanie odpowiedzialności budowy zapytań.

**Implementation Note**: Po zakończeniu tej fazy i przejściu wszystkich automatycznych weryfikacji zatrzymaj się po potwierdzenie manualne od człowieka, czy testy manualne się powiodły, przed przejściem do kolejnej fazy.

---

## Faza 4: Weryfikacja końcowa zmiany

### Overview

Domknięcie zmiany po wszystkich fazach: pełny build i pełny zestaw testów, pełny `ApiBaselineTest`, kontrola braku diffu baseline'ów i resztek po usuniętych typach oraz przegląd diffu/PR.

### Changes Required:

#### 1. Pełny przebieg budowy i testów

**Intent**: Po zakończeniu faz 1–3 uruchomić pełny build i pełny zestaw testów rozwiązania (`.\build.cmd`, `.\test.cmd`, po wcześniejszym `.\restore.cmd` i `. .\activate.ps1`), udokumentować pominięcia wymagające niedostępnych usług (LocalDB, emulator Cosmos) jako skips środowiskowe, a nie błędy.

**Contract**: Brak zmian w kodzie; wynik `build.cmd`/`test.cmd` zarejestrowany (w tym lista skips).

#### 2. Kontrole końcowe i podsumowanie

**Intent**: Potwierdzić pełny `EFCore.ApiBaseline.Tests`, brak diffu `*.baseline.json`, brak `SqliteAggregateFunctionExpression` w `src`/`test` oraz brak `_untranslatedExpression` w `src`; zebrać w opisie PR dowody zachowania (testy charakteryzujące, niezmienione SQL baselines, `git diff --stat`) i listę odłożonych follow-upów (K3, K5, głębsza ekstrakcja K1, korekta `repo-map`).

**Contract**: Bez zmian produkcyjnych; podsumowanie w opisie PR.

### Success Criteria:

#### Automated Verification:

- 4.1 Pełny build zielony: `.\build.cmd`.
- 4.2 Pełny przebieg testów bez błędów: `.\test.cmd` (skips środowiskowe udokumentowane).
- 4.3 Pełny `EFCore.ApiBaseline.Tests` zielony i 14 plików `src/**/*.baseline.json` bez diffu: `dotnet test .\test\EFCore.ApiBaseline.Tests\EFCore.ApiBaseline.Tests.csproj` oraz `git status --short -- "src/**/*.baseline.json"` puste.
- 4.4 Brak resztek po usuniętych elementach: `git grep -n "SqliteAggregateFunctionExpression" -- src test` puste; `git grep -n "_untranslatedExpression" -- src` puste.

#### Manual Verification:

- 4.5 Przegląd końcowy diffu/PR: zmiany wyłącznie według planu, brak zmian publicznego API, odłożone follow-upy wypisane.

**Implementation Note**: Po zakończeniu tej fazy i przejściu wszystkich automatycznych weryfikacji zatrzymaj się po potwierdzenie manualne od człowieka, czy testy manualne się powiodły.

---

## Testing Strategy

### Unit Tests:

- **K4**: Nowe testy SQLite-only w `StringTranslationsSqliteTest` (wielokrotne orderings, ordering + predykat, quoting, nullability) i test precompiled w `PrecompiledQuerySqliteTest`; jednostkowe testy ścieżek generycznych w `EFCore.Relational.Tests` (type mapping, folding boundary); istniejące `QuerySqlGeneratorTest.AggregateFunction_*`.
- **K2**: Macierz decyzji w `EFCore.Tests` i `EFCore.Relational.Tests` (wybór wyjątku/komunikatu, escape'y sentinela, pierwszy węzeł, propagacja detali) oraz po jednej reprezentatywnej ścieżce per provider.
- **K1**: Nowa klasa testów `SelectExpression` w `EFCore.Relational.Tests` z dummy `QuerySqlGenerator`.

### Integration Tests:

- ~18,8 tys. asercji `AssertSql` jako siatka regresji dla K4 i K1; ~1418 asercji `AssertTranslationFailed*` dla K2; `EFCore.ApiBaseline.Tests` po każdej fazie.
- SQLite functional (uporządkowane agregaty, precompiled, klasy Select/GroupBy/String), SQL Server functional (LocalDB) dla parity `WITHIN GROUP`, InMemory/Cosmos unit/functional tam, gdzie środowisko dostępne.

### Manual Testing Steps:

1. Przed zmianą K4 zweryfikować wygenerowany SQL uporządkowanego `group_concat` w nowych testach (baseline charakteryzujący).
2. Po K4 porównać SQL przed/po (baseline'y bez zmian) oraz przejrzeć usunięte duplikaty.
3. Po K2 przejrzeć wybrane komunikaty wyjątków i adaptery publiczne.
4. Po K1 przejrzeć diff pod kątem wyłącznie przeniesienia kodu.
5. Po Fazie 4 przejrzeć raport `build.cmd`/`test.cmd` i diff baseline'ów.

## Performance Considerations

- Brak zamierzonego wpływu na wydajność: K4, K2 i K1 są zachowawcze.
- K4: generyczne ścieżki (type mapping, folding) zaczną obejmować uporządkowane agregaty SQLite — może to zmienić kształt zapytań tylko tam, gdzie folding zadziała; pokrywają to testy, benchmark nie jest wymagany.
- K1: przeniesienie do partiala jest neutralne w runtime; pełny test na końcu wykryje ewentualne różnice.

## Migration Notes

- Brak migracji bazy danych i zmian formatu danych.
- `SqliteAggregateFunctionExpression` (pubternal, poza `*.baseline.json`) zostaje usunięty — zgodnie z polityką „internal API without notice”; odnotować w opisie PR/release notes.
- Zewnętrzni providerzy: brak breaking change — publiczny sentinel, 42 nullable sygnatury, `Translate`/`TranslateSubquery`/`TranslationErrorDetails` i komunikaty pozostają; nowy typ wyniku jest pubternal (`.Internal`/`[EntityFrameworkInternal]`).
- Wymagane lokalnie: `.\restore.cmd` (SDK .NET nie jest obecnie zainstalowany) i `. .\activate.ps1` przed komendami `dotnet`; SQL Server LocalDB / emulator Cosmos na potrzeby odpowiednich testów funkcjonalnych.

## References

- Related research: `context/changes/refactor-opportunities/research.md`
- Change identity: `context/changes/refactor-opportunities/change.md`
- Repo conventions: `.github/copilot-instructions.md`, `.agents/skills/query-pipeline/SKILL.md`, `test/Directory.Build.props`
- K4: `src/EFCore.Sqlite.Core/Query/Internal/Translators/SqliteStringAggregateMethodTranslator.cs:18-20,59-63,88-104`; `src/EFCore.Sqlite.Core/Query/Internal/SqlExpressions/SqliteAggregateFunctionExpression.cs:15`; `src/EFCore.Relational/Query/SqlExpressions/AggregateFunctionExpression.cs:16-231`; `src/EFCore.Relational/Query/QuerySqlGenerator.cs:155,475-513,1316-1332`; `src/EFCore.Relational/Query/SqlNullabilityProcessor.cs:349-350,509-556`; `src/EFCore.Relational/Query/SqlExpressionFactory.cs:49`; `src/EFCore.Relational/Query/Internal/GroupingAggregateFoldingExpressionVisitor.cs:63`; `src/EFCore.Sqlite.Core/Query/Internal/SqliteQuerySqlGenerator.cs:71-73,345-377`; `src/EFCore.Sqlite.Core/Query/Internal/SqliteSqlNullabilityProcessor.cs:44-45,95-142`; `src/EFCore.SqlServer/Query/Internal/SqlServerAggregateFunctionExpression.cs:14-79`; `src/EFCore.SqlServer/Query/Internal/SqlServerQuerySqlGenerator.cs:660-670`; `test/EFCore.Sqlite.FunctionalTests/Query/Translations/StringTranslationsSqliteTest.cs:1601-1645`; `test/EFCore.Sqlite.FunctionalTests/Query/PrecompiledQuerySqliteTest.cs`; `test/EFCore.SqlServer.FunctionalTests/Query/PrecompiledQuerySqlServerTest.cs:2358-2375`; `test/EFCore.Relational.Tests/Query/Internal/QuerySqlGeneratorTest.cs:83-118`
- K2: `src/EFCore/Query/QueryableMethodTranslatingExpressionVisitor.cs:38-73,119,651-698,721-731`; `src/EFCore/Query/QueryCompilationContext.cs:41,273`; `src/EFCore/Properties/InternalsVisibleTo.cs:6`; `src/EFCore.Relational/Query/RelationalSqlTranslatingExpressionVisitor.cs:120-124,2333-2342`; `src/EFCore.Relational/Query/Internal/RelationalProjectionBindingExpressionVisitor.cs:129,166,641,667-684`; `src/EFCore.Relational/Query/RelationalQueryableMethodTranslatingExpressionVisitor.cs:903`; `src/EFCore.InMemory/Query/Internal/InMemoryExpressionTranslatingExpressionVisitor.cs:131-136,144,1544-1547`; `src/EFCore.Cosmos/Query/Internal/CosmosSqlTranslatingExpressionVisitor.cs:46,70-76,1106-1109`
- K1: `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs:289-2383,2828,4131-4314,4315-4316,4442,5359-5363`; `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.Helper.cs:1-783`; `src/EFCore.Relational/Properties/InternalsVisibleTo.cs:6-8`; `test/EFCore.Relational.Tests/Query/Internal/QuerySqlGeneratorTest.cs:66-79,120-153`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: K4 — Testy charakteryzujące i ujednolicenie agregatów SQLite

#### Automated

- [ ] 1.1 Testy charakteryzujące SQLite (nowe + Join_with_ordering/Join_with_predicate) zielone przed zmianą kodu
- [ ] 1.2 Testy jednostkowe ścieżek generycznych zielone
- [ ] 1.3 Po zmianie kodu testy SQLite zielone; istniejące AssertSql bez zmian, zaktualizowany tylko baseline testu foldingu
- [ ] 1.4 Testy SQL Server dla uporządkowanych agregatów zielone (LocalDB)
- [ ] 1.5 Brak odwołań do SqliteAggregateFunctionExpression w src i test
- [ ] 1.6 API baseline bez zmian (EFCore.ApiBaseline.Tests zielone, brak diffu *.baseline.json)

#### Manual

- [ ] 1.7 Przegląd diffu: usunięte duplikaty, zachowane bramki 3.44/DISTINCT/CASE/COALESCE

### Phase 2: K2 — Wewnętrzny typ wyniku tłumaczenia za adapterem sentinela

#### Automated

- [ ] 2.1 Testy charakteryzujące macierz decyzji zielone przed zmianą kodu i po niej (EFCore.Tests)
- [ ] 2.2 Po każdym kroku Relational: EFCore.Relational.Tests zielone
- [ ] 2.3 Po migracji wszystkich providerów: EFCore.Sqlite.Tests, EFCore.InMemory.FunctionalTests, EFCore.Cosmos.Tests i celowane klasy SQLite zielone
- [ ] 2.4 Komunikaty i asercje AssertTranslationFailed* bez zmian (brak diffu istniejących oczekiwań)
- [ ] 2.5 Brak pozostałości ręcznej księgowości: _untranslatedExpression nie występuje w src
- [ ] 2.6 API baseline bez zmian (EFCore.ApiBaseline.Tests zielone, brak diffu *.baseline.json)

#### Manual

- [ ] 2.7 Przegląd diffu: jeden punkt decyzyjny/rzucania, publiczny sentinel i nullable sygnatury jako adaptery

### Phase 3: K1 — Mechaniczne wyodrębnienie kodu budowy zapytań z SelectExpression (szew #31049)

#### Automated

- [ ] 3.1 Testy charakteryzujące SelectExpression zielone przed przeniesieniem i po nim bez zmian testów
- [ ] 3.2 Pełny EFCore.Relational.Tests zielony (w tym QuerySqlGeneratorTest)
- [ ] 3.3 Wybrane klasy SQLite funkcjonalne zielone bez zmian AssertSql
- [ ] 3.4 API baseline bez zmian (EFCore.ApiBaseline.Tests zielone, EFCore.Relational.baseline.json bez diffu)
- [ ] 3.5 SelectExpression.cs nie zawiera przeniesionych regionów budowy zapytań

#### Manual

- [ ] 3.6 Przegląd diffu: wyłącznie przeniesienie kodu, spójne grupowanie odpowiedzialności

### Phase 4: Weryfikacja końcowa zmiany

#### Automated

- [ ] 4.1 Pełny build zielony (.\build.cmd)
- [ ] 4.2 Pełny przebieg testów bez błędów (.\test.cmd), skips środowiskowe udokumentowane
- [ ] 4.3 Pełny EFCore.ApiBaseline.Tests zielony i 14 plików *.baseline.json bez diffu
- [ ] 4.4 Brak resztek: SqliteAggregateFunctionExpression i _untranslatedExpression nie występują w src/test

#### Manual

- [ ] 4.5 Przegląd końcowy diffu/PR: zmiany wyłącznie według planu, brak zmian public API, follow-upy wypisane
