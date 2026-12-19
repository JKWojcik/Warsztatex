# Evidence: structure

Źródło: **statyczny graf zależności** repozytorium `dotnet/efcore` (HEAD `e8b2fabdf0`), przypisany do możliwości przez `.work/capabilities.tsv` (te same reguły co kontrakt skanowania). Wszystkie liczby pochodzą z poleceń z tej sesji; surowe dane leżą w `context/map/.work/` (`edges-csharp.csv`, `project-references.csv`, `metrics-capabilities.*`, `edges-analysis.txt`, `cap-summary.txt`, `graph-extract-stats.json`).

## Graph sources

| Język                         | Poziom            | Źródło                                                                                                                                                                                                                                                                                                                                                                        | Pewność                   | Ślepe plamy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C# (graf projektów)           | **2 — toolchain** | Bezpośredni odczyt `<ProjectReference Include=...>` z 23 projektów produktowych (`src/**`, `eng/Tools/ApiChief`), bo `dotnet list reference` nie uruchamia się lokalnie (`global.json` pinuje SDK `12.0.100-alpha.1.26571.102`; zainstalowane max `10.0.303`, błąd `The required .NET SDK wasn't found`). Wynik: `project-references.csv` (29 referencji, 0 nierozwiązanych). | **wysoka** (fakt MSBuild) | To zależność kompilacyjna na poziomie assembly; nie da się z niej rozdzielić runtime vs type (normalny ref = runtime+compile, analizator/`ReferenceOutputAssembly=false` = build). Widzi tylko moduły-projekty — capability `query`/`update`/`change-tracking`/`model-building`/`migrations`/`scaffolding`/`storage-types` są folderami wewnątrz projektów, więc w grafie projektowym nie istnieją jako węzły.                                                                                                                                                                                                                                                                |
| C# (graf plików → capability) | **4 — fallback**  | Skrypt `.work/extract-csharp-graph.mjs`: `using` (jawne, `static`, aliasy), zadeklarowane `namespace`, nazwy typów top-level, projektowe `<Using Include>`; mapowanie namespace→folder i osiągalność przez runtime-graf projektów; komentarze/stringi usunięte; pliki testowe/generated wyłączone. Wynik: `edges-csharp.csv` (13 442 krawędzie `runtime`).                    | **niska**                 | Brak semantyki Roslyn: `global using` (MSBuild `<Using>` 843 Items) dopasowane tylko po nazwie typu (pomija rozszerzenia/metody rozszerzające); aliasy/`using static` (43/45) rozwiązywane heurystycznie po prefiksie; `partial` (indeks pierwszego pliku w folderze); DI/reflection; source generators/T4; `#if`; pliki linkowane (`src/Shared/*.cs`, `src/ef` linkuje pliki z `EFCore.Design`/`Relational`) mają właściciela wg ścieżki fizycznej; kolizje namespace między projektami; 1 000 z 2 925 jawnych `using` nierozwiązanych (głównie `System.*`, pakiety zewnętrzne i namespace wygenerowanych `*.Designer.cs`, np. `*.Cosmos.Internal`, `*.SqlServer.Internal`). |
| F#                            | brak grafu        | 2 pliki `.fs` tylko w `test/EFCore.FSharp.FunctionalTests` (testy wyłączone)                                                                                                                                                                                                                                                                                                  | —                         | brak kodu produktowego F#                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| VB.NET                        | brak grafu        | 3 pliki `.vb` tylko w `test/EFCore.VisualBasic.FunctionalTests` (testy wyłączone)                                                                                                                                                                                                                                                                                             | —                         | brak kodu produktowego VB                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| YAML/TS/PowerShell/inne       | brak grafu        | tooling `.github/`, `eng/harness-evaluation` (50 `.cs` fixtures wyłączonych), skrypty `.psm1` w `EFCore.Tools`                                                                                                                                                                                                                                                                | —                         | brak grafu C# poza produktem                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**Poziom 1 (repo):** brak własnych reguł granic/grafu — `git grep` po `NDepend|dependency-cruiser|deptree|ProjectGraph|MSBuild.*graph|CircularDependency|layer.*validation` w `eng/**`, `.github/workflows/**`, `*.props`, `*.targets`, `tools/**` trafił tylko w dokumenty/evalki harness-evaluation i workflow docs; `Directory.Build.targets` jedynie aktualizuje metadane `PackageVersion` istniejących `ProjectReference`, nie wymusza granic.

**Poziom 3 (dedykowane narzędzia):** `dotnet-deptree` / NDepend nie są zainstalowane; nie instalowano (rekomendacja w Unknowns).

**Pokrycie plików:** 5 995 śledzonych `.cs`; w grafie produktu 2 884 pliki surowe (`src/**` + `eng/Tools/ApiChief`) → po wyłączeniu 21 wygenerowanych w zakresie (`Properties/*.Designer.cs`, T4 `CSharpDbContextGenerator.cs`, `CSharpEntityTypeGenerator.cs`, `BundleProgramGenerator.cs`, `BundleProjectGenerator.cs`) zostało **2 863 zeskanowanych plików**. Wyłączone: 2 942 `.cs` w `test/`, 119 w `benchmark/`, 50 fixture'ów `eng/harness-evaluation/`, 5 plików `.fs/.vb` (testy), `eng/common` (vendored). `graph-metrics` raportuje **Unmapped: 0** (wszystkie pliki w grafie dopasowane do `capabilities.tsv`; capability `platform` i `docs` nie mają kodu produktowego w tym grafie).

