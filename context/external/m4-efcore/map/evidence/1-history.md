# Evidence: history

**Kontrakt skanowania (evidence, z `scan-contract.md` + ponownego przebiegu `.work/coverage.mjs`)**

- Okno: `since=2025-12-18..HEAD` — efektywnie 2025-12-18T11:38:55+01:00 `fee6262402` .. 2026-12-18T03:52:29+05:30 `e8b2fabdf0` (`HEAD=e8b2fabdf0`); 1612 commitów non-merge (2074 z merge'ami); 118 ludzi.
- Zliczone: **927 commitów** = 1612 − 677 botów − 8 commitów mass (4411 wpisów); 217 commitów `Copilot` liczone jako aktywność. Szum wyłączony przed liczeniem: **1150 wpisów w 184 commitach** (Scaffolding/Baselines 815, `*.baseline.json` 175, `Designer.cs` 128, `eng/common` 11, `package-lock` 6, `CSharp*Generator.cs` 6, `.lock.yml` 4, `Version.Details.props` 3). Zliczone zmiany: **7222**. Po odfiltrowaniu szumu 6 commitów nie ma żadnej etykiety; `unmapped`: 4 zmiany / 0.1% w 4 commitach (`src/stubs/EFCore.Design.csproj` ×2 — usunięty, `src/Directory.Build.props`, `EFCore.slnx.DotSettings`). Non-business (`platform` 8.9% + `shared` 8.6% + `docs` 1.2%) = 18.8%; business 81.2%.
- Koszyki kwartalne: **2025-Q4** cząstkowy (18–31.12.2025: 13 commitów), **2026-Q1..Q4**; 2026-Q4 ucięty 18.12.2026 (~86% kwartału). Zmiany/kwartał: 281 / 1406 / 1718 / 1062 / 2755.
- Heurystyki kontraktu: zmiany per wpis pliku (rename raz po nowej ścieżce, usunięcia raz); commity raz per dotkniętą capability; fix-like = subject `\b(fix|fixes|fixed|bug|hotfix|revert|regression|broken|incident)` case-insensitive; reverty = `^Revert|revert:`; cross-cutting = >3 z 18 etykiet; co-change odrzuca commity z >9 z 18 etykiet.
- Oznaczenia: **[E]** = policzone w tej sesji, **[I]** = interpretacja, **[U]** = unknown. **Rozbieżność kontraktu [E]**: proza kontraktu podaje 1223 zmian autorskich `Copilot` (~17%), ale rozpiska per capability daje 1160, a ponowne policzenie (te same reguły) daje **1160 / 7222 = 16.1%**; używam 1160 i flaguję 1223 jako niespójną arytmetykę kontraktu.

## Activity per capability

[E], posortowane po zmianach. Udział % zmian = z 7222; udział commitów podano dla kontekstu. `md` = udział zmian w plikach `.md` (proza, rule 8); `agent` = commity `Copilot` w tej capability (liczba i % jej commitów).

| capability          | changes | share | commits | agent (Copilot) | agent % | agent changes | md % (md/zmiany) |
| ------------------- | ------: | ----: | ------: | --------------: | ------: | ------------: | ---------------: |
| query               |    2639 | 36.5% |     380 |              61 |     16% |           314 |        0.4% (11) |
| model-building      |     702 |  9.7% |     107 |              31 |     29% |           131 |         0.7% (5) |
| platform            |     645 |  8.9% |     176 |              39 |     22% |           128 |        7.9% (51) |
| shared              |     623 |  8.6% |     208 |              51 |     25% |           130 |         1.0% (6) |
| storage-types       |     573 |  7.9% |      81 |              15 |     19% |            36 |             0.0% |
| update              |     344 |  4.8% |     103 |              21 |     20% |            60 |         2.0% (7) |
| design-tools        |     301 |  4.2% |     108 |              35 |     32% |            87 |        4.7% (14) |
| migrations          |     298 |  4.1% |     107 |              33 |     31% |            89 |         2.7% (8) |
| scaffolding         |     177 |  2.5% |      76 |               7 |      9% |            13 |         2.3% (4) |
| sqlserver           |     172 |  2.4% |      83 |              17 |     20% |            32 |         2.3% (4) |
| cosmos              |     165 |  2.3% |      60 |              14 |     23% |            21 |         4.8% (8) |
| sqlite-adonet       |     164 |  2.3% |      63 |              12 |     19% |            44 |         3.7% (6) |
| change-tracking     |     156 |  2.2% |      53 |              18 |     34% |            29 |         2.6% (4) |
| docs                |      87 |  1.2% |      21 |               2 |     10% |            12 |       97.7% (85) |
| analyzers-apicompat |      84 |  1.2% |      22 |               6 |     27% |             9 |         8.3% (7) |
| sqlite              |      53 |  0.7% |      33 |               8 |     24% |            15 |         5.7% (3) |
| inmemory            |      24 |  0.3% |      17 |               6 |     35% |             6 |         4.2% (1) |
| proxies             |      11 |  0.2% |       5 |               2 |     40% |             2 |         9.1% (1) |
| unmapped            |       4 |  0.1% |       4 |               2 |     50% |             2 |             0.0% |

- [E] `Copilot` łącznie: 217/927 commitów = **23.4%** aktywności; 1160/7222 zmian = **16.1%**. Najwyższy udział w małych capability (proxies 40%, inmemory 35%, change-tracking 34%, design-tools 32%, migrations 31%, model-building 29%), najniższy w scaffolding 9%, docs 10%, query 16% (mimo 61 commitów).
- [E] Proza: `.agents/skills/**` (poza `docs`) to 62 zmiany rozproszone po capability (query 11, migrations 8, design-tools 7, update 7, cosmos 7, sqlite-adonet 5, model-building 5, scaffolding 4, change-tracking 4, analyzers-apicompat 4); `docs` to 97.7% `.md` (81 z 87 w `.agents/`). `platform` ma 51 zmian `.md` (m.in. `.github/copilot-instructions.md`, 13 zmian) — proza/instrukcje agentów, nie kod.
- [I] `query` jest wyraźnie dominującą capability (36.5% zmian, 41.0% commitów), a `change-tracking` i `proxies` są małe (53 i 5 commitów) — ich procentowe wskaźniki mają niską bazę (n).

## Top files in top capabilities

[E] TOP 5 plików wg liczby zmian (zmiana = wpis pliku w zliczonym commicie; w nawiasach liczba zmian; wszystkie istnieją na HEAD):

- **query** (2639/380): `test/EFCore.SqlServer.FunctionalTests/Query/AdHocMiscellaneousQuerySqlServerTest.cs` (37), `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs` (35), `src/EFCore.Relational/Query/RelationalShapedQueryCompilingExpressionVisitor.ShaperProcessingExpressionVisitor.cs` (28), `test/EFCore.SqlServer.FunctionalTests/Query/NorthwindGroupByQuerySqlServerTest.cs` (28), `src/EFCore.Relational/Query/RelationalQueryableMethodTranslatingExpressionVisitor.cs` (24). Poza TOP5: `ExpressionTreeFuncletizer.cs` (22), `PrimitiveCollectionsQuerySqliteTest.cs` (23), `PrecompiledQuerySqlServerTest.cs` (20), `AdHocPrecompiledQueryRelationalTestBase.cs` (17).
- **shared** (623/208): `src/EFCore/Properties/CoreStrings.resx` (32), `src/EFCore.Relational/Properties/RelationalStrings.resx` (24), `src/EFCore.Relational/Infrastructure/RelationalModelValidator.cs` (19), `test/EFCore.Tests/Infrastructure/ModelValidatorTest.cs` (16), `src/EFCore/Infrastructure/ModelValidator.cs` (15).
- **platform** (645/176): `azure-pipelines-internal-tests.yml` (25), `eng/Versions.props` (25), `azure-pipelines-public.yml` (23), `test/Directory.Packages.props` (15), `.github/copilot-instructions.md` (13, proza); dalej `eng/harness-evaluation/test/harness.test.mjs` (11), `eng/harness-evaluation/skills/triage/eval.yaml` (10).
- **design-tools** (301/108): `src/EFCore.Tools/tools/EntityFrameworkCore.psm1` (14), `src/dotnet-ef/Properties/Resources.resx` (14), `src/dotnet-ef/RootCommand.cs` (13), `src/EFCore.Design/Properties/DesignStrings.resx` (13), `src/EFCore.Design/Design/Internal/CSharpHelper.cs` (11); proza `.agents/skills/tooling/SKILL.md` (7).
- **migrations** (298/107): `test/EFCore.Design.Tests/Migrations/Design/CSharpMigrationsGeneratorTest.ModelSnapshot.cs` (27), `src/EFCore.SqlServer/Migrations/SqlServerMigrationsSqlGenerator.cs` (24), `test/EFCore.Relational.Tests/Migrations/Internal/MigrationsModelDifferTest.cs` (23), `test/EFCore.SqlServer.FunctionalTests/Migrations/MigrationsSqlServerTest.cs` (21), `src/EFCore.Relational/Migrations/Internal/MigrationsModelDiffer.cs` (18); proza `.agents/skills/migrations/SKILL.md` (8).
- **model-building** (702/107): `test/EFCore.Relational.Tests/Metadata/RelationalModelTest.cs` (24), `src/EFCore.Relational/Metadata/Internal/RelationalModel.cs` (19), `test/EFCore.Tests/Metadata/Internal/InternalEntityTypeBuilderTest.cs` (9), `test/EFCore.SqlServer.FunctionalTests/ModelBuilding/SqlServerModelBuilderTestBase.cs` (9), `src/EFCore/Metadata/Conventions/RuntimeModelConvention.cs` (8).
- **update** (344/103): `src/EFCore.Relational/Update/ModificationCommand.cs` (23), `test/EFCore.Relational.Specification.Tests/Update/ComplexCollectionJsonUpdateTestBase.cs` (12), `test/EFCore.Relational.Specification.Tests/Update/NonSharedModelUpdatesTestBase.cs` (11), `test/EFCore.Sqlite.FunctionalTests/BulkUpdates/NorthwindBulkUpdatesSqliteTest.cs` (10), `test/EFCore.SqlServer.FunctionalTests/Update/ComplexCollectionJsonUpdateSqlServerTest.cs` (10); proza `.agents/skills/update-pipeline/SKILL.md` (7).
- **storage-types** (573/81): `test/EFCore.SqlServer.Tests/Storage/SqlServerTypeMappingTest.cs` (10), `src/EFCore.Cosmos/Storage/Internal/CosmosClientWrapper.cs` (10), `src/EFCore.Cosmos/Storage/Internal/CosmosTypeMappingSource.cs` (7), `src/EFCore.SqlServer/Storage/Internal/SqlServerTypeMappingSource.cs` (6), `src/EFCore.Relational/Storage/RelationalTypeMapping.cs` (6).

[I] W `query` wysokie miejsca zajmują pliki testów specyficzne dla providerów (SQL Server/Cosmos/SQLite) + rdzeń `SelectExpression`/shaper; w `shared` i `migrations`/`model-building` widać katalogi komunikatów, walidatory i bazy testowe — wspólny „szkielet” dotykany przez każdą falę funkcji.

## Trend

[E] Liczba commitów per kwartał (2025-Q4 cząstkowy = 13 commitów; kolumna `label` to [I] na podstawie Q1–Q4 2026: constant ≈ ±35% średniej, rising/fading = zmiana Q1→Q4/Q1–Q3 ≥~1.5×, seasonal = naprzemienne szczyty Q2+Q4; **tylko 12 miesięcy danych, więc „seasonal” to słaba hipoteza**).

| capability          | 2025-Q4* | 2026-Q1 |  Q2 |  Q3 |  Q4 | label [I]           | kampania / driver [E/I]                                                                                                   |
| ------------------- | -------: | ------: | --: | --: | --: | ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| ALL                 |       13 |     208 | 174 | 167 | 365 | rising (Q4)         | Q4: 365 commitów (paź 129, lis 129, gru 107 do 18.12)                                                                     |
| Copilot             |        0 |      67 |  53 |  52 |  45 | constant            | ~54/kwartał; Q4 tylko paź/listopad (23+22), grudzień 0                                                                    |
| query               |        5 |      73 |  73 |  55 | 174 | rising              | Q4 release/11.0 + JSON (33 subj.) + precompil* (19 subj., 9 agent) + complex (13)                                         |
| shared              |        8 |      54 |  45 |  26 |  75 | rising (Q4)         | Q4 release/11.0 (11 subj.) + JSON/complex                                                                                 |
| platform            |        2 |      46 |  41 |  46 |  41 | constant            | zmian/kwartał rising 72→87→169→314: `eng/harness-evaluation`/Vally                                                        |
| design-tools        |        0 |      26 |  32 |  16 |  34 | constant            | Q1–Q2 Copilot 16/11; Q4 CLI/compiled model                                                                                |
| migrations          |        1 |      19 |  32 |  15 |  40 | seasonal (Q2/Q4)    | Q2 JSON/typed mapping (13 agent), Q4 release+complex (3 agent)                                                            |
| model-building      |        5 |      22 |  32 |   9 |  39 | seasonal (Q2/Q4)    | Q2 JSON/complex, Q4 release+owned types                                                                                   |
| update              |        6 |      21 |  30 |  14 |  32 | seasonal (Q2/Q4)    | Q2 JSON update, Q4 complex/release                                                                                        |
| sqlserver           |        2 |      26 |  23 |   7 |  25 | constant (dip Q3)   | Q1 complex (9 agent), Q4 0 agent                                                                                          |
| storage-types       |        2 |       8 |  26 |  20 |  25 | rising              | Q2 zmiany 211 (generic type mapping #38440, 131 zmian), potem 20–26                                                       |
| scaffolding         |        4 |      17 |  19 |   8 |  28 | rising (Q4)         | Q4 compiled model/JSON/primitive collections                                                                              |
| sqlite-adonet       |        0 |       8 |   6 |  17 |  32 | rising              | Q3–Q4 49/63 commitów: ADO.NET schema/metadata/reader hardening; Q4 0 agent                                                |
| cosmos              |        1 |      18 |  17 |  10 |  14 | fading              | Q3 modernizacja Cosmos (#38550 89 zm., #38662 54 zm.), potem mniej                                                        |
| change-tracking     |        1 |      18 |  12 |   8 |  14 | fading (Q4 odbicie) | Q1 fala complex property (9/18 subj. complex, 10 agent); Q4 zmiany 71                                                     |
| sqlite              |        2 |       7 |   6 |   7 |  11 | constant            | równomiernie nisko                                                                                                        |
| analyzers-apicompat |        1 |       4 |  13 |   4 |   0 | fading              | Q2 kampania ApiChief/API baseline (13, w tym „Adds ApiChief tool”, „Fail CI build if non-baselined API changes”); Q4 zero |
| docs                |        0 |       7 |   3 |   5 |   6 | constant            | proza, 97.7% md                                                                                                           |
| inmemory            |        1 |       8 |   4 |   1 |   3 | fading              | Q1 complex property (5/8 agent)                                                                                           |
| proxies             |        0 |       2 |   1 |   0 |   2 | constant (n=5)      | brak masy do trendu                                                                                                       |

[Nazwane kampanie — E:]

- **JSON mapping + complex/owned:** 76 commitów z „json” w subject (1/12/19/11/33; 22 agent), 71 z „complex” (2/25/9/8/27; 27 agent). Q2: #38038 „Fully integrate JSON mapping…” (48 zm., 8 etykiet), #38192 „Support keys and indexes that traverse complex-type properties” (81 zm., 10), #38302 „Add support for SQL Server JSON indexes” (62 zm., 10), #38440 „Make type mapping generic…” (131 zm., 7). Q4: #39893 „Enable context-aware value converters” (212 zm., 11), #39483 „Add model-wide and member JSON reader/writer configuration” (183 zm., 9), #39522 „Support complex properties on owned types” (127 zm., 11).
- **Precompiled queries:** `precompil*` w subject: 24 commity (0/3/2/0/19), 11 agent; w Q4 19 (9 agent) — kampania Copilot + release/11.0.
- **`eng/harness-evaluation` / Vally (platform, od 2026-09-18):** 15 zliczonych commitów dotyka plików katalogu (Q3: 4, Q4: 11; 323 zmian; 3 agent); subject „vally|harness|eval”: 23 (Q3: 5, Q4: 16). Duże commity #39002 (43 zm., 8 etykiet), #39217 „Make the evals more realistic…” (111 zm., 6), #39964 „Update Vally” (70 zm., 9), #39177 „Improve skills and evals” (46 zm., 10) — przez `.agents/skills/**` i `.github/**` dotykają 14 etykiet (rule 8/12).
- **Release servicing:** 88 commitów z `[release/…]` w subject (0/22/11/18/37; 51 agent); `release/11.0` 47, `release/10.0` 40, `release/9.0` 3, `release/8.0` 6. W Q4: 33 commitów `release/11.0` + 7 `release/10.0` — główny driver Q4.
- **SQLite ADO.NET hardening:** Q3–Q4 49 commitów (17+32), głównie ludzi: schema collections, `SqliteDataReader.GetSchemaTable`, `SqliteCommand.Cancel()`, pooling/busy; Q4 0 agent.

## Fix pressure

[E] Heurystyka: subject pasuje do `\b(fix|fixes|fixed|bug|hotfix|revert|regression|broken|incident)` (case-insensitive); reverty liczone osobno regexem kontraktu `^Revert|revert:` (dodatkowo sprawdziłem luźne `/revert/i`); `cross-cut fix` = commity fix-like dotykające >3 z 18 etykiet. Łącznie: **232/927 = 25.0%** commitów fix-like; cross-cutting (>3 etykiety) = 98 commitów, z czego fix-like 18.

| capability          | commits | fix-like | fix % | reverty (regex) | cross-cut fix (>3) | komentarz                                                                                 |
| ------------------- | ------: | -------: | ----: | --------------: | -----------------: | ----------------------------------------------------------------------------------------- |
| query               |     380 |      112 | 29.5% |    0 (+1 luźny) |                 12 | największy wolumen fixów; realne błędy produktu (JSON_CONTAINS, precompiled, split query) |
| shared              |     208 |       41 | 19.7% |               0 |                 16 | 16/41 cross-cut (spillover); reszta walidacja/connection                                  |
| platform            |     176 |       25 | 14.2% |               5 |                  1 | mechaniczne CI/workflow (rule 5)                                                          |
| design-tools        |     108 |       18 | 16.7% |               0 |                  6 | CLI/polish/AOT/test (rule 5), 6 cross-cut                                                 |
| migrations          |     107 |       32 | 29.9% |               1 |                 10 | realne: snapshot/seed/FK/JSON/typ kolumny                                                 |
| model-building      |     107 |       30 | 28.0% |               1 |                  9 | realne: konwencje/FK/discriminator/JSON                                                   |
| update              |     103 |       25 | 24.3% |               0 |                  8 | ExecuteUpdate/insert order/TPH/JSON                                                       |
| sqlserver           |      83 |       15 | 18.1% |               1 |                 10 | 10/15 cross-cut spillover; własne tylko 5                                                 |
| storage-types       |      81 |       18 | 22.2% |               1 |                  8 | JSON reader/converter/mapping                                                             |
| scaffolding         |      76 |       14 | 18.4% |               1 |                  4 | reverse engineering + compiled model                                                      |
| sqlite-adonet       |      63 |        6 |  9.5% |               0 |                  1 | niski; 2 fixy testowe/flaky                                                               |
| cosmos              |      60 |       10 | 16.7% |               0 |                  7 | głównie testy/emulator + concurrency                                                      |
| change-tracking     |      53 |       20 | 37.7% |               0 |                  9 | najwyższy udział; fala complex property (11/20 single-cap)                                |
| sqlite              |      33 |        5 | 15.2% |               0 |                  3 | niskie n                                                                                  |
| analyzers-apicompat |      22 |        1 |  4.5% |               0 |                  0 | niskie n                                                                                  |
| docs                |      21 |        4 | 19.0% |               0 |                  2 | „Fix typos/grammar” (rule 5/8)                                                            |
| inmemory            |      17 |        5 | 29.4% |               0 |                  5 | **wszystkie 5 cross-cut** — spillover (rule 12)                                           |
| proxies             |       5 |        1 | 20.0% |               0 |                  1 | n=5                                                                                       |

**Zastosowanie rule 5 i 12 (przed rankingiem):**

- [E] **Rule 5 (trial-and-error):** `platform` 25 fixów to iteracje CI/workflow: „Fix copilot-setup-steps.yml” ×2, „Fix permissions for the API workflow”, „Fix syntax error in API review workflow”, „Fix the code coverage merge step on MacOS”, „Fix SBOM generation failure…”, „Fix paths in Dev Containers”, „Fix space. Solves failures in 1ES pipelines”, „Revert NuGet.config…”. `docs` 4/4 to „Fix typos…”/„Fix spelling and grammar…” (proza). `design-tools` 18 fixów to głównie edge-case/polish CLI i test/infra: „fix: handle wildcard '*' in --context”, „Fix escaping of UNC project paths containing spaces”, „Route dotnet-ef diagnostic output to stderr, fix premature help exit code”, „[release/10.0] Guard EF file generation… AOT build fork bomb” ×2, „Fix NativeAOT publish…”, „Fix PMC commands failing on build warnings in VS 2026”, „Fix Microsoft.EntityFrameworkCore.Tools for net8.0”. W całym zbiorze 27/232 fix-like subjectów to typo/grammar (4), flaky/Helix/test/build (11) lub CI/infra (16, z nakładaniem się) → po odjęciu zostaje ~205 (22.1%).
- [E] **Rule 12 (spillover):** 18 fix-like commitów jest cross-cut; najwięksi „rozpryskiwacze”: #37916 „Fix misc issues found by Copilot” (15 etykiet), #38738 „Fix typos and improve documentation clarity…” (11), #39448 „Fix complex type JSON mapping and compiled model bugs” (9), #38487 „Fix typos” (9), #39799 „Fix argument forwarding…” (6), #38458 (6), #38441 „Fix several small issues in the compiled model” (6), #38211 „Fix more flakiness in Cosmos tests” (6), #39131 „Change DateTime JSON serialization to fixed width” (5). To one zawyżają `inmemory` (5/5), `sqlserver` (10/15), `shared` (16/41), `storage-types` (8/18), `cosmos` (7/10); #39448 należy przypisać do JSON/compiled-model, nie do każdej tkniętej capability.
- [E] **Reverty:** 9 wg regexu kontraktu: platform 5 (2× „Revert NuGet.config…”, „Revert eng/ changes to match release/11.0”, „Revert some stuff”, „Revert [release/10.0] Disable Cosmos tests in AzDo”), migrations 1 (PRAGMA defer_foreign_keys), model-building 1 (complex property JSON nullability w TPH), scaffolding 1 (View Indexes not Scaffolded — para fix+revert w Q1), sqlserver+storage-types 1 (SQL Server Application Name injection). Luźny regex dodaje 1: query `[release/11.0] Revert "Reuse a single-result subquery…"`. Maks. 2 etykiety na revert — **żaden duży revert nie jest cross-cut**; rule 12 dla revertów nie zachodzi, spillover jest w fix-like.
- [I] **Ranking realnej presji poprawek** (po democie mechanicznych): (1) `query` — 112 fixów/29.5% i realne błędy tłumaczeń; (2) `change-tracking` — 37.7% (20; 9 cross-cut, 11 single, ale n=53 i fala complex property w Q1); (3) `migrations` 29.9%; (4) `model-building` 28.0%; (5) `update` 24.3%; (6) `storage-types` 22.2%. Poza rankingiem jako mechaniczne/spillover: `platform`, `docs`, `design-tools` (częściowo), `inmemory` (5/5 cross-cut), `sqlserver` (10/15 cross-cut), `proxies` (n=5).

## Co-change between capabilities

[E] Zbiór: 917 commitów po odrzuceniu **10 commitów dotykających >9 z 18 etykiet** (z 927). Odrzucone: #39893 (11), #39522 (11), #39177 (10), #38738 (11), #38302 (10), #38192 (10), #38145 (10), #37916 (15), #37768 (11), #37826 (11). Histogram liczby etykiet/commit: 0:6, 1:607, 2:154, 3:62, 4:29, 5:19, 6:18, 7:7, 8:7, 9:8, 10:4, 11:5, 15:1 → 314 commitów dotyka >1 capability. Support = liczba commitów wspólnych; confidence = shared ÷ commity słabszej strony (mniejsza liczba commitów w 927).

TOP pary po support (w nawiasie support jako % z 917):

| para                         | shared (support) | confidence | słabsza strona       |
| ---------------------------- | ---------------: | ---------: | -------------------- |
| query + shared               |        84 (9.2%) |      40.4% | shared (208)         |
| query + update               |        58 (6.3%) |      56.3% | update (103)         |
| model-building + shared      |        56 (6.1%) |      52.3% | model-building (107) |
| shared + sqlserver           |        44 (4.8%) |      53.0% | sqlserver (83)       |
| shared + update              |        43 (4.7%) |      41.7% | update (103)         |
| model-building + query       |        37 (4.0%) |      34.6% | model-building (107) |
| query + sqlserver            |        35 (3.8%) |      42.2% | sqlserver (83)       |
| migrations + shared          |        34 (3.7%) |      31.8% | migrations (107)     |
| query + storage-types        |        32 (3.5%) |      39.5% | storage-types (81)   |
| shared + storage-types       |        32 (3.5%) |      39.5% | storage-types (81)   |
| migrations + model-building  |        31 (3.4%) |      29.0% | migrations (107)     |
| model-building + scaffolding |        31 (3.4%) |      40.8% | scaffolding (76)     |
| scaffolding + shared         |        31 (3.4%) |      40.8% | scaffolding (76)     |
| cosmos + shared              |        29 (3.2%) |      48.3% | cosmos (60)          |
| cosmos + query               |        28 (3.1%) |      46.7% | cosmos (60)          |
| design-tools + migrations    |        28 (3.1%) |      26.2% | migrations (107)     |
| design-tools + shared        |        28 (3.1%) |      25.9% | design-tools (108)   |
| model-building + update      |        28 (3.1%) |      27.2% | update (103)         |
| query + scaffolding          |        26 (2.8%) |      34.2% | scaffolding (76)     |
| change-tracking + shared     |        25 (2.7%) |      47.2% | change-tracking (53) |

Najwyższe confidence (shared ≥3): `inmemory+shared` 14 → 82.4% (n=17), `shared+sqlite` 21 → 63.6%, `query+update` 58 → 56.3%, `shared+sqlserver` 44 → 53.0%, `inmemory+sqlserver` 9 → 52.9%, `model-building+shared` 56 → 52.3%, `query+sqlite` 17 → 51.5%, `cosmos+shared` 29 → 48.3%, `change-tracking+shared` 25 → 47.2%, `change-tracking+inmemory` 8 → 47.1%, `cosmos+query` 28 → 46.7%, `sqlite+sqlserver` 15 → 45.5%, `analyzers-apicompat+platform` 10 → 45.5%, `docs+platform` 9 → 42.9%, `query+sqlserver` 35 → 42.2%, `change-tracking+update` 18 → 34.0%, `migrations+model-building` 31 → 29.0%, `design-tools+migrations` 28 → 26.2%.

[I] Para o realnym sprzężeniu runtime: `query+update` (58, 56.3%) — najwyższe wsparcie wśród par bez bucketa „shared”; `change-tracking+update` 18 (34.0%); `query+storage-types` 32 (39.5%); `model-building+scaffolding` 31 (40.8%); `migrations+model-building` 31 (29.0%). Pary z `shared` są wysokie z powodu kompozycji bucketa (pliki rdzenia, walidatory, komunikaty) — to nie kontrakt architektoniczny (rule 4). `sqlite+sqlserver` 45.5% przy 15 shared sugeruje wspólną falę testów/spec (provider parity), a nie zależność między providerami [I].

## Hub files and freshness

[E] Metoda: te same 917 commitów; dla pliku `F` (własna etykieta `cF`, pliki noise wyłączone) partner `P` jest liczony, gdy występuje w ≥2 commitach z `F`; hub = liczba różnych partnerów ≥2. TOP 16 (nazwane pliki):

| plik                                                                                                               | własna cap.    | commity | partnerzy (≥2) | co to jest                                                                    | HEAD (`cat-file -e`) | reguły |
| ------------------------------------------------------------------------------------------------------------------ | -------------- | ------: | -------------: | ----------------------------------------------------------------------------- | -------------------- | ------ |
| `src/EFCore/Properties/CoreStrings.resx`                                                                           | shared         |      28 |             12 | katalog komunikatów (`.resx`)                                                 | OK                   | 3/4    |
| `src/EFCore.Relational/Properties/RelationalStrings.resx`                                                          | shared         |      21 |             12 | katalog komunikatów                                                           | OK                   | 3/4    |
| `src/EFCore.Relational/Update/ModificationCommand.cs`                                                              | update         |      20 |             12 | klasa update pipeline                                                         | OK                   | 4      |
| `test/EFCore.Cosmos.FunctionalTests/Query/PrimitiveCollectionsQueryCosmosTest.cs`                                  | query          |      20 |             12 | test funkcjonalny zapytań Cosmos (lockstep z falą primitive collections/JSON) | OK                   | 3/4    |
| `test/EFCore.Relational.Specification.Tests/Scaffolding/CompiledModelRelationalTestBase.cs`                        | scaffolding    |      14 |             12 | baza testów compiled model                                                    | OK                   | 3/4    |
| `test/EFCore.Specification.Tests/Scaffolding/CompiledModelTestBase.cs`                                             | scaffolding    |      10 |             12 | baza testów spec compiled model                                               | OK                   | 3/4    |
| `src/EFCore.Relational/Query/RelationalShapedQueryCompilingExpressionVisitor.ShaperProcessingExpressionVisitor.cs` | query          |      26 |             11 | shaper zapytań                                                                | OK                   | 4      |
| `test/EFCore.Relational.Tests/Metadata/RelationalModelTest.cs`                                                     | model-building |      22 |             11 | test modelu relacyjnego (10/24 commitów `Copilot`)                            | OK                   | 4/7    |
| `src/EFCore.Relational/Infrastructure/RelationalModelValidator.cs`                                                 | shared         |      14 |             11 | walidacja modelu                                                              | OK                   | 4      |
| `src/EFCore/Infrastructure/ModelValidator.cs`                                                                      | shared         |      13 |             11 | walidacja modelu                                                              | OK                   | 4      |
| `test/EFCore.Design.Tests/Migrations/Design/CSharpMigrationsGeneratorTest.ModelSnapshot.cs`                        | migrations     |      23 |             10 | test generatora snapshotów (lockstep generator↔test)                          | OK                   | 3      |
| `test/EFCore.Relational.Specification.Tests/Query/AdHocPrecompiledQueryRelationalTestBase.cs`                      | query          |      17 |             10 | baza testów precompiled queries                                               | OK                   | 3      |
| `src/EFCore.Design/Scaffolding/Internal/CSharpRuntimeModelCodeGenerator.cs`                                        | scaffolding    |      16 |             10 | generator kodu compiled model                                                 | OK                   | 4      |
| `test/EFCore.Tests/Infrastructure/ModelValidatorTest.cs`                                                           | shared         |      14 |             10 | test walidatora                                                               | OK                   | 4      |
| `test/EFCore.SqlServer.FunctionalTests/Query/ComplexTypeQuerySqlServerTest.cs`                                     | query          |      12 |             10 | test zapytań SQL Server                                                       | OK                   | 4      |
| `test/EFCore.Cosmos.FunctionalTests/TestUtilities/CosmosTestStore.cs`                                              | shared         |      11 |             10 | test utility Cosmos (`TestUtilities`→shared)                                  | OK                   | 4      |
| `.github/copilot-instructions.md`                                                                                  | platform       |      10 |             10 | proza: instrukcje agenta                                                      | OK                   | 8      |

- [E] Wrażliwość na pełnym zbiorze 927 commitów: dodatkowo wysoko `.agents/skills/cosmos-provider/SKILL.md` (cosmos, 7 commitów, 12 partnerów w ≥2) — proza (rule 8), oraz `.agents/skills/**` w dużych commitach Vally (#39002/#39217/#39964/#39177: 8–10 etykiet, przez pliki `.md` i `.github`). To rozdmuchuje etykiety, nie kod.
- [E] Świeżość: `git -c core.quotepath=off cat-file -e HEAD:<path>` dla 59 nazwanych ścieżek — **58 OK, 1 MISSING**: `src/stubs/EFCore.Design.csproj` (usunięty w oknie, `unmapped`, 2 zmiany; rule 11). Wszystkie 16 hubów i wszystkie TOP pliki istnieją na HEAD.
- [E] Rename'y okna są zwinięte do bieżącej ścieżki (kontrakt): `SnapshotModelProcessor.cs` (Design→Relational), `JsonTypeMapping.cs`→`StructuralJsonTypeMapping.cs`, `JsonPath.cs`→`StructuredJsonPath.cs`, `EntityProjectionExpression.cs`→`StructuralTypeProjectionExpression.cs`, `ByteArrayConverter.cs`→`CosmosQueryRawJsonTypeMapping.cs`, `SqlServerAggregateOverSubqueryPostprocessor.cs`→`SqlServerAggregateArgumentPostprocessor.cs`, `PACKAGE.md`→`README.md`, ścieżki `build/net11.0/*`. Według historii starych ścieżek nie liczyłem osobno; zmiany idą do capability nowej ścieżki [E/I].
- [I] Co to mówi: huby to głównie (a) katalogi komunikatów, (b) walidacja modelu i `ModificationCommand`, (c) bazy testów spec/compiled-model i testy providerów, (d) proza instrukcji agenta. To wspólny „szew” dotykany przez każdą falę funkcji (rule 4), a część to lockstep generowany/testowy (rule 3) — nie traktować jako dowodu kruchej architektury. Wyjątkiem wartym uwagi jest `ModificationCommand.cs` i shaper — realne węzły kodu współzmieniające się z wieloma capability.

## Mechanical signals

Co `false-signals.md` zdemotowało i dlaczego (wszystkie liczby [E]):

1. **Rule 3 — lockstep workflow/build:** `*.baseline.json` 175 wpisów (Q2 89, Q4 54, Q3 32; Q1 0) i `test/**/Scaffolding/Baselines/**` 815 wpisów (Q2 568, Q4 138, Q1 74, Q3 31) to generowane baseline'y/snapshoty (ApiChief, compiled-model), wyłączone jako noise. W repo jest jawny guard: commit „Fail CI build if there are any non-baselined API changes (#38089)” + testy snapshotów. `CSharpMigrationsGeneratorTest.ModelSnapshot.cs` i bazy `CompiledModel*TestBase` to ta sama kategoria „corridor”, nie ukryty kontrakt.
2. **Rule 4 — wspólna przyczyna liczona dwa razy:** katalogi `CoreStrings.resx`/`RelationalStrings.resx`, walidatory `ModelValidator`/`RelationalModelValidator`, `ModificationCommand` i bazy testowe mają 10–12 partnerów, bo każda funkcja dotyka wspólnego modelu/walidacji/komunikatów. Huby z `shared` (np. `query+shared` 84) są w dużej mierze artefaktem kompozycji bucketa.
3. **Rule 5 — trial-and-error fix ratio:** `platform` 14.2% fixów (25/176) to iteracje CI (lista w Fix pressure), `docs` 19.0% to literówki, `design-tools` 16.7% to polish CLI/AOT/test; 27/232 fix-like subjectów to typo/flaky/Helix/test/CI. Nie rankingować ich jako „zepsutych capability”.
4. **Rule 7 — boty, agenci, regeneracja:** 677 commitów botów wyłączone (dotnet-maestro[bot] 279, dependabot[bot] 255, DotNet-Bot 86, ProductConstructionServiceProd 25, vseanreesermsft 14, copilot-swe-agent[bot] 8, dotnet-release-bot[bot] 4, dotnet bot 4, github-actions[bot] 2); 8 mass commitów (4411 wpisów: XUnit v3, cleanup, nullability, StyleCop) wyłączone; `Copilot` 217 commitów/1160 zmian to aktywność, nie ludzie (poza `humans_in_window`), z wysokimi udziałami w małych capability (proxies 40%, inmemory 35%, change-tracking 34%, design-tools 32%, migrations 31%, model-building 29%); generator/szum (baseline, Designer.cs 128) wyłączone. Q4 agent 45 tylko w październiku/listopadzie, grudzień 0.
5. **Rule 8 — proza i planowanie:** `docs` 97.7% md; `.agents/skills/**` 62 zmiany w capability + 81 w `docs`; `.github/copilot-instructions.md` (13 zmian, hub 10 partnerów) to instrukcje agenta; commity Vally/skills (#39002 8 etykiet, #39217 111 zmian/6 etykiet, #39964 70 zmian/9 etykiet, #39177 46 zmian/10 etykiet) dotykają skills przez `.md`, więc ich „aktywność” w capability to discussion evidence, nie kod.
6. **Rule 11 — historia, która zniknęła:** `src/stubs/EFCore.Design.csproj` nie istnieje na HEAD (MISSING; 2 zmiany w `unmapped`); 6 zliczonych commitów ma po odszumieniu 0 etykiet (tylko noise/baseline); rename'y zwinięte do nowej ścieżki.
7. **Rule 12 — spillover jednego dużego commita:** 18/232 fix-like jest cross-cut (lista w Fix pressure); `inmemory` 5/5, `sqlserver` 10/15, `shared` 16/41, `storage-types` 8/18 to w dużej części efekt dużych fixów (#37916 15 etykiet, #38738 11, #39448 9, #38487 9, #39799/#38458/#38441/#38211 po 6). Przypisać je do capability, o której był commit (JSON/compiled model, typo), nie do każdej tkniętej. Duże commity >9 etykiet są odrzucone z co-change, co ogranicza ich wpływ na pary.
8. **Rule 6 — team-size baseline:** 118 ludzi w oknie (>3); udział agenta/automatu raportowany osobno, więc nie formułuję tez o koncentracji „jednej osoby”.

## Unknowns

- [U] **Rule 10 — konsumenci zewnętrzni:** EF Core publikuje publiczne API/pakiety; historii w repo nie da się użyć do weryfikacji konsumentów poza repo. `analyzers-apicompat` w Q4 ma 0 commitów, mimo dużych zmian API w Q4 („Implement changes from API review #39888” 28 zmian, #39971 „Remove INavigation.IsNullable…” 73 zmiany) — prawdopodobny lockstep z `*.baseline.json` jest niewidoczny, bo baseline'y są wyłączone jako noise (175 wpisów). Nie wiadomo, czy to luka czy tylko artefakt filtra.
- [U] **Pary, które „powinny” się zmieniać razem, a nie zmieniają się w historii:** `proxies` + `change-tracking` = 0, `proxies` + `query` = 0, `proxies` + `update` = 0 (5 commitów, 2 agent) — historia nie potwierdza ani zaprzecza zależności runtime (brak masy). `analyzers-apicompat` + `model-building` = 1, + `storage-types` = 0, + `cosmos` = 0, + `sqlite` = 0. `change-tracking` + `sqlite` = 1, + `sqlite-adonet` = 1 (spec-testy providerów są mapowane na `shared`/`query`, nie na providera). `cosmos` + `migrations` = 7 (11.7% cosmos), `inmemory` + `migrations` = 2 — czy brak migracji w Cosmos/InMemory to decyzja projektowa, z historii nie wynika.
- [U] **`sqlite-adonet` vs EF `sqlite`:** wspólne 4 commity (12.1% sqlite), z `query` 5/63 (7.9%), ze `storage-types` 3 — historia sugeruje niezależność ADO.NET (spójne z opisem capability), ale synchronizacja wersji pakietów jest w botach/wersjach (rule 7), więc prawdziwy lockstep wersji jest niewidoczny.
- [U] **`inmemory` presja poprawek:** 29.4% (5/17) to w całości cross-cut spillover; brak single-capability fixów → nie wiemy, czy InMemory ma własne defekty.
- [U] **`eng/harness-evaluation`:** nowy root od 2026-09-18; tylko 4 commity w Q3 i 11 w Q4; 323 zmiany, 14 etykiet (przez `.md`/.github). Trend i właścicielstwo poza oknem — unknown.
- [U] **Koszyki i sezonowość:** 2025-Q4 to 14 dni, 2026-Q4 ucięty 18.12 (365 commitów w 79 dni); etykieta „seasonal” dla migrations/model-building/update to słaba hipoteza z jednego roku. Q4 2026 miesza release/11.0 (33 commitów) z dużymi commitami funkcji trzymanymi przez kontrakt (#39893 212 zmian, #39483 183, #39522 127) — nie da się z historii oddzielić cyklu wydań od jednorazowej fali.
- [U] **Stare ścieżki / rename'y:** co-change i huby liczone po nowej ścieżce pliku; historia par dla starych nazw (np. przed `StructuralJsonTypeMapping.cs`) nie jest mierzona osobno. `src/stubs/EFCore.Design.csproj` nie istnieje na HEAD (usunięty; 2 zmiany w `unmapped`).
- [U] **Podział odpowiedzialności w dużych faworach:** commity cross-cut >9 etykiet odrzucone z co-change (10 szt.) i fixi cross-cut (18) pokazują, że prawdziwa własność zmian w wielkich falach (JSON/complex/owned types) nie jest mierzalna przez pary capability z historii; wymaga analizy kodu/diffów, nie historii.

## Polecenia

- `node context/map/.work/coverage.mjs` (kontrola zliczeń i szumu; wyniki zgodne z kontraktem: 927 / 7222 / 1150 / 184)
- `node context/map/.work/history-analyze.mjs` (aktywność, TOP pliki, trend, fix pressure, pary co-change, huby, kampanie; wejście: `.work/git-log.txt`, `capabilities.tsv`, `noise-regexes.txt`)
- `node context/map/.work/history-detail.mjs` (miesiące/kwartały, TOP commity, release-tagi, rozbicie agent/ludzie, kampanie per capability, pary oczekiwane, pary zero/low)
- `node context/map/.work/history-detail2.mjs` (udział prozy/md, cross-cut fixy, fixy platform/design-tools/docs/scaffolding/sqlite-adonet, breakdown kampanii, huby agent-share, świeżość `git -c core.quotepath=off cat-file -e HEAD:<path>` dla 59 ścieżek)
- `node context/map/.work/history-misc.mjs` (pary uzupełniające, commity zero-etykietowe, `unmapped` per commit)
- inline `node -e` (PowerShell): miesięczne liczby commitów, `precompil*`/`release/*` per quarter, autorzy Q4, surowe wpisy `Copilot` (1683), mechaniczne podzbiory fix-like (27/232), szum per kwartał
- polecenia odczytu danych: `Get-Content context/map/.work/{scan-contract.md,capabilities.tsv,noise-regexes.txt,excluded-commits.txt,coverage.mjs,analyze.mjs}`, `Get-ChildItem context/map/.work`, `Test-Path context/map/evidence`; brak odczytu plików źródłowych repo poza `cat-file -e`
