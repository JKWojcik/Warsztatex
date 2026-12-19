---
artifact: repo-map
generated: 2026-12-18
repo_root: C:\Repositories\external\efcore
history_window: 2025-12-18..HEAD @ e8b2fabdf0 (effective 2025-12-18T11:38:55+01:00 fee6262402 .. 2026-12-18T03:52:29+05:30 e8b2fabdf0, 12 months)
evidence_sources: git + gh (dotnet/efcore)
graph_coverage: C# project graph (level 2, high confidence: 23 product projects, 29 ProjectReferences), C# file-level using/namespace graph folded to capabilities (level 4 fallback, low confidence); F#/VB test-only (no product code, no graph)
evidence: context/map/evidence/
---

# Mapa repozytorium: dotnet/efcore

## TL;DR

EF Core to silnik ORM dla .NET: tłumaczenie LINQ na SQL/JSON, śledzenie zmian i zapis, budowa i walidacja modelu, migracje, reverse engineering i CLI `dotnet-ef`, plus providery SQL Server, SQLite (z samodzielnym ADO.NET `Microsoft.Data.Sqlite`), Azure Cosmos DB i InMemory — 15 możliwości biznesowych rozłożonych na 57 modułów (projektów). W 12-miesięcznym oknie (2025-12-18..`e8b2fabdf0`) jest **927 policzonych commitów i 7222 zmiany**: po wykluczeniu 677 commitów botów, 8 commitów masowych (4411 wpisów) i szumu (1150 wpisów: baseline'y API, wygenerowane pliki) — 217 commitów (23,4%) autorstwa agenta `Copilot` liczę jako aktywność, nie ludzi. Środek ciężkości to **`query`** — 2639 zmian / 36,5% i 380 commitów / 41%: najwyższa presja poprawek (29,5% fix-like, 9 klastrów drugich podejść, revert w Q4), 94 otwarte zgłoszenia (3 z 5 otwartych `regression`), jednocześnie węzeł 13-możliwościowego cyklu runtime (Ca 11 / Ce 11) — to jedyna strefa ryzyka według progu krytyczność × buzz. Drugi pod względem aktywności jest **`model-building`** (702 zmiany, 9,7%; 21 otwartych zgłoszeń; najwyższy fan-in: Ca 13) — blisko progu strefy ryzyka, więc trafia na listę _watch_. Sporo „gorąca" w surowych danych to szum mechaniczny: generowane baseline'y `*.baseline.json` i snapshoty scaffolding (wycięte jako szum), masowe commity porządkowe, boty zależności oraz proza skilli agentowych i ewaluacji AI harness (bucket `platform`). Odpowiedź na pytanie „gdzie boli": w pipeline zapytań (rdzeń tłumaczenia i shapera, testy parity providerów, fala JSON/complex types, precompiled queries).

Graf możliwości (wygenerowany przez `graph-metrics.mjs` z `evidence/3-structure.md`, 16 węzłów / 106 krawędzi runtime; `n0` = `analyzers-apicompat` izolowany w runtime):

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

## Teren

15 możliwości biznesowych + 3 buckety. Buzz liczony per rodzina sygnałów _względem pozostałych możliwości_ (wysoki / średni / niski): **zmiana** (aktywność i trend, history), **presja poprawek** (udział fix-like po odjęciu spilloveru + reverty, history), **tarcie** (otwarte zgłoszenia/regresje, klastry drugich podejść, reverty, review, discussion), **uwaga** (proza/artefakty planowania, discussion), **zasięg** (blast radius runtime i realne cykle, structure). Progi: zmiana — wysoki = udział ≥30% (tylko `query`), średni = 4–10% zmian lub ≥100 commitów, niski = poniżej; presja poprawek — wysoki = >25% single-capability fixów (`query` ~26%), średni = 12–21%, niski reszta; tarcie — wysoki = `query`, średni = ≥20 otwartych zgłoszeń lub ≥3 klastry + revert, niski reszta; uwaga — brak biznesowego „wysoki" (najwięcej prozy ma platforma), średni = ≥6 zmian prozy lub skill, niski reszta; zasięg — wysoki = Ca ≥8 i cykl SCC, średni = Ca 4–7 / entry, niski reszta. Szczegóły w `evidence/`.

| Możliwość             | Co robi (jedna linia)                                                                                                                                                         | Krytyczność (kryteria)                                                                    | Zmiana                                       | Presja poprawek                                                               | Tarcie                                                              | Uwaga                                                        | Zasięg                                       | Trend                     | Gdzie żyje (wejście / logika)                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `query`               | Tłumaczy LINQ na SQL/JSON, kompiluje/ shape'uje wyniki, Include, split queries, precompiled queries, raw SQL                                                                  | **high** — rdzeń wartości produktu; zależą od niej update i walidacja w runtime           | **wysoka** (2639 zmian, 380 commitów, 36,5%) | **wysoka** (112/380 = 29,5% fix-like; 9 klastrów; revert)                     | **wysokie** (94 otw. zgł., 3 otwarte `regression`, 337 PR)          | średnia (11 zmian prozy + skill `query-pipeline`)            | **wysoki** (Ca 11 / Ce 11, I 0,50, SCC)      | rosnący (Q4: 174 commity) | `src/EFCore/Query`, `src/EFCore.Relational/Query`, providerowe `Query/**`, `test/**/Query/**`; wejście: `ExpressionTreeFuncletizer.cs` → `RelationalQueryableMethodTranslatingExpressionVisitor.cs` → `SelectExpression.cs` |
| `model-building`      | Metadane, konwencje, fluent API, walidacja modelu, model runtime/compiled                                                                                                     | **high** — rdzeń wartości; zależą od metadanych inne capability w runtime                 | średnia (702 zmiany, 107 commitów, 9,7%)     | średnia (30/107 = 28,0%; po odjęciu spilloveru 21/107)                        | średnie (21 otw. zgł., 4 klastry, revert→re-land 1 dzień)           | niska (5 zmian prozy, 3 proza-only)                          | **wysoki** (Ca 13 / Ce 10, I 0,43)           | sezonowy (Q2/Q4)          | `src/**/Metadata/**`, `test/**/ModelBuilding/**`, `test/**/Metadata/**`; `ModelBuilder.cs`, `IEntityType.cs`/`IProperty.cs`/`IModel.cs`, `Internal/EntityType.cs`, `RelationalModel.cs`                                     |
| `storage-types`       | Mapuje typy .NET↔DB (type mapping, konwertory, JSON), wykonuje polecenia, połączenia, transakcje, strategie ponawiania                                                        | **high** — dostęp do danych; runtime foundation dla query/update                          | średnia (573, 81; 7,9%)                      | średnia (18/81 = 22,2%; po spilloverze 10/81)                                 | niskie (0 otw. zgł.; 1 wspólny revert; 38 TODO — 0,57/1000)         | niska (0)                                                    | **wysoki** (Ca 12 / Ce 11, I 0,48, SCC)      | rosnący                   | `src/**/Storage/**`, `test/**/Storage/**`, `test/**/Types/**`; `RelationalTypeMapping.cs`, `ValueConverter.cs`, `SqlServerTypeMappingSource.cs`, `CosmosClientWrapper.cs`                                                   |
| `update`              | Zamienia zmiany encji na INSERT/UPDATE/DELETE, batchuje, liczy concurrency, generuje wartości, ExecuteUpdate/Delete/Merge                                                     | **high** — tworzy/zmienia dane użytkownika; rdzeń wartości                                | średnia (344, 103; 4,8%)                     | średnia (25/103 = 24,3%; po spilloverze 17/103)                               | średnie (8 otw. zgł., 3 klastry, otwarta regresja #38300 212 dni)   | średnia (7 zmian prozy, 6 proza-only)                        | **wysoki** (Ca 10 / Ce 9, I 0,47, SCC)       | sezonowy (Q2/Q4)          | `src/**/Update/**`, `src/**/ValueGeneration/**`, `test/**/{Update,BulkUpdates,GraphUpdates}/**`; `ModificationCommand.cs`, `IUpdateEntry.cs`                                                                                |
| `design-tools`        | `dotnet-ef`, `ef` (PMC), MSBuild tasks, szablony, design-time API (code fragments, runtime annotation codegen)                                                                | **high** — publiczne wejście CLI; przez nią działają migracje i scaffolding               | średnia (301, 108; 4,2%)                     | niska (18/108 = 16,7%, głównie polish CLI/AOT — rule 5)                       | niskie (7 otw. zgł., 1 klaster AOT fork-bomb)                       | średnia (14 zmian prozy, 6 proza-only + skill `tooling`)     | średni (Ca 5 / Ce 10, I 0,67)                | stały                     | `src/dotnet-ef`, `src/ef`, `src/EFCore.Tools`, `src/EFCore.Tasks`, `src/EFCore.Templates`, `src/**/Design/**`, `test/EFCore.Design.Tests`; `RootCommand.cs` → `DbContextOperations.cs`                                      |
| `migrations`          | Model differ, operacje/pliki migracji i snapshoty, Migrator, history repository, bundling                                                                                     | **high** — zmienia schemat/dane użytkownika; ekspozycja CLI                               | średnia (298, 107; 4,1%)                     | średnia (32/107 = 29,9%; po spilloverze 22/107; 1 revert→re-land po ~7 mies.) | średnie (7 otw. zgł., 4 klastry)                                    | średnia (8 zmian prozy, 6 proza-only + skill)                | średni (Ca 7 / Ce 7, I 0,50, SCC)            | sezonowy (Q2/Q4)          | `src/**/Migrations/**`, `test/**/Migrations/**`; `MigrationsModelDiffer.cs`, `Migrator.cs`, `SqlServerMigrationsSqlGenerator.cs`                                                                                            |
| `change-tracking`     | Utrzymuje stan encji, wykrywa zmiany, snapshoty i mapę tożsamości przed SaveChanges                                                                                           | **high** — zmienia dane użytkownika; runtime zależność update                             | niska (156, 53; 2,2%)                        | średnia (37,7% surowo, ale 9/20 cross-cut → 11/53 = 20,8% single)             | niskie (2 otw. zgł., 3 klastry complex-types, 0 revertów)           | niska (4 proza-only)                                         | **wysoki** (Ca 8 / Ce 5, I 0,38, SCC)        | malejący z odbiciem Q4    | `src/**/ChangeTracking/**`, `test/**/ChangeTracking/**`; `ChangeTracker.cs`, `Internal/ChangeDetector.cs`                                                                                                                   |
| `sqlserver`           | Powierzchnia providera SQL Server/Azure SQL: opcje, fluent API, walidatory, design-time, NTS/HierarchyId (zapytania/storage/migracje/scaffolding providera → capability cech) | **high** — rdzeń wartości dla użytkowników SQL Server; integracja z zewnętrzną DB         | niska (172, 83; 2,4%)                        | niska (10/15 cross-cut → 5/83 single = 6,0%)                                  | niskie (0 otw. zgł., 1 wspólny revert, 79 PR)                       | niska (4)                                                    | średni (Ca 7 / Ce 6)                         | stały (dip Q3)            | `src/EFCore.SqlServer*`, `test/EFCore.SqlServer*`; `Extensions/SqlServerDbFunctionsExtensions.cs`, `Statics.cs`                                                                                                             |
| `cosmos`              | Powierzchnia providera Azure Cosmos DB: dokumenty/JSON, sesje, konflikty, fluent API                                                                                          | **high** — dane użytkownika; integracja z zewnętrzną usługą                               | niska (165, 60; 2,3%)                        | niska (10/60 = 16,7%; po spilloverze 3/60)                                    | niskie (6 otw. zgł., 0 revertów)                                    | średnia (8 zmian prozy, 5 proza-only + skill)                | średni (Ca 4 / Ce 5)                         | malejący                  | `src/EFCore.Cosmos`, `test/EFCore.Cosmos*`; `Storage/Internal/CosmosClientWrapper.cs`, `Infrastructure/CosmosDbContextOptionsBuilder.cs`                                                                                    |
| `sqlite-adonet`       | Samodzielny provider ADO.NET `Microsoft.Data.Sqlite` (drugi produkt repo)                                                                                                     | **high** — rdzeń wartości drugiego produktu; runtime zależność `sqlite`; dane użytkownika | niska (164, 63; 2,3%); wzrost Q3/Q4          | niska (6/63 = 9,5%)                                                           | niskie (4 otw. zgł., w tym 1 otwarta regresja #39148 76 dni; 60 PR) | średnia (6 zmian prozy, 5 proza-only + skill)                | średni (Ca 5 / Ce 0 — liść)                  | rosnący                   | `src/Microsoft.Data.Sqlite*`, `test/Microsoft.Data.Sqlite.Tests`; `SqliteConnection.cs`                                                                                                                                     |
| `sqlite`              | Powierzchnia providera EF Core SQLite: opcje, fluent API, walidatory, NTS (zapytania/storage/migracje/scaffolding providera → capability cech)                                | **high** — rdzeń wartości dla użytkowników SQLite; zewnętrzna DB                          | niska (53, 33; 0,7%)                         | niska (5/33 = 15,2%)                                                          | niskie (2 otw. zgł., 0 revertów)                                    | niska (3)                                                    | średni (Ca 7 / Ce 7)                         | stały                     | `src/EFCore.Sqlite*`, `test/EFCore.Sqlite*`; logika zapytań w `src/EFCore.Sqlite.Core/Query/Internal/SqliteQueryableMethodTranslatingExpressionVisitor.cs` (capability `query`)                                             |
| `scaffolding`         | Reverse engineering (DB → kod DbContext/encje) + generator modelu skompilowanego                                                                                              | **medium** — powstaje kod użytkownika; ekspozycja (zewnętrzna DB, CLI)                    | niska (177, 76; 2,5%)                        | niska (14/76 = 18,4%)                                                         | niskie (1 revert bez re-landu; 3 otw. zgł., 67 PR)                  | niska (4 proza-only)                                         | niski (Ca 2 / Ce 10, I 0,83)                 | rosnący Q4                | `src/**/Scaffolding/**`, `test/**/Scaffolding/**` (baseline'y = szum); `CSharpRuntimeModelCodeGenerator.cs`                                                                                                                 |
| `analyzers-apicompat` | Analizatory Roslyn EF100x + ApiChief i baseline publicznego API                                                                                                               | **medium** — chroni kontrakt publicznego API (build-time guard)                           | niska (84, 22; 1,2%)                         | niska (1/22 = 4,5%)                                                           | niskie (1 otw. zgł., 0 revertów)                                    | średnia (7 zmian prozy, 2 proza-only + skill `run-apichief`) | niski runtime (0/0; 6 capability w buildzie) | malejący (Q4 = 0)         | `src/EFCore.Analyzers`, `eng/Tools/ApiChief`, `test/EFCore.ApiBaseline.Tests`; `*.baseline.json` = szum                                                                                                                     |
| `inmemory`            | Provider trzymający dane w pamięci (do testów)                                                                                                                                | **low** — brak trwałego sklepu, tylko testy                                               | niska (24, 17; 0,3%)                         | niska (5/17 cross-cut — cały spillover)                                       | niskie (0 otw. zgł.)                                                | niska (1)                                                    | niski (Ca 2 / Ce 5)                          | malejący                  | `src/EFCore.InMemory`, `test/EFCore.InMemory*`                                                                                                                                                                              |
| `proxies`             | Proxy change-tracking, lazy loading, powiadomienia o zmianach                                                                                                                 | **medium** — zachowanie dostępu do danych w opcjonalnym pakiecie                          | niska (11, 5; 0,2%; n=5)                     | niska (1/5)                                                                   | niskie (0 zgł., 0 revertów)                                         | niska (1)                                                    | niski (entry: Ca 0 / Ce 3)                   | n/d (n=5)                 | `src/EFCore.Proxies`, `test/EFCore.Proxies.Tests`                                                                                                                                                                           |

**Platforma i infrastruktura** (bucket `platform`, 645 zmian / 176 commitów = 8,9%). Azure Pipelines i workflowy GitHub (`azure-pipelines-internal-tests.yml` 25 zmian, `azure-pipelines-public.yml` 23), `eng/Versions.props` (25), `eng/harness-evaluation` (AI harness/skille agentowe, od 2026-09-18; 323 wpisy w 15 policzonych commitach), `.github/copilot-instructions.md` (13, proza), `test/Directory.Packages.props` (15). Niekwalifikowane — infrastruktura mechaniczna (fix share 14,2% = iteracja CI).

**Wspólne fundamenty** (bucket `shared`, 623 zmiany / 208 commitów = 8,6%). Rdzeń `DbContext`/opcje/serwisy (`src/EFCore/Infrastructure`, `src/EFCore/Internal`, `src/EFCore/Extensions`, `src/EFCore.Relational`, `src/EFCore.Abstractions`, `src/Shared`), katalogi komunikatów (`CoreStrings.resx` 32, `RelationalStrings.resx` 24), walidatory (`ModelValidator` 15, `RelationalModelValidator` 19), Diagnostics, wspólne `TestUtilities`/`TestModels` i spec-testy (po wyłączeniu feature-globów). Zbiorczy szew dotykany przez każdą falę funkcji — wysoki co-change z wszystkim jest częściowo artefaktem kompozycji.

**Dokumentacja i planowanie** (bucket `docs`, 87 zmian / 21 commitów = 1,2%). 97,7% `.md`: skille procesowe `.agents/skills/**` (`triage`, `code-review`, `servicing-pr`, `make-*`), `README.md`; w repo nie ma ADR-ów ani katalogów `context/changes/`. Proza skilli traktowana wyłącznie jako dyskusja o możliwości (rule 8) — nie rozstrzygano, czy odzwierciedla decyzje projektowe, czy jest szablonem/evalem.

**Pokrycie możliwości** (`node context/map/.work/coverage.mjs`): 7222 policzone zmiany (po 677 botach, 8 mass i 1150 wpisach szumu); `unmapped` 4 zmiany / 0,1% w 4 commitach (usunięty `src/stubs/EFCore.Design.csproj` ×2, `src/Directory.Build.props`, `EFCore.slnx.DotSettings`); buckety `platform` 8,9% + `shared` 8,6% + `docs` 1,2% = 18,8% (poniżej progu 40%); 81,2% zmian w 15 możliwościach biznesowych. Agent `Copilot`: 217/927 commitów (23,4%) i 1160/7222 zmian (16,1%) — aktywność, nie ludzie (w kontrakcie była arytmetyczna literówka 1223, poprawiona na 1160; liczby w evidence liczone od 1160). Szum wyłączony: Scaffolding/Baselines 815, `*.baseline.json` 175, `*.Designer.cs` 128, `eng/common` 11, T4 outputy 6, locki 10.

## Realne powiązania

### Graf runtime (struktura, `evidence/3-structure.md`)

Graf plikowy `using`/namespace→capability (poziom 4, **pewność niska** — brak semantyki Roslyn, DI/refleksja/source generatory niewidoczne) zwinięty do **16 węzłów i 106 krawędzi runtime**; poziom assembly (23 projekty produktowe, 29 `<ProjectReference>`: 15 runtime + 14 build) jest **acykliczny** (0 cykli) i pewny.

| Capability            |  Ca |  Ce |    I | Wejście / kontrakty (najczęściej importowane)                                                                                                                                                              |
| --------------------- | --: | --: | ---: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model-building`      |  13 |  10 | 0,43 | `src/EFCore/Metadata/Internal/ClrAccessorFactory.cs` (252 plików), `IProperty.cs` (223), `IEntityType.cs` (210), `ConfigurationSource.cs` (180), `IModel.cs` (154)                                         |
| `storage-types`       |  12 |  11 | 0,48 | `src/EFCore.Relational/Storage/RelationalTypeMapping.cs` (146), `IJsonValueReaderWriterSource.cs` (102), `ValueConverter.cs` (92), `IRelationalTypeMappingSource.cs` (76), `CoreTypeMapping.cs` (62)       |
| `query`               |  11 |  11 | 0,50 | `AggregateFunctionExpression.cs` (169), `src/EFCore/Query/ExpressionPrinter.cs` (118), `ISqlExpressionFactory.cs` (93), `QueryCompilationContext.cs` (58), `IMethodCallTranslator.cs` (54)                 |
| `update`              |  10 |   9 | 0,47 | `src/EFCore/Update/IUpdateEntry.cs` (70), `ValueGenerator.cs` (38), `IReadOnlyModificationCommand.cs` (27)                                                                                                 |
| `change-tracking`     |   8 |   5 | 0,38 | `ArrayPropertyValues.cs` (92), `ValueComparer.cs` (84), `EntityEntry.cs` (57), `IPrincipalKeyValueFactory.cs` (17)                                                                                         |
| `migrations`          |   7 |   7 | 0,50 | `MigrationOperation.cs` (17), `IMigrator.cs` (13), `ReferentialAction.cs` (12), `Migration.cs` (11), `IHistoryRepository.cs` (9)                                                                           |
| `sqlserver`           |   7 |   6 | 0,46 | `Statics.cs` (24), `ISqlServerSingletonOptions.cs` (21), `SqlServerDbFunctionsExtensions.cs` (12)                                                                                                          |
| `sqlite`              |   7 |   7 | 0,50 | `Statics.cs` (31), `SqliteLoggerExtensions.cs` (12), `SqliteModelValidator.cs` (7)                                                                                                                         |
| `design-tools`        |   5 |  10 | 0,67 | `CSharpRuntimeAnnotationCodeGenerator.cs` (29), `CommandArgument.cs` (25), `RelationalCSharpRuntimeAnnotationCodeGenerator.cs` (21), `MethodCallCodeFragment.cs` (18), `AppServiceProviderFactory.cs` (16) |
| `sqlite-adonet`       |   5 |   0 | 0,00 | `TypeExtensions.cs` (19), `SQLitePCLExtensions.cs` (17), `SqliteConnectionExtensions.cs` (7), `SqliteBlob.cs` (7)                                                                                          |
| `cosmos`              |   4 |   5 | 0,56 | `CosmosDbOptionExtension.cs` (9), `CosmosPropertyExtensions.cs` (8), `CosmosExpressionExtensions.cs` (7), `CosmosDbContextOptionsBuilder.cs` (4)                                                           |
| `scaffolding`         |   2 |  10 | 0,83 | `ScaffoldingModelExtensions.cs`; zależy od 10 capability (m.in. design-tools 46, migrations 4)                                                                                                             |
| `inmemory`            |   2 |   5 | 0,71 | —                                                                                                                                                                                                          |
| `proxies`             |   0 |   3 | 1,00 | jedyny entry candidate (Ce 3: model-building 43, shared 41, change-tracking 1)                                                                                                                             |
| `analyzers-apicompat` |   0 |   0 |    — | runtime izolowany; 6 capability → analizator w buildzie (11 referencji)                                                                                                                                    |

- Najmocniejsze krawędzie runtime (pliki źródłowe): `model-building→shared` 779 (363), `query→shared` 611 (225), `shared→model-building` 537 (126), `query→model-building` 351 (124), `query→storage-types` 330 (177), `change-tracking→model-building` 237 (85), `storage-types→shared` 224 (125), `design-tools→model-building` 218 (18), `update→model-building` 201 (65), `migrations→model-building` 159 (34), `model-building→storage-types` 142 (95), `change-tracking→shared` 134 (51), `migrations→shared` 133 (35), `sqlserver→model-building` 132 (19), `shared→query` 118 (20).
- **Jeden cykl runtime na poziomie możliwości: SCC z 13 capability** (wszystko poza `proxies`, `sqlite-adonet`, `analyzers-apicompat`); 39 par odwrotnych między możliwościami.
- **Najmniejszy realny loop (2 pliki)**: `src/EFCore/DbContext.cs` (shared) ↔ `src/EFCore/ChangeTracking/ChangeTracker.cs` (change-tracking) — pole `private ChangeTracker? _changeTracker` / właściwość `ChangeTracker` w `DbContext.cs`, konstruktor przyjmuje `DbContext context` w `ChangeTracker.cs` (realne sprzężenie obiektowe). W grafie plikowym 47 pętli 2-plikowych (6 międzymożliwościowych), 31 SCC > 1 plik (największe 51); wiele par `IConvention*Builder ↔ IConvention*` to zależności wyłącznie sygnaturowe (rule 9 — mechanical).
- **Uwaga o providerach**: krawędzie `query→sqlserver` 68 / `sqlite` 47 / `cosmos` 16 / `sqlite-adonet` 4, `storage-types→cosmos` 10 / `sqlserver` 6 / `sqlite` 4, `update→provider`, `migrations→sqlserver` 3 / `sqlite` 2, `scaffolding→sqlserver` 8 / `sqlite` 6, `design-tools→sqlserver` 9 / `sqlite` 2 to wewnątrzprojektowe zależności kodu providera siedzącego w folderach feature-globów od powierzchni providera — nie zależność między providerami (między providerami **zero** krawędzi).

### Co-change (historia, `evidence/1-history.md`)

917 commitów po odrzuceniu 10 commitów dotykających >9 z 18 etykiet (314 commity dotykają >1 możliwości). Support = wspólne commity; confidence = shared ÷ commity słabszej strony.

| Para                           |   Support |   Confidence | Co to znaczy (jak wiemy: co-change)                                                                    |
| ------------------------------ | --------: | -----------: | ------------------------------------------------------------------------------------------------------ |
| `query + update`               | 58 (6,3%) |        56,3% | realne: wspólny pipeline/JSON complex; przy 103 commitach update ponad połowa dotyka też query         |
| `query + storage-types`        | 32 (3,5%) |        39,5% | realne: typy/JSON reader-writer i tłumaczenia                                                          |
| `change-tracking + update`     |        18 |        34,0% | realne: zmiany -> SaveChanges                                                                          |
| `model-building + scaffolding` | 31 (3,4%) |        40,8% | realne: metadane -> generowany kod                                                                     |
| `migrations + model-building`  | 31 (3,4%) |        29,0% | realne: differ czyta metadane                                                                          |
| `design-tools + migrations`    | 28 (3,1%) |        26,2% | realne: CLI/design-time -> migracje                                                                    |
| `query + sqlserver`            | 35 (3,8%) |        42,2% | parity testów providera (wspólna fala testów spec), nie zależność między providerami — `inference`     |
| `query + shared`               | 84 (9,2%) |        40,4% | w dużej mierze artefakt kompozycji bucketa `shared` (rule 4: jeden szew = komunikaty/walidatory/testy) |
| `model-building + shared`      | 56 (6,1%) |        52,3% | jak wyżej — lista komunikatów/walidatorów (rule 4)                                                     |
| `shared + sqlserver`           | 44 (4,8%) |        53,0% | artefakt kompozycji                                                                                    |
| `inmemory + shared`            |        14 | 82,4% (n=17) | małe n + artefakt                                                                                      |
| `cosmos + query`               |        28 |        46,7% | Cosmos query/materializer                                                                              |
| `query + sqlite`               |        17 |        51,5% | parity testów; `sqlite + sqlserver` 15 -> 45,5% — wspólna fala testów spec                             |

**Huby co-change** (`evidence/1-history.md`): `src/EFCore/Properties/CoreStrings.resx` i `src/EFCore.Relational/Properties/RelationalStrings.resx` (12 partnerów — katalogi komunikatów), `src/EFCore.Relational/Update/ModificationCommand.cs` (12 — realny węzeł update), bazy testów `CompiledModel*TestBase` (12), `test/EFCore.Relational.Tests/Metadata/RelationalModelTest.cs` (11; 10/24 commitów `Copilot`), walidatory `ModelValidator`/`RelationalModelValidator` (11), `...ShaperProcessingExpressionVisitor.cs` (11), `.github/copilot-instructions.md` (10 — proza, rule 8). Wszystkie huby istnieją na HEAD (58/59 sprawdzonych ścieżek OK; jedyny MISSING to usunięty `src/stubs/EFCore.Design.csproj`).

### Sprzężenia mechaniczne (nie ranking)

- **Lockstep API**: `*.baseline.json` (175 wpisów) generowane przez ApiChief i pilnowane w CI („Fail CI build if non-baselined API changes (#38089)") — corridor (rule 3), nie ukryty kontrakt; wyłączone jako szum, więc zmiany API w Q4 (#39888, #39971) nie liczą się w `analyzers-apicompat`.
- **Lockstep snapshotów**: `test/**/Scaffolding/Baselines/**` (815 wpisów — generowany kod compiled-model/scaffolding) i `*.Designer.cs` (128) — generowane, wyłączone.
- **Wspólny szew komunikatów i walidacji**: `CoreStrings.resx`/`RelationalStrings.resx`, `ModelValidator`/`RelationalModelValidator`, bazy testów spec/compiled-model — każda fala funkcji ich dotyka (rule 4); `shared`-huby to w dużej mierze artefakt kompozycji.
- **Provider w folderze feature**: krawędzie `query→sqlserver/sqlite/cosmos` itd. (patrz wyżej) — mechaniczne w tym sensie, że są wewnątrz-assembly; nie należy ich czytać jako zależności między providrami.
- **Warstwa assembly jest czysta**: `EFCore.Abstractions ← EFCore ← EFCore.Relational ← {SqlServer, Sqlite.Core, Cosmos, InMemory} ← EFCore.Design`; `Microsoft.Data.Sqlite.Core ← Microsoft.Data.Sqlite / EFCore.Sqlite.Core`; `EFCore.Analyzers` tylko build (11 referencji); 0 cykli.
- **Proza w commitach Vally/skills** (#39002, #39217, #39964, #39177) dotyka 8–10 etykiet przez `.md`/`.github` — dyskusja, nie kod (rule 8).

### Pary, których brakuje (`unknown`)

- `proxies` ↔ `change-tracking` / `query` / `update`: **0** wspólnych commitów w oknie (5 commitów łącznie) — z historii brak potwierdzenia ani zaprzeczenia; statycznie `proxies → model-building` 43 / `shared` 41 / `change-tracking` 1.
- `analyzers-apicompat` ↔ zmiany API: Q4 ma 0 commitów mimo zmian API z API review; lockstep z baseline'ami jest niewidoczny (szum).
- `sqlite-adonet` ↔ EF `sqlite`: 4 wspólne commity (12,1% commitów sqlite), w grafie `sqlite → sqlite-adonet` 2 krawędzie, `sqlite-adonet` jest liściem (Ce 0); synchronizacja wersji pakietów siedzi w botach.
- `cosmos`/`inmemory` ↔ `migrations`: 7 / 2 wspólne commity — brak migracji w tych providerach to prawdopodobnie decyzja projektowa (z historii nie da się tego rozstrzygnąć).
- Zewnętrzni konsumenci publicznego API (pakiety NuGet, ekosystem providerów) — **`unknown (external)`** (rule 10); w repo ich nie ma.

## Strefy ryzyka

### 1. `query` — rdzeń tłumaczenia LINQ→SQL/JSON (krytyczność high)

Jedna linia: przez `query` przechodzi 36,5% wszystkich zmian i 41% commitów, ma najwyższą presję poprawek i najwięcej otwartych zgłoszeń, a przy tym jest węzłem 13-możliwościowego cyklu runtime — każda zmiana w nim promieniuje na providery, update i model-building.

Niezależne rodziny sygnałów (z odwołaniem do evidence):

- **Zmiana** (`1-history.md:17, 45, 64-65, 84`): 2639 zmian / 380 commitów (36,5% / 41,0%), trend **rosnący** — w Q4 174 commity (Q1 73, Q2 73, Q3 55); w Q4: fala `release/11.0` (33 z 47 backportów), JSON (33 tematy), `precompil*` (19, w tym 9 agenta `Copilot`), complex types (13). 61 commitów `Copilot` w query (16%). Top pliki: `test/EFCore.SqlServer.FunctionalTests/Query/AdHocMiscellaneousQuerySqlServerTest.cs` (37), `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs` (35), `...ShaperProcessingExpressionVisitor.cs` (28), `NorthwindGroupByQuerySqlServerTest.cs` (28).
- **Presja poprawek** (`1-history.md:92-96, 118-119`): 112/380 = **29,5%** fix-like (po odjęciu 18 cross-cut spilloverów nadal najwyżej — ok. 26%), **9 klastrów drugich podejść** (`2-discussion.md:52`; największy: 25 commitów 2026-11-16..12-17, w tym 19 w `test/EFCore.SqlServer.FunctionalTests/Query` i 17 w `test/EFCore.Sqlite.FunctionalTests/Query`); revert `67c83dea9e` `[release/11.0] Revert "Reuse a single-result subquery across its projected members" (#39952)` — rewert #38502, w oknie zamknięte zgłoszenie #39605 (`regression`/area-query, `2-discussion.md:44`); +1 revert łapany luźnym regexem. Najczęściej naprawiane pliki: `PrimitiveCollectionsQuerySqlServerTest.cs` 14, `SqlServerJsonTypeTest.cs` 14, `PrimitiveCollectionsQuerySqliteTest.cs` 14, `ExpressionTreeFuncletizer.cs` 10, `RelationalShapedQueryCompilingExpressionVisitor...cs` 8 (`2-discussion.md:52`).
- **Tarcie** (`2-discussion.md:17, 52, 63, 85`): 337 PR-ów, **94 otwarte zgłoszenia** (najwięcej w repo; 3 z 5 otwartych `regression`: #38961 — 97 dni, #39690 — 30 dni, #39898 — 15 dni), 415 ludzkich APPROVED / 8 CHANGES_REQUESTED; 278 markerów TODO (0,49/1000 — 60% wszystkich markerów w repo).
- **Zasięg** (`3-structure.md:199, 216, 231`): Ca 11 / Ce 11 / I 0,50, w SCC z 13 możliwości; kontrakty: `AggregateFunctionExpression.cs` (169 plików), `ExpressionPrinter.cs` (118), `ISqlExpressionFactory.cs` (93), `QueryCompilationContext.cs` (58), `IMethodCallTranslator.cs` (54); incoming: `shared` 118, `sqlserver` 43, `cosmos` 35, `update` 27, `model-building` 22, `sqlite` 21.
- **Uwaga** (`2-discussion.md:78-79`): średnia — 11 zmian prozy + `.agents/skills/query-pipeline/SKILL.md`; skill jest też materiałem eval w `eng/harness-evaluation` (bucket `platform`).

Pod-obszary, w których to siedzi (wszystkie pliki istnieją na HEAD):

1. **Tłumaczenie relacyjne i shaping** — `src/EFCore/Query/Internal/ExpressionTreeFuncletizer.cs` → `src/EFCore.Relational/Query/RelationalQueryableMethodTranslatingExpressionVisitor.cs` → `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs` → `src/EFCore.Relational/Query/RelationalShapedQueryCompilingExpressionVisitor.ShaperProcessingExpressionVisitor.cs`.
2. **Testy parity providerów** (najczęściej dotykane pliki w repo): `test/EFCore.SqlServer.FunctionalTests/Query/AdHocMiscellaneousQuerySqlServerTest.cs` (37), `test/EFCore.SqlServer.FunctionalTests/Query/NorthwindGroupByQuerySqlServerTest.cs` (28), `test/EFCore.Sqlite.FunctionalTests/Query/PrimitiveCollectionsQuerySqliteTest.cs`, `test/EFCore.Cosmos.FunctionalTests/Query/PrimitiveCollectionsQueryCosmosTest.cs`.
3. **JSON / complex types / primitive collections** — kampania: 76 commitów z „json" i 71 z „complex" (m.in. #38038, #38192, #38302, #38440, #39893, #39483, #39522); tłumaczenia providerów: `src/EFCore.SqlServer/Query/Internal/SqlServerQueryableMethodTranslatingExpressionVisitor.cs`, `src/EFCore.Sqlite.Core/Query/Internal/SqliteQueryableMethodTranslatingExpressionVisitor.cs`, `src/EFCore.Cosmos/Query/Internal/CosmosQueryableMethodTranslatingExpressionVisitor.cs`.
4. **Precompiled queries** — 24 commity `precompil*` (11 agenta; Q4: 19, z czego 9 agenta): `src/EFCore.Design/Query/Internal/PrecompiledQueryCodeGenerator.cs`, `test/EFCore.Relational.Specification.Tests/Query/AdHocPrecompiledQueryRelationalTestBase.cs`.

### Poza strefami — `watch`: `model-building`

Krytyczność high; zasięg **wysoki** (Ca 13 / Ce 10, I 0,43 — najczęściej importowane kontrakty w repo: `ClrAccessorFactory.cs` 252, `IProperty.cs` 223, `IEntityType.cs` 210, `IModel.cs` 154; `3-structure.md:202, 215`), a zmiana (702 zmiany / 107 commitów; #2 w repo; `1-history.md:18`), presja poprawek (28,0%; po spilloverze 21/107; `1-history.md:101`) i tarcie (21 otwartych zgłoszeń — #2; 4 klastry; revert #37849 → re-land następnego dnia `6a7fa6163f`; `2-discussion.md:20, 45, 54`) są **średnie** — zabrakło jednej niezależnej rodziny „wysoki". Jeśli fala JSON/complex types (#39483, #39893, #39971, #39522) utrzyma tempo, następny kwartał może wynieść tę możliwość do strefy ryzyka. Pliki: `src/EFCore/Metadata/IEntityType.cs`, `IProperty.cs`, `IModel.cs`, `src/EFCore/Metadata/Internal/EntityType.cs`, `src/EFCore.Relational/Metadata/Internal/RelationalModel.cs`, `src/EFCore.Relational/Infrastructure/RelationalModelValidator.cs`, `test/EFCore.Relational.Tests/Metadata/RelationalModelTest.cs`.

### Wygląda gorąco, a nie jest (sygnały mechaniczne)

- **`scaffolding` i `analyzers-apicompat` w surowych liczbach** — generowane `test/**/Scaffolding/Baselines/**` (815 wpisów) i `*.baseline.json` (175) plus `*.Designer.cs` (128) wyłączone jako szum; po wycięciu scaffolding ma 177 zmian (2,5%), analyzers-apicompat 84 (1,2%, Q4 = 0 mimo zmian API).
- **8 commitów mass** (4411 wpisów): XUnit v3 (1130 plików), cleanup src/test (777/676), nullability w testach (570/420/264/247), StyleCop (327) — wszystkie Andriy Svyryd, mechaniczne (wyłączone).
- **677 commitów botów**: `dotnet-maestro[bot]` 279, `dependabot[bot]` 255, `DotNet-Bot` 86, `ProductConstructionServiceProd` 25, `vseanreesermsft` 14, `copilot-swe-agent[bot]` 8, `dotnet-release-bot[bot]` 4, `dotnet bot` 4, `github-actions[bot]` 2 — zależności/arcade, wyłączone.
- **`platform` 645 zmian / 176 commitów (8,9%)** — wygląda na gorący obszar, a to CI/Azure Pipelines, `eng/Versions.props`, `eng/harness-evaluation` (323 wpisy, ewaluacje skilli agentowych) i `copilot-instructions.md` (proza); 14,2% fix-like to iteracje CI (rule 5).
- **`docs` 87 zmian (1,2%)** — 97,7% markdown; jeden rename `src/*/PACKAGE.md`→`README.md` (#37826) i skille procesowe; rule 8.
- **`shared` 623 zmian (8,6%)** — katalogi komunikatów, walidatory, test utilities/spec; wysokie pary co-change z `shared` to w dużej mierze kompozycja bucketa (rule 4).
- **Spillover (rule 12)**: `inmemory` 29,4% fix (5/5 cross-cut), `sqlserver` 18,1% (10/15 cross-cut), `shared` 16/41, `storage-types` 8/18 — to efekt dużych fixów (#37916 15 etykiet, #38738 11, #39448 9, #38487 9); `proxies` 20% fix / 40% agent przy n=5.
- **Review**: 815/817 zmapowanych PR-ów ma ≥1 ludzkie APPROVED (995 APPROVED, 24 CHANGES_REQUESTED, 1763 COMMENTED); 2509 botowych COMMENTED wyłączone. 42–66% zdarzeń na możliwość pochodzi od jednego recenzenta (`AndriySvyryd`) — to koncentracja procesu przeglądu (bus factor review), nie ryzyko techniczne capability.
- **Duże PR-y wg linii**: #38256 (330 829 linii — generowany C#/baseline'y), #38041/#38116 (ApiChief/baseline'y), #38440 i #39522 (przekrojowe refaktory, 7–11 etykiet) — nie ranking ryzyka (rule 1/3/12).

## Kogo zapytać

Baza zespołowa: **118 ludzi** w oknie (710 ludzkich commitów), Andriy Svyryd = 186/710 = **26,2%** ludzkich commitów, top 3 = 49,0%, top 5 = 57,6%. Formalny CODEOWNERS to `@dotnet/efteam` na całość i `@AndriySvyryd @wtgodbe` na build/infra — brak właścicieli per możliwość. Nikt nie jest wyłącznym autorem żadnej możliwości; po wyłączeniu prozy jedynie `analyzers-apicompat` (64,3% kodowo, 3 osoby, 2,45× bazy) i nominalnie `proxies` (2/3, n=3) przekraczają próg koncentracji.

Dla strefy ryzyka **`query`** (319 ludzkich commitów, 66 osób):

- **Shay Rojansky** — tłumaczenia providerów i joiny (FULL OUTER JOIN, NULLIF, SIGN→CAST, funcletization, compat level 160), ciężkie zestawy testów SQL Server/Cosmos/relacyjnych; 66/319 = 20,7%, aktywny 2025-12-27..2026-06-12. PR-y: #37633, #38340, #39879, #39918.
- **Andriy Svyryd** — pipeline relacyjny i JSON (SQL Server `Contains` na kolekcjach parametrów, JSON reader/writer, context-aware value converters, domyślne nazwy kolumn JSON); 58/319 = 18,2%, aktywny 2025-12-22..2026-12-17. PR-y: #39893, #39483, #39891.
- Pobocznie: **İlker amca** (6,9% — tłumaczenia/SQL providerów: `char.ToString()`, `json_each`/`json_set`, precyzja dat, SQLite), **Jiri Cincura ↹** (6,3% — `JSON_CONTAINS`, `FromSql`, backporty `release/11.0`).

Dla _watch_ **`model-building`** (76 ludzkich commitów, 20 osób):

- **Andriy Svyryd** — metadane core/relacyjne, JSON reader/writer, konwencje, API review; 32/76 = 42,1%.
- **Shay Rojansky** — metadane SQL Server (full-text, vector indexes, temporal); 10/76 = 13,2%; **Arthur Vickers** — poprawność FK/filtered index/owned JSON (5/76 = 6,6%).

Orientacyjnie dla pozostałych (pełne listy w `evidence/4-people.md`): `storage-types` — Andriy 31,8%, İlker 13,6%, JoasE 10,6%, Shay 10,6%; `update` — Andriy 45,1%, Shay 17,1% (BulkUpdates), JoasE 9,8% (Cosmos); `design-tools` — Andriy 34,2%, Shay 11,0% (SQL Server design-time), Arthur 8,2% (CLI/PMC), İlker 6,8% (`CSharpHelper`); `migrations` — Andriy 35,1%, Shay 13,5%, Arthur 6,8%, İlker 6,8%; `scaffolding` — Andriy 33,3%, Shay 17,4%, Arthur 10,1%; `sqlserver` — Shay 31,8%, Andriy 30,3%, Jeremy Morren 6,1%; `cosmos` — Andriy 43,9% kodowo, JoasE 19,6%, Shay 13,0%; `sqlite-adonet` — İlker 27,5%, Andriy 19,6%, Alaric Dailey 11,8%, Huzaifa Iftikhar 5,9%; `change-tracking` — Andriy 45,2% kodowo, Arthur 11,4%, Tanzim Hossain Romel 8,6%; `sqlite` — Shay 28,0%, Andriy 12,0%, Jeremy Morren 12,0%; `analyzers-apicompat` — Andriy 68,8%, Shay 18,8%, Maxwell 12,5%; `proxies` — Arthur Vickers (2/3).

Zastrzeżenie (rule 4): wysoki udział Andriy'ego w kilku możliwościach częściowo pochodzi z tej samej wiązki przekrojowej (`#39893`, `#39483`, `#39891`, `#39888`, `#39971`) liczonej w każdej z nich osobno — przed zmianą przeczytaj ją raz. Współautorstwo agenta: 41/710 ludzkich commitów (5,8%) ma trailer agenta (najwyżej `storage-types` 7,6%, `query` 4,1%); commit z trailerem zostaje ludzki. Aktywność agenta `Copilot`: 217/927 commitów (23,4%) — najwyżej w `change-tracking` 34%, `design-tools` 32%, `migrations` 31%, `model-building` 29%, najniżej w `scaffolding` 9%.

## Pierwszy dzień

Kolejność: od rdzenia zapytań (gdzie jest presja) przez model i zapis do wejść design-time. Wszystkie ścieżki potwierdzone na HEAD (`git cat-file -e`).

1. **`src/EFCore/Query/Internal/ExpressionTreeFuncletizer.cs`** — wejście pipeline zapytań: normalizacja/funcletization drzewa LINQ (22 zmiany; 10 w klastrach poprawek). Logika tłumaczenia mieszka dalej: `src/EFCore.Relational/Query/RelationalQueryableMethodTranslatingExpressionVisitor.cs` (24 zmiany) → `src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs` (35 zmian; 45 out-edges).
2. **`src/EFCore.Relational/Query/SqlExpressions/SelectExpression.cs`** — reprezentacja zapytania SQL i operacje na niej; obok shaping/materializacja: `src/EFCore.Relational/Query/RelationalShapedQueryCompilingExpressionVisitor.ShaperProcessingExpressionVisitor.cs` (28 zmian, 11 partnerów co-change).
3. **`src/EFCore/Metadata/IEntityType.cs`** (z `src/EFCore/Metadata/IProperty.cs`, `IModel.cs` i `src/EFCore/Metadata/Internal/ClrAccessorFactory.cs`) + **`src/EFCore/ModelBuilder.cs`** — kontrakty modelu (fan-in 210/223/154/252); logika metadanych: `src/EFCore/Metadata/Internal/EntityType.cs`, `src/EFCore.Relational/Metadata/Internal/RelationalModel.cs` (19 zmian), walidacja: `src/EFCore.Relational/Infrastructure/RelationalModelValidator.cs` (19).
4. **`src/EFCore/ChangeTracking/ChangeTracker.cs` ↔ `src/EFCore/DbContext.cs`** — para najmniejszego realnego cyklu runtime; logika detekcji zmian: `src/EFCore/ChangeTracking/Internal/ChangeDetector.cs` (6 fixów w klastrach).
5. **`src/EFCore.Relational/Update/ModificationCommand.cs`** — hub update pipeline (23 zmiany, 12 partnerów co-change); kontrakt: `src/EFCore/Update/IUpdateEntry.cs` (70 importów).
6. **`src/EFCore.Relational/Storage/RelationalTypeMapping.cs`** (+ `src/EFCore/Storage/ValueConversion/ValueConverter.cs`) — kontrakty mapowania typów (146/92 importy); implementacje providerów: `src/EFCore.SqlServer/Storage/Internal/SqlServerTypeMappingSource.cs`, `src/EFCore.Cosmos/Storage/Internal/CosmosClientWrapper.cs` (10 zmian).
7. **`src/EFCore.Relational/Migrations/Internal/MigrationsModelDiffer.cs`** + **`src/EFCore.Relational/Migrations/Internal/Migrator.cs`** — migracje (18 zmian, 76 out-edges); generator SQL providera: `src/EFCore.SqlServer/Migrations/SqlServerMigrationsSqlGenerator.cs` (24 zmiany).
8. **`src/dotnet-ef/RootCommand.cs`** → **`src/EFCore.Design/Design/Internal/DbContextOperations.cs`** — wejście design-time/CLI (13 zmian; 108 commitów w `design-tools`); dla scaffolding/compiled model: `src/EFCore.Design/Scaffolding/Internal/CSharpRuntimeModelCodeGenerator.cs` (16 zmian, 10 partnerów), test bazowy: `test/EFCore.Relational.Specification.Tests/Scaffolding/CompiledModelRelationalTestBase.cs`; dla ADO.NET SQLite: `src/Microsoft.Data.Sqlite.Core/SqliteConnection.cs`.

Gdzie logicznie szukać dalej po plikach z listy: testy `query` → `test/EFCore.SqlServer.FunctionalTests/Query/`, `test/EFCore.Relational.Specification.Tests/Query/`, `test/EFCore.Cosmos.FunctionalTests/Query/`; migracje → `test/EFCore.Design.Tests/Migrations/Design/CSharpMigrationsGeneratorTest.ModelSnapshot.cs`, `test/EFCore.Relational.Tests/Migrations/Internal/MigrationsModelDifferTest.cs`; model → `test/EFCore.Relational.Tests/Metadata/RelationalModelTest.cs`, `test/EFCore.Tests/Infrastructure/ModelValidatorTest.cs`.

## Ograniczenia

**Okno i źródła.** 12 miesięcy: `--since=2025-12-18` do HEAD `e8b2fabdf0` (efektywnie 2025-12-18 11:38+01:00 .. 2026-12-18 03:52+05:30). 1612 commitów non-merge (2074 z merge'ami). Koszyki kwartalne: 2025-Q4 to 14 dni (13 commitów), 2026-Q4 ucięty 18.12 (~86% kwartału) — etykiety „sezonowy" (migrations/model-building/update) to słaba hipoteza z jednego roku. Źródła: git + `gh` (dotnet/efcore); brak telemetrii produkcji i danych użycia; w repo brak ADR-ów/`context/changes` (planowanie żyje w `.agents/skills/**` i `eng/harness-evaluation` lub poza repo).

**Zliczanie i szum.** Wykluczone: 677 commitów botów, 8 commitów mass (4411 wpisów), 1150 wpisów szumu w 184 commitach (Scaffolding/Baselines 815, `*.baseline.json` 175, `*.Designer.cs` 128, `eng/common` 11, T4 outputy 6, locki 10). Policzono 927 commitów i 7222 zmiany. Commity `Copilot` (217; 23,4% commitów, 1160 zmian = 16,1%) są aktywnością, nie ludźmi; w kontrakcie skanowania występowała arytmetyczna literówka (1223) — w tej mapie i w pliku `scan-contract.md` używane jest 1160, a pliki evidence liczą od 1160. Backporty `[release/...]` (289 z 1612 surowych commitów, głównie `release/11.0` 47 i `release/10.0` 40) są liczone i zawyżają klastry drugich podejść (ten sam fix na main i release); nie odejmowałem ich (brak reguły w kontrakcie), ale zostały nazwane. Rename'y okna są zwinięte do bieżących ścieżek (stara nazwa nie jest liczona osobno; patrz „Path history" w kontrakcie). Narzędzia: `rg` i `ast-grep` są niedostępne na tej maszynie — używano `git grep`, `Select-String`, skryptów node i `gh api graphql`.

**Pokrycie możliwości.** 15 możliwości biznesowych + 3 buckety; przypisanie w `.work/capabilities.tsv` (globy w kolejności pliku, potem najdłuższy prefiks; reprodukcja: `node context/map/.work/coverage.mjs`). `unmapped`: 4 zmiany (0,1%) w 4 commitach (usunięty root `src/stubs/EFCore.Design.csproj` ×2, `src/Directory.Build.props`, `EFCore.slnx.DotSettings`). Buckety `platform` 645 (8,9%), `shared` 623 (8,6%), `docs` 87 (1,2%) = 18,8% (poniżej progu 40%). Cięcie jest feature-centryczne: providery `sqlserver`/`sqlite`/`cosmos` obejmują tylko powierzchnię providera — ich kod zapytań/storage/migracji/scaffoldingu i testy są przypisane do możliwości cech (glob `**/Query/**` wygrywa z prefiksem providera), więc liczby providerów zaniżają ich rzeczywistą pracę. Niektóre duże kampanie (JSON/complex/owned types: #39893, #39483, #39522, #39448, #38302, #38192) dotykają 9–11 etykiet w jednym commicie — co-change pomija 10 takich commitów, a ich „własność" per możliwość wymaga analizy diffów, nie historii.

**Graf.** C#: graf projektowy (poziom 2, pewność wysoka: 23 projekty produktowe, 29 `<ProjectReference>`: 15 runtime + 14 build, 0 cykli, 0 nierozwiązanych) i plikowy graf `using`/namespace→capability (poziom 4 fallback, **pewność niska**: 13 442 krawędzie z 2 863 z 2 884 plików produktowych; 21 wygenerowanych wyłączonych; 2 942 plików `test/**` i 119 `benchmark/**` poza grafem). Ślepe plamy: DI/kompozycja (`EntityFrameworkServicesBuilder.cs` fan-out 95, `EntityFrameworkRelationalServicesBuilder.cs` 134, `*ServiceCollectionExtensions.cs` 40–54), refleksja (fan-in `ClrAccessorFactory.cs` 252), source generatory/T4, 1 000 nierozwiązanych `using` (m.in. namespace'y z wygenerowanych `*.Designer.cs`), 43/45 aliasy/`using static` heurystyczne, pliki linkowane `src/Shared`, brak rozdziału type-only vs runtime w plikowym grafie, bez semantyki `#if`. `dotnet list reference` nie działa lokalnie (`global.json` pinuje SDK 12 alpha, zainstalowane 10.0.303) — `ProjectReference` czytane bezpośrednio z csproj. F#/VB: tylko testy (2+3 pliki), brak kodu produktowego i grafu. Dedykowane narzędzia (dotnet-deptree, NDepend, Roslyn) nie są zainstalowane — rekomendowane w `3-structure.md`. Zewnętrzne zależności runtime providerów (SQL Server, Cosmos DB, natywne biblioteki SQLite, pliki) są poza grafem statycznym (`unknown`).

**Dyskusja (forge).** PR-y utworzone w oknie: 1932 (MERGED 1617, CLOSED 234, OPEN 81). 817 zmapowanych przez git→forge (1545 par PR×capability); 1115 niezmapowanych: 878 botów, 52 agenta, 185 ludzi. **Zamknięte bez merge (234) i otwarte PR-y (81) per capability są `unknown`** — brak commita = brak mapowania plikowego, a list plików per PR nie pobierano masowo. Zgłoszenia: 700 utworzonych (163 otwarte); 100/700 (14,3%; 3 otwarte) nieprzypisane; mapowanie etykieta+słownik tytułów to `inference` (nie mapowanie plikowe). Repo **nie ma etykiety `bug`** — użyto `regression` (55 zgłoszeń, 5 otwartych; mediana wieku otwartych zgłoszeń z okna: 90 dni, p25 18, p75 243, max 363). 34 numery PR z git utworzono przed oknem. Liczby recenzji to zdarzenia (ludzkie: 995 APPROVED, 24 CHANGES_REQUESTED, 1763 COMMENTED; 2509 botowych wyłączonych); 42–66% zdarzeń na możliwość od jednego recenzenta — głębszy podział maintainer/społeczność nie był liczony. Telemetria/error trackery produkcji: poza zakresem i niewidoczne w repo.

**Ludzie.** 118 ludzi w oknie (3 scalenia tożsamości: `AndriySvyryd`→`Andriy Svyryd`, `Jiri Cincura`→`Jiri Cincura ↹`, `Will Godbe`→`William Godbe`; `İlker amca` = jedna tożsamość). Mapowanie nazw wyświetlanych na handle GitHub i aktualny skład zespołu: `unknown`. Właściciele formalni: tylko CODEOWNERS (`@dotnet/efteam`, build/infra `@AndriySvyryd @wtgodbe`) — nie odpowiada na pytanie „kogo zapytać o query vs migrations". Grupy tematów per osoba to `inference` z tematów commitów i ścieżek (bez czytania kodu). Semantyka trailerów `Co-authored-by` (czy agent napisał kod, czy doradził) — nieznana, traktowana jako kontekst. Długi ogon autorów (osoby z 1 commitem, np. 62 osoby ≤ 6 commitów w `query`, 10 osób po 1 w `sqlite-adonet`) — intencja i trwałość wkładu nie wynika z logu.

**Czego ta mapa NIE mówi i co zbadać dalej.** (1) Zewnętrzni konsumenci publicznego API/pakietów NuGet i ekosystem providerów — `unknown (external)`. (2) Lockstep zmian API z baseline'ami po wycięciu szumu (`analyzers-apicompat` Q4 = 0 mimo #39888/#39971) — czy to luka filtru, czy brak zmian w narzędziu. (3) Rzeczywiste zależności przez DI, refleksję i source generatory — statyczny graf ich nie widzi (`unknown`). (4) Pary, które „powinny" współzmieniać, a nie mają historii: `proxies` z `change-tracking`/`query`/`update` (0), `analyzers-apicompat` z `model-building`/`storage-types`/`cosmos`/`sqlite` (0–1), `change-tracking` z `sqlite`/`sqlite-adonet` (1), `cosmos`/`inmemory` z `migrations` (7/2). (5) Własne defekty `inmemory` (5/5 fixów to spillover). (6) Trend i własność `eng/harness-evaluation` (nowy root od 2026-09-18, tylko 15 policzonych commitów w oknie). (7) Pełna atrybucja 234 zamkniętych bez merge i 81 otwartych PR-ów — wymaga per-PR listy plików (mała próba `gh pr view --json files` lub klon refów PR). (8) Udział w rynku/użyciu poszczególnych możliwości — krytyczność wynika z kryteriów (rdzeń wartości, dane użytkownika, ekspozycja CLI), nie z telemetrii. (9) Jedna korelacja z `unknown`: `sqlite+sqlserver` 45,5% co-change sugeruje wspólną falę testów spec (parity), a nie zależność; statycznie provider↔provider = 0 krawędzi. (10) Koncentracja procesu przeglądu (jeden recenzent 42–66% zdarzeń przy 118 ludziach) — warto zbadać jako ryzyko procesowe, nie capability.