## Capability graph

`graph-metrics.mjs edges-csharp.csv --modules capabilities.tsv --kind runtime --unmapped group`:
**16 węzłów, 106 krawędzi runtime** (z 13 442 krawędzi plikowych po zwinięciu), **0 plików unmapped**. Węzeł `analyzers-apicompat` jest izolowany w grafie runtime (0/0 — zależność wyłącznie build-time, patrz Mechanical signals); `platform`/`docs` nie występują.

| Capability          |  Ca |  Ce | Instability |
| ------------------- | --: | --: | ----------: |
| model-building      |  13 |  10 |        0.43 |
| storage-types       |  12 |  11 |        0.48 |
| query               |  11 |  11 |        0.50 |
| shared              |  13 |   7 |        0.35 |
| update              |  10 |   9 |        0.47 |
| design-tools        |   5 |  10 |        0.67 |
| migrations          |   7 |   7 |        0.50 |
| sqlite              |   7 |   7 |        0.50 |
| change-tracking     |   8 |   5 |        0.38 |
| sqlserver           |   7 |   6 |        0.46 |
| scaffolding         |   2 |  10 |        0.83 |
| cosmos              |   4 |   5 |        0.56 |
| inmemory            |   2 |   5 |        0.71 |
| sqlite-adonet       |   5 |   0 |        0.00 |
| proxies             |   0 |   3 |        1.00 |
| analyzers-apicompat |   0 |   0 |           – |

Najsilniejsze pary capability (krawędzie plikowe / liczba plików źródłowych):

| from → to                        | krawędzie | pliki źródłowe |
| -------------------------------- | --------: | -------------: |
| model-building → shared          |       779 |            363 |
| query → shared                   |       611 |            225 |
| shared → model-building          |       537 |            126 |
| query → model-building           |       351 |            124 |
| query → storage-types            |       330 |            177 |
| change-tracking → model-building |       237 |             85 |
| storage-types → shared           |       224 |            125 |
| design-tools → model-building    |       218 |             18 |
| update → model-building          |       201 |             65 |
| migrations → model-building      |       159 |             34 |
| model-building → storage-types   |       142 |             95 |
| change-tracking → shared         |       134 |             51 |
| migrations → shared              |       133 |             35 |
| sqlserver → model-building       |       132 |             19 |
| shared → query                   |       118 |             20 |

Mermaid (wygenerowany przez `--emit mermaid`, 16 węzłów; `n0` = `analyzers-apicompat` izolowany):

```mermaid
graph TB
  n0["analyzers-apicompat"]
  n1["shared"]
  n2["change-tracking"]
  n3["design-tools"]
  n4["model-building"]
  n5["storage-types"]
  n6["cosmos"]
  n7["query"]
  n8["update"]
  n9["migrations"]
  n10["scaffolding"]
  n11["inmemory"]
  n12["proxies"]
  n13["sqlserver"]
  n14["sqlite"]
  n15["sqlite-adonet"]
  n1 --> n2
  n1 --> n5
  n1 --> n4
  n1 --> n8
  n1 --> n9
  n1 --> n7
  n1 --> n3
  n2 --> n1
  n2 --> n4
  n2 --> n8
  n2 --> n7
  n2 --> n5
  n3 --> n4
  n3 --> n1
  n3 --> n9
  n3 --> n7
  n3 --> n10
  n3 --> n5
  n3 --> n8
  n3 --> n13
  n3 --> n14
  n3 --> n2
  n4 --> n1
  n4 --> n8
  n4 --> n6
  n4 --> n2
  n4 --> n7
  n4 --> n5
  n4 --> n9
  n4 --> n13
  n4 --> n14
  n4 --> n3
  n5 --> n4
  n5 --> n1
  n5 --> n6
  n5 --> n8
  n5 --> n2
  n5 --> n11
  n5 --> n7
  n5 --> n9
  n5 --> n13
  n5 --> n15
  n5 --> n14
  n6 --> n4
  n6 --> n5
  n6 --> n1
  n6 --> n7
  n6 --> n8
  n7 --> n1
  n7 --> n4
  n7 --> n5
  n7 --> n6
  n7 --> n2
  n7 --> n3
  n7 --> n10
  n7 --> n11
  n7 --> n13
  n7 --> n14
  n7 --> n15
  n8 --> n6
  n8 --> n4
  n8 --> n2
  n8 --> n5
  n8 --> n7
  n8 --> n1
  n8 --> n13
  n8 --> n14
  n8 --> n15
  n9 --> n1
  n9 --> n4
  n9 --> n3
  n9 --> n5
  n9 --> n8
  n9 --> n13
  n9 --> n14
  n10 --> n3
  n10 --> n4
  n10 --> n1
  n10 --> n2
  n10 --> n7
  n10 --> n9
  n10 --> n5
  n10 --> n13
  n10 --> n14
  n10 --> n15
  n11 --> n1
  n11 --> n5
  n11 --> n4
  n11 --> n7
  n11 --> n8
  n12 --> n1
  n12 --> n4
  n12 --> n2
  n13 --> n1
  n13 --> n7
  n13 --> n5
  n13 --> n4
  n13 --> n9
  n13 --> n8
  n14 --> n1
  n14 --> n4
  n14 --> n9
  n14 --> n5
  n14 --> n7
  n14 --> n8
  n14 --> n15
```

## Blast radius per capability

Dotyczy możliwości o krytyczności `high` (11). Liczby przy capability = krawędzie plikowe w danym kierunku (z `edges-analysis.txt`); „kontrakty” = pliki docelowe z największą liczbą plików importujących (to samo założenie reprezentanta folderu, patrz Graph sources).

| Capability                            | Kto zależy (incoming, top)                                                                                                                                                               | Od czego zależy (outgoing, top)                                                                                                                                        |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| query (Ca 11, Ce 11, I 0.50)          | shared 118, sqlserver 43, cosmos 35, update 27, model-building 22, sqlite 21, design-tools 18, storage-types 11, change-tracking 9, scaffolding 5, inmemory 5                            | shared 611, model-building 351, storage-types 330, sqlserver 68, sqlite 47, change-tracking 22, cosmos 16, design-tools 16, scaffolding 4, inmemory 4, sqlite-adonet 4 |
| update (Ca 10, Ce 9, I 0.47)          | model-building 49, change-tracking 35, shared 34, storage-types 31, migrations 15, sqlserver 7, sqlite 4, cosmos 2, inmemory 2, design-tools 2                                           | model-building 201, shared 81, storage-types 57, change-tracking 46, query 27, sqlite-adonet 2, cosmos 1, sqlserver 1, sqlite 1                                        |
| change-tracking (Ca 8, Ce 5, I 0.38)  | model-building 91, shared 89, update 46, storage-types 36, query 22, scaffolding 2, design-tools 2, proxies 1                                                                            | model-building 237, shared 134, update 35, storage-types 20, query 9                                                                                                   |
| model-building (Ca 13, Ce 10, I 0.43) | shared 537, query 351, change-tracking 237, design-tools 218, update 201, migrations 159, sqlserver 132, storage-types 98, cosmos 84, scaffolding 71, sqlite 63, proxies 43, inmemory 14 | shared 779, storage-types 142, change-tracking 91, update 49, query 22, sqlserver 5, cosmos 4, migrations 4, sqlite 1, design-tools 1                                  |
| migrations (Ca 7, Ce 7, I 0.50)       | shared 36, design-tools 35, storage-types 12, sqlserver 6, sqlite 5, scaffolding 4, model-building 4                                                                                     | model-building 159, shared 133, storage-types 48, design-tools 25, update 15, sqlserver 3, sqlite 2                                                                    |
| design-tools (Ca 5, Ce 10, I 0.67)    | scaffolding 46, migrations 25, query 16, shared 3, model-building 1                                                                                                                      | model-building 218, shared 106, scaffolding 42, migrations 35, storage-types 33, query 18, sqlserver 9, update 2, sqlite 2, change-tracking 2                          |
| storage-types (Ca 12, Ce 11, I 0.48)  | query 330, model-building 142, shared 105, update 57, migrations 48, design-tools 33, sqlserver 32, change-tracking 20, cosmos 18, sqlite 15, inmemory 9, scaffolding 6                  | shared 224, model-building 98, change-tracking 36, update 31, migrations 12, query 11, cosmos 10, sqlserver 6, sqlite-adonet 4, sqlite 4, inmemory 2                   |
| sqlserver (Ca 7, Ce 6, I 0.46)        | query 68, design-tools 9, scaffolding 8, storage-types 6, model-building 5, migrations 3, update 1                                                                                       | model-building 132, shared 69, query 43, storage-types 32, update 7, migrations 6                                                                                      |
| sqlite (Ca 7, Ce 7, I 0.50)           | query 47, scaffolding 6, storage-types 4, design-tools 2, migrations 2, model-building 1, update 1                                                                                       | model-building 63, shared 42, query 21, storage-types 15, migrations 5, update 4, sqlite-adonet 2                                                                      |
| sqlite-adonet (Ca 5, Ce 0, I 0)       | query 4, storage-types 4, scaffolding 3, sqlite 2, update 2                                                                                                                              | brak (leaf)                                                                                                                                                            |
| cosmos (Ca 4, Ce 5, I 0.56)           | query 16, storage-types 10, model-building 4, update 1                                                                                                                                   | model-building 84, shared 40, query 35, storage-types 18, update 2                                                                                                     |

Kontrakty najczęściej importowane z każdej możliwości:

| Capability      | Plik (liczba plików importujących)                                                                                                                                                                                                                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| model-building  | `src/EFCore/Metadata/Internal/ClrAccessorFactory.cs` (252), `src/EFCore/Metadata/IProperty.cs` (223), `src/EFCore/Metadata/IEntityType.cs` (210), `src/EFCore/Metadata/ConfigurationSource.cs` (180), `src/EFCore/Metadata/IModel.cs` (154)                                                                                                                                |
| query           | `src/EFCore.Relational/Query/SqlExpressions/AggregateFunctionExpression.cs` (169), `src/EFCore/Query/ExpressionPrinter.cs` (118), `src/EFCore.Relational/Query/ISqlExpressionFactory.cs` (93), `src/EFCore/Query/QueryCompilationContext.cs` (58), `src/EFCore.Relational/Query/IMethodCallTranslator.cs` (54)                                                             |
| storage-types   | `src/EFCore.Relational/Storage/RelationalTypeMapping.cs` (146), `src/EFCore/Storage/Json/IJsonValueReaderWriterSource.cs` (102), `src/EFCore/Storage/ValueConversion/ValueConverter.cs` (92), `src/EFCore.Relational/Storage/IRelationalTypeMappingSource.cs` (76), `src/EFCore/Storage/CoreTypeMapping.cs` (62)                                                           |
| change-tracking | `src/EFCore.Abstractions/ChangeTracking/Internal/ObservableBackedBindingList.cs` (93), `src/EFCore/ChangeTracking/Internal/ArrayPropertyValues.cs` (92), `src/EFCore/ChangeTracking/ValueComparer.cs` (84), `src/EFCore/ChangeTracking/EntityEntry.cs` (57), `src/EFCore/ChangeTracking/IPrincipalKeyValueFactory.cs` (17)                                                 |
| update          | `src/EFCore/Update/IUpdateEntry.cs` (70), `src/EFCore/ValueGeneration/ValueGenerator.cs` (38), `src/EFCore.Relational/Update/IReadOnlyModificationCommand.cs` (27), `src/EFCore/ValueGeneration/ValueGeneratorFactory.cs` (18), `src/EFCore/Update/Internal/InternalUpdateEntryExtensions.cs` (10)                                                                         |
| migrations      | `src/EFCore.Relational/Migrations/Operations/MigrationOperation.cs` (17), `src/EFCore.Relational/Migrations/IMigrator.cs` (13), `src/EFCore.Relational/Migrations/ReferentialAction.cs` (12), `src/EFCore.Relational/Migrations/Migration.cs` (11), `src/EFCore.Relational/Migrations/IHistoryRepository.cs` (9)                                                           |
| design-tools    | `src/EFCore/Design/Internal/CSharpRuntimeAnnotationCodeGenerator.cs` (29), `src/ef/CommandLineUtils/CommandArgument.cs` (25), `src/EFCore.Relational/Design/Internal/RelationalCSharpRuntimeAnnotationCodeGenerator.cs` (21), `src/EFCore/Design/MethodCallCodeFragment.cs` (18), `src/EFCore.Design/Design/Internal/AppServiceProviderFactory.cs` (16)                    |
| sqlserver       | `src/EFCore.SqlServer/Statics.cs` (24), `src/EFCore.SqlServer/Infrastructure/Internal/ISqlServerSingletonOptions.cs` (21), `src/EFCore.SqlServer/Extensions/SqlServerDbFunctionsExtensions.cs` (12), `src/EFCore.SqlServer/Extensions/FullTextSearchResult.cs` (8), `src/EFCore.SqlServer/FullTextChangeTracking.cs` (7)                                                   |
| sqlite          | `src/EFCore.Sqlite.Core/Statics.cs` (31), `src/EFCore.Sqlite.Core/Extensions/Internal/SqliteLoggerExtensions.cs` (12), `src/EFCore.Sqlite.NTS/Statics.cs` (11), `src/EFCore.Sqlite.Core/Infrastructure/Internal/SqliteModelValidator.cs` (7), `src/EFCore.Sqlite.Core/Infrastructure/SqliteDbContextOptionsBuilder.cs` (5)                                                 |
| sqlite-adonet   | `src/Microsoft.Data.Sqlite.Core/Extensions/TypeExtensions.cs` (19), `src/Microsoft.Data.Sqlite.Core/Extensions/SQLitePCLExtensions.cs` (17), `src/Microsoft.Data.Sqlite.Core/Extensions/SqliteConnectionExtensions.cs` (7), `src/Microsoft.Data.Sqlite.Core/SqliteBlob.cs` (7), `src/Microsoft.Data.Sqlite.Core/Utilities/IsBusyHelper.cs` (4)                             |
| cosmos          | `src/EFCore.Cosmos/Infrastructure/Internal/CosmosDbOptionExtension.cs` (9), `src/EFCore.Cosmos/Extensions/Internal/CosmosPropertyExtensions.cs` (8), `src/EFCore.Cosmos/Extensions/Internal/CosmosExpressionExtensions.cs` (7), `src/EFCore.Cosmos/Infrastructure/CosmosDbContextOptionsBuilder.cs` (4), `src/EFCore.Cosmos/Extensions/CosmosDbFunctionsExtensions.cs` (4) |

Uwaga interpretacyjna (`inference`): krawędzie `query → sqlserver/sqlite/cosmos/sqlite-adonet`, `storage-types → sqlserver/sqlite/cosmos/sqlite-adonet`, `update → provider`, `migrations → sqlserver/sqlite`, `scaffolding → sqlserver/sqlite/sqlite-adonet` pochodzą z providerowych plików leżących w folderach globów feature (`src/**/Query/**`, `Storage/**`, `Update/**`, `Migrations/**`, `Scaffolding/**`) — to wewnątrzprojektowe zależności kodu providera od powierzchni providera, nie zależności między providerami (brak krawędzi sqlserver↔sqlite↔cosmos↔inmemory).

## Cycles

- **Runtime, poziom capability:** dokładnie **1 cykl** (SCC z 13 capability): `change-tracking, cosmos, design-tools, inmemory, migrations, model-building, query, scaffolding, shared, sqlite, sqlserver, storage-types, update`. Poza SCC: `proxies` (entry, Ce 3), `sqlite-adonet` (leaf, Ca 5), `analyzers-apicompat` (izolowany). 39 par odwrotnych między capability (np. `model-building ↔ shared` 779/537, `query ↔ shared` 611/118).
- **Najmniejszy realny runtime loop (2 pliki):** `src/EFCore/DbContext.cs` (shared) ↔ `src/EFCore/ChangeTracking/ChangeTracker.cs` (change-tracking). Potwierdzenie z `git grep`: `DbContext.cs:60` pole `private ChangeTracker? _changeTracker;`, `DbContext.cs:158` właściwość `public virtual ChangeTracker ChangeTracker`, `ChangeTracker.cs:33` konstruktor przyjmuje `DbContext context` — realne sprzężenie obiektowe w runtime (`evidence`).
- Pozostałe 5 z 6 międzymożliwościowych pętli 2-plikowych (47 wszystkich 2-plikowych pętli): `EntityEntry.cs ↔ DbContext.cs`, `LocalView.cs ↔ DbSet.cs` (change-tracking ↔ shared), `TransactionsDatabaseFacadeExtensions.cs ↔ ITransactionEnlistmentManager.cs` (shared ↔ storage-types), `RelationalOptionsExtension.cs ↔ HistoryRepository.cs` (shared ↔ migrations), `IPropertyBase.cs ↔ IUpdateEntry.cs` (model-building ↔ update).
- Pełny obraz plikowy: **47 pętli 2-plikowych** (41 w obrębie jednej capability, 6 międzymożliwościowych), **31 SCC > 1 plik**, największe SCC **51 plików**. Wiele par 2-plikowych to sprzężenie `IConvention*Builder ↔ IConvention*` (np. `IConventionCheckConstraintBuilder.cs ↔ IConventionCheckConstraint.cs`) — w praktyce wyłącznie typowe/sygnaturowe (`inference`, zob. false-signal rule 9 i Mechanical signals).
- **Type-only i build:** graf projektowy (wszystkie 29 referencji) ma **0 cykli**; build-only (14 referencji) **0 cykli**; type-only nie da się wydzielić z ekstraktora C# → Mechanical signals.

## Broken boundaries

Warstwy inferowane (`inference`):

- **Poziom assembly (z `project-references.csv`, fakt):** `EFCore.Abstractions ← EFCore ← EFCore.Relational ← {SqlServer, Sqlite.Core, Cosmos, InMemory} ← EFCore.Design`; `Microsoft.Data.Sqlite.Core ← Microsoft.Data.Sqlite / EFCore.Sqlite.Core`; `EFCore.Analyzers` tylko build (analyzer) z 11 projektów. Projektowy graf runtime i build są **acykliczne** — warstwowanie assembly jest czyste.
- **Poziom capability (wnioskowane z folderów i nazw):** fundament (`shared`, `sqlite-adonet`, `analyzers-apicompat`) → `model-building` → `storage-types` → `query`/`update`/`change-tracking` → `migrations` → powierzchnie providerów → `scaffolding`/`design-tools` jako wejścia design-time.

Krawędzie wbrew tej warstwie (`runtime`, z `edges-analysis.txt`):

1. **`shared` (fundament) → feature:** `shared → model-building` 537 (126 plików), `shared → query` 118, `shared → storage-types` 105, `shared → change-tracking` 89, `shared → migrations` 36, `shared → update` 34, `shared → design-tools` 3. `DbContext`/`DbContextOptions`/`DbContextDependencies`/`DbLoggerCategory` w rdzeniu importują kontrakty pipeline'ów i design-time. To celowe sprzężenie monolitycznego assembly `EFCore`, ale odwraca czystą warstwę fundamentu (`inference`).
2. **Cięcie capability ≠ cięcie projektu (provider w feature):** `query → sqlserver` 68 (44 plików), `query → sqlite` 47 (33), `query → cosmos` 16 (12), `query → sqlite-adonet` 4; `storage-types → cosmos` 10, `sqlserver` 6, `sqlite` 4, `sqlite-adonet` 4, `inmemory` 2; `update → sqlite-adonet` 2, `cosmos` 1, `sqlserver` 1, `sqlite` 1; `migrations → sqlserver` 3, `sqlite` 2; `scaffolding → sqlserver` 8, `sqlite` 6, `sqlite-adonet` 3; `design-tools → sqlserver` 9, `sqlite` 2. Wewnątrz assembly oznacza to, że folder „feature” zawiera kod providera zależny od powierzchni providera; kierunek odwrotny do „feature → provider” (`inference`). Brak zależności między różnymi providerami.
3. **`migrations ↔ design-tools` i `design-tools ↔ scaffolding`:** `migrations → design-tools` 25, `design-tools → migrations` 35, `design-tools → scaffolding` 42, `scaffolding → design-tools` 46, `scaffolding → migrations` 4. `scaffolding` ma najwyższą niestabilność (0.83) przy Ca 2 (zależą od niego tylko design-tools 42 i query 4), a zależy od 10 capability — prawie od wszystkiego, od nikogo poza design-time nieużywany.
4. **`model-building → migrations` (4 pliki)** i **`model-building → design-tools` (1)** — drobne inwersje z warstwy metadanych do migracji/design-time.
5. **Granice czyste:** `sqlite-adonet` jest liściem (Ce 0; używany tylko z kodu providera SQLite: query 4, storage-types 4, scaffolding 3, sqlite 2, update 2) i nie zależy od EF Core; `analyzers-apicompat` jest runtime-izolowany (0/0), a jego jedyne wejścia to 6 krawędzi build (11 referencji analizatora z 6 capability).

## Test risks

- **Jeden 13-węzłowy SCC capability** oznacza, że `query`, `model-building`, `storage-types`, `update`, `change-tracking`, `migrations`, `design-tools`, providery nie dają się testować w izolacji bez atrap/DI; testy jednostkowe tych obszarów będą wymagały mocków wielu kontraktów albo testów integracyjnych (`inference` z gęstości grafu: `model-building` Ca 13, `storage-types` Ca 12, `query` Ca 11, `update` Ca 10).
- **Provider tests pociągają rdzeń i cechy:** kod query/storage/update/migrations/scaffolding providera siedzi w capability feature, więc test providera obciąża jednocześnie `shared`, `model-building`, `storage-types`, `query`, `update`; trudno odciąć `sqlserver`/`sqlite`/`cosmos` od reszty (np. `query → sqlserver` 44 pliki, `storage-types → sqlserver` 6).
- **Wysokie Ca + niskie I = kontrakty trudne do stubowania:** `shared` (13/7, I 0.35), `change-tracking` (8/5, 0.38), `model-building` (13/10, 0.43); zmiana sygnatury w `Metadata/IProperty.cs`, `IEntityType.cs`, `IModel.cs`, `DbContext.cs` promieniuje na większość testów.
- **Możliwości łatwiejsze do izolacji:** `sqlite-adonet` (leaf, Ce 0) — samodzielny test ADO.NET; `analyzers-apicompat` (runtime 0/0, build-only) — testy analizatorów/ApiChief bez runtime EF Core; `proxies` (entry, Ca 0, Ce 3) — opt-in dodatek.
- **Design-time/scaffolding:** `design-tools` (Ca 5, Ce 10, I 0.67) i `scaffolding` (Ca 2, Ce 10, I 0.83) ciągną providerów (`design-tools → sqlserver` 9, `sqlite` 2) i `migrations` — testy wymagają integracji design-time; `sqlserver`/`cosmos` wymagają zewnętrznych usług (poza grafem, `unknown`).
- Zastrzeżenie: **testy są wyłączone z grafu** (2 942 pliki `.cs` w `test/`, 31 projektów testowych wg skanu) — to ryzyka z topologii kodu produktowego, nie z grafu zależności testów (`inference`).

## Centres and thin entry points

- **Centrum (wysokie Ca, niskie I):** `shared` (Ca 13, Ce 7, I 0.35), `change-tracking` (8/5, 0.38), `model-building` (13/10, 0.43), `storage-types` (12/11, 0.48), `update` (10/9, 0.47), `query` (11/11, 0.50). Najczęściej importowane pliki: `src/EFCore/Metadata/Internal/ClrAccessorFactory.cs` (252), `src/EFCore/Metadata/IProperty.cs` (223), `src/EFCore/DbContext.cs` (220), `src/EFCore/Metadata/IEntityType.cs` (210), `src/EFCore/DbLoggerCategory.cs` (209), `src/EFCore/Diagnostics/IDiagnosticsLogger.cs` (199), `src/EFCore/Metadata/ConfigurationSource.cs` (180), `src/EFCore/Extensions/Internal/DbContextExtensions.cs` (173), `src/EFCore/Internal/DbContextDependencies.cs` (173), `src/EFCore.Relational/Query/SqlExpressions/AggregateFunctionExpression.cs` (169), `src/EFCore/Metadata/IModel.cs` (154), `src/EFCore.Relational/Storage/RelationalTypeMapping.cs` (146).
- **Największy fan-out (pliki kompozycji/DI):** `src/EFCore.Relational/Infrastructure/EntityFrameworkRelationalServicesBuilder.cs` (134), `src/EFCore/Infrastructure/EntityFrameworkServicesBuilder.cs` (95), `src/EFCore.Relational/Migrations/Internal/MigrationsModelDiffer.cs` (76), `src/EFCore.Relational/Design/Internal/RelationalCSharpRuntimeAnnotationCodeGenerator.cs` (75), `src/EFCore/Metadata/Internal/EntityType.cs` (64), `src/EFCore.Design/Design/DesignTimeServiceCollectionExtensions.cs` (55), `src/EFCore.SqlServer/Migrations/SqlServerMigrationsSqlGenerator.cs` (55). Rejestratory DI mają wysoki fan-out i zerowy/mały fan-in — to punkty kompozycji, nie kontrakty rdzenia.
- **Entry candidates (graf capability):** tylko `proxies` (Ca 0, Ce 3: model-building 43, shared 41, change-tracking 1) — cienki, opcjonalny punkt wejścia. `sqlite-adonet` to **liść** (Ce 0, Ca 5), nie entry point. `analyzers-apicompat` izolowany runtime (build-only).
- **Entry candidates na poziomie plików** (in-degree 0 i out-degree ≥ 4 w grafie reprezentantów folderów): 598 plików; czołówka to orchestratory, nie „cienkie delegatory”: `MigrationsModelDiffer.cs` (out 76), `DesignTimeServiceCollectionExtensions.cs` (55), `SqlServerServiceCollectionExtensions.cs` (54), `CSharpRuntimeModelCodeGenerator.cs` (51), `ScaffoldingModelExtensions.cs` (49), `CosmosQueryableMethodTranslatingExpressionVisitor.cs` (48), `Migrator.cs` (45), `SelectExpression.cs` (45). Zastrzeżenie (`inference`): ekstrakcja celuje w reprezentanta folderu/plik deklarujący typ, więc in-degree 0 nie dowodzi braku konsumentów (np. `MigrationsModelDiffer` jest typem używanym przez design-tools wg ścieżki, a mimo to ma in-degree 0 w tym grafie) — to słaby sygnał, nie ranking.
- **False-signal rule 2 (config-as-code):** projektowe `<Using Include>` (843 elementy w plikach projektów; po rozwiązaniu 18–22 namespace'ów na projekt w `EFCore`/`Relational`/providerach) dają fan-in „z konfiguracji” — **nie** zamieniono ich na krawędzie (użyte tylko do dopasowania symboli); referencja `EFCore.Analyzers` z 11 projektów to fan-in build-time guard (rule 1/2 — mechanical, nie ryzyko architektoniczne); pliki `*.baseline.json` są szumem wg kontraktu.

## Mechanical signals

- **Referencje projektów:** 23 projekty produktowe, 29 `<ProjectReference>`: **15 runtime, 14 build, 0 unresolved, 0 cykli**. Build: 11 × `→ EFCore.Analyzers` (EFCore, EFCore.Relational, EFCore.Cosmos, EFCore.InMemory, EFCore.Proxies, EFCore.SqlServer, EFCore.SqlServer.NTS, EFCore.SqlServer.HierarchyId, EFCore.Sqlite.Core, EFCore.Sqlite.NTS, EFCore.Sqlite) → 6 capability → `analyzers-apicompat`; 3 × `→ src/ef/ef.csproj` z `ReferenceOutputAssembly="false"` (EFCore.Tasks, EFCore.Tools, dotnet-ef) → po zwinięciu design-tools→design-tools (self, 0 krawędzi cross). `graph-metrics --kind build`: 8 węzłów, 6 krawędzi, 0 cykli (Ca `analyzers-apicompat` = 6). `--kind runtime` na projekcie: 8 węzłów, 7 krawędzi, 0 cykli (shared Ca 6, sqlite Ce 2, sqlite-adonet Ca 1).
- **Uzasadnienie `kind` dla C#:** normalny `ProjectReference` = zależność kompilacyjna **i** runtime (assembly musi być obecne/ładowalne w runtime; C# nie ma osobnego importu runtime) → `runtime`; odwołanie analizatora / `ReferenceOutputAssembly=false` → `build`. Krawędzie plikowe z `using`/symboli są z natury kompilacyjne (directive `using` nie emituje kodu), ale przy braku semantyki nie da się rozdzielić type-only od użycia w kodzie, więc wszystkie 13 442 są `runtime` (false-signal rule 9 nierozdzielone; przykład: `IPropertyBase ↔ IUpdateEntry` to pętla wyłącznie w sygnaturach interfejsów — `git grep` potwierdza wyłącznie wystąpienia w sygnaturach `IComparer<IUpdateEntry>` / `object? GetCurrentValue(IPropertyBase ...)`).
- **Wolumeny ekstraktora plikowego:** 13 442 krawędzie = 2 247 z jawnych `using` + 11 195 z dopasowania symboli (top-level typy + `<Using>`); 2 925 jawnych `using` (1 925 rozwiązanych do 112 zadeklarowanych namespace'ów, 1 000 nierozwiązanych); 2 732 nazwy typów top-level; 547 plików bez krawędzi wychodzących; 2 305 plików z out-edges, 1 410 z in-edges, 2 655 węzłów plikowych; 47 pętli 2-plikowych, 31 SCC > 1 (największe 51), 598 entry candidates (in-degree 0, out ≥ 4).
- **Szum wyłączony:** 21 wygenerowanych plików `.cs` w `src/`/`ApiChief` (Designer.cs, T4 outputy), wszystkie `test/**` (2 942 `.cs`), `benchmark/**` (119), `eng/harness-evaluation` fixtury (50), `eng/common` (vendored), 5 `.fs/.vb` testów. `platform`/`docs` bez kodu produktowego w grafie.
- **Build/type cycles:** 0 cykli na grafie projektowym (wszystkie 29 referencji) i 0 na build-only; cykli type-only nie zmierzono (brak semantyki).
- **Uwaga toolchain:** `dotnet --version` / `dotnet list reference` nie działa w tym repo z powodu `global.json` (SDK 12 alpha; na maszynie max 10.0.303) — dlatego `ProjectReference` czytane bezpośrednio z plików `.csproj` (to samo źródło MSBuild).

## Unknowns

- **DI i kompozycja runtime (`unknown`):** pliki `EntityFrameworkServicesBuilder.cs` (fan-out 95), `EntityFrameworkRelationalServicesBuilder.cs` (134), `*ServiceCollectionExtensions.cs` (np. `SqlServerServiceCollectionExtensions.cs` 54, `SqliteServiceCollectionExtensions.cs` 41, `CosmosServiceCollectionExtensions.cs` 40), `DesignTimeServiceCollectionExtensions.cs` (55) rejestrują implementacje przez interfejsy; graf namespace nie pokazuje, która implementacja jest wstrzykiwana w runtime.
- **Reflection / expression trees / compiled delegates (`unknown`):** m.in. `ClrAccessorFactory.cs` (najwyższy fan-in 252) i typy `*Accessor*`/`*Factory*`/convention buildery — rzeczywiste sprzężenie przez refleksję i delegaty kompilowane w runtime nie jest widoczne w `using`.
- **Source generators / T4 / codegen (`unknown`):** `src/EFCore.Tasks` i kod generujący w `EFCore.Design` (np. `Query/Internal/PrecompiledQueryCodeGenerator.cs`, `Scaffolding/Internal/CSharpRuntimeModelCodeGenerator.cs`, szablony `.tt`, linkowane `Compile` w `ef.csproj`) generują kod w czasie build/design-time; wygenerowane pliki są wyłączone, a zależność generator→output nie jest w grafie. Model skompilowany/precompiled queries generowane w projektach konsumentów → poza repo.
- **Namespace/plikowe blind spoty:** 1 000 nierozwiązanych jawnych `using` (m.in. `System.*`, `Microsoft.CodeAnalysis`, `NetTopologySuite`, `Microsoft.Data.SqlClient`, oraz namespace'y wyłącznie z wygenerowanych `*.Designer.cs`: `Microsoft.EntityFrameworkCore.Cosmos.Internal` 34, `Microsoft.EntityFrameworkCore.SqlServer.Internal` 23, `Microsoft.EntityFrameworkCore.Tools.Properties` 41); `using static`/aliasy (45/43) heurystyczne; 9 plików bez namespace (`InternalsVisibleTo.cs`, `TypeForwards.cs`, `AssemblyInfo.cs`) bez krawędzi; 1 plik z wieloma namespace'ami; partial classes reprezentowane pierwszym plikiem; `src/Shared/*.cs` linkowane `<Compile>` do wielu projektów oraz pliki `EFCore.Design`/`EFCore.Relational` linkowane w `src/ef/ef.csproj` mają właściciela wg ścieżki; warunkowa kompilacja `#if` zignorowana; projekty `<Using Include>` bez dopasowania typu (metody rozszerzające) pomijają zależność.
- **Zewnętrzni konsumenci publicznego API (`unknown (external)`):** EF Core i `Microsoft.Data.Sqlite` są publikowanymi pakietami NuGet; zewnętrzni providerzy/aplikacje nie są w repo (false-signal rule 10) — nie wolno im przypisywać kontraktów wewnątrzrepozytoryjnych.
- **Języki bez grafu:** F# (2 pliki) i VB (3 pliki) tylko w testach — brak kodu produktowego do grafu; YAML/PowerShell/TS tooling poza C#.
- **Narzędzia warte instalacji:** `dotnet-deptree` (graf projektów), NDepend (komercyjny; zależności assembly/typ z rozróżnieniem type-only vs runtime), oraz Roslyn (`Microsoft.CodeAnalysis`) / `dotnet` SDK zgodny z `global.json` (12.0.100-alpha) do analizy semantycznej i uruchomienia `dotnet list reference`.
- **Zależności zewnętrzne runtime (`unknown`):** providery wymagają zewnętrznych usług/sterowników (SQL Server, Cosmos DB, pliki/native SQLite) — poza grafem statycznym.

## Polecenia uruchomione

- `git -c core.quotepath=off ls-files` + filtry/`Measure-Object` (liczby plików, `*.csproj/*.fsproj/*.vbproj`, `.cs`, `.fs`, `.vb`, kategorie wykluczone)
- `git -c core.quotepath=off grep` (m.in. `ProjectReference`, `<Using `, `ImplicitUsings`, `global using`, `namespace Microsoft.EntityFrameworkCore.*.Internal`, `ChangeTracker`/`DbContext`, `IUpdateEntry`/`IPropertyBase`, `Microsoft.Data.Sqlite`, szukanie reguł granic `NDepend|...`)
- `Get-Content global.json`, `dotnet --list-sdks`, `dotnet --version`, `dotnet list reference src\EFCore.Sqlite.Core\EFCore.Sqlite.Core.csproj` (błąd SDK), `Get-Content src\ef\ef.csproj`
- `node context/map/.work/extract-csharp-graph.mjs` (→ `project-references.csv`, `edges-csharp.csv`, `graph-extract-stats.json`)
- `node C:\Repositories\own\Warsztatex\.agents\skills\10x-repo-map\scripts\graph-metrics.mjs context/map/.work/edges-csharp.csv --modules context/map/.work/capabilities.tsv --kind runtime --top 30 --unmapped group --format md`
- ten sam `--emit mermaid` (→ `capability-graph.mmd`) oraz `--format json` (→ `metrics-capabilities.json`)
- `node ...\graph-metrics.mjs context/map/.work/project-references.csv --modules context/map/.work/capabilities.tsv --kind runtime|build --top 30 --unmapped group --format md` oraz `--kind all --format json` (→ `metrics-projects.json`)
- `node context/map/.work/analyze-edges.mjs` (→ `edges-analysis.txt`), `node context/map/.work/summarize-caps.mjs` (→ `cap-summary.txt/.json`), `node context/map/.work/cycles-cross.mjs`
- `git -c core.quotepath=off status --porcelain` (kontrola czystości drzewa)
