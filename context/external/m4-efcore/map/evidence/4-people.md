# Evidence: people

Okno: 2025-12-18..HEAD (`e8b2fabdf0`). Dane z historii git (autorstwo), bez czytania plików źródłowych.

- `evidence` — 1612 nie-merge commitów w oknie; po wykluczeniach kontraktu **927 commitów zliczonych** = 710 commitów ludzkich + 217 commitów agenta `Copilot` (aktywność, nie osoba) + wykluczone 677 botów i 8 commitów mass. `humans_in_window` = **118** osób (121 surowych nazw `%aN` po regułach bot/agent, po 3 scaleniach: `AndriySvyryd` → `Andriy Svyryd`, `Jiri Cincura` → `Jiri Cincura ↹`, `Will Godbe` → `William Godbe`; `İlker amca` to jedna tożsamość). Szum: 1150 wpisów zmian w 184 commitach. Zmiany zliczone: 7222; możliwości biznesowe 81,2%, bucket'y `platform`+`shared`+`docs` 18,8%, `unmapped` 4 zmiany (0,1%) w 4 commitach.
- `evidence` — baza zespołowa: **Andriy Svyryd 186/710 = 26,2%** commitów ludzkich; top 3 = 348/710 = 49,0% (Andriy Svyryd 26,2%, Shay Rojansky 13,9%, İlker amca 8,9%); top 5 = 409/710 = 57,6%.
- `evidence` — 71/710 ludzkich commitów ma trailer `Co-authored-by`; 41 mają agenta wg kategorii kontraktu (`Copilot` 23, `Copilot App` 14, `copilot-swe-agent[bot]` 3, `Claude Sonnet 5.5` 1); rozszerzone dopasowanie daje 42 (jeden dodatkowy `Claude Code` w `docs`). Commit z trailerem agenta zostaje ludzki — trailer jest tylko kontekstem.
- Prywatność: wyłącznie nazwy wyświetlane, bez adresów e-mail. Surowe wyniki: `.work/people-scan.txt`, `.work/people-summary.json`, `.work/people-extra.json`.

## Obszary

Wszystkie możliwości o krytyczności high/medium (14 z 15 biznesowych) — top 5 po zmianach (`query` 2639, `model-building` 702, `storage-types` 573, `update` 344, `design-tools` 301) są już w tej grupie, więc top 5 nie dodaje obszaru; `inmemory` (low, 24 zmiany / 17 commitów, 14. miejsce biznesowe) jest poza obszarami.

| Obszar                | Krytyczność | Zmiany / commity | Uzasadnienie (1 linia)                                                                     |
| --------------------- | ----------- | ---------------: | ------------------------------------------------------------------------------------------ |
| `query`               | high        |       2639 / 380 | Rdzeń tłumaczenia LINQ→SQL/JSON, #1 wolumenu i runtime dependency update/validation.       |
| `model-building`      | high        |        702 / 107 | Metadane i walidacja modelu, #2 wolumenu; od nich zależą inne możliwości w runtime.        |
| `storage-types`       | high        |         573 / 81 | Mapowanie typów, konwertery, JSON i warstwa storage — #3 wolumenu, dostęp do danych.       |
| `update`              | high        |        344 / 103 | Zapis zmian (SaveChanges, batch, bulk), #4 wolumenu; tworzy/zmienia dane użytkownika.      |
| `design-tools`        | high        |        301 / 108 | Publiczne CLI dotnet-ef/ef, MSBuild tasks i design-time API — #5 wolumenu, ekspozycja.     |
| `migrations`          | high        |        298 / 107 | Generowanie/wykonywanie migracji zmienia schemat i dane użytkownika.                       |
| `scaffolding`         | medium      |         177 / 76 | Reverse engineering z zewnętrznej DB + compiled model (kod użytkownika, ekspozycja CLI).   |
| `sqlserver`           | high        |         172 / 83 | Powierzchnia providera SQL Server/Azure SQL dla użytkowników produkcyjnych.                |
| `cosmos`              | high        |         165 / 60 | Powierzchnia providera Azure Cosmos DB — integracja z zewnętrzną usługą, dane użytkownika. |
| `sqlite-adonet`       | high        |         164 / 63 | Samodzielny produkt ADO.NET `Microsoft.Data.Sqlite` — rdzeń drugiego produktu.             |
| `change-tracking`     | high        |         156 / 53 | Stan encji i wykrywanie zmian przed zapisem — runtime dependency update.                   |
| `analyzers-apicompat` | medium      |          84 / 22 | Analizatory Roslyn i ApiChief chronią publiczny kontrakt API (build-time guard).           |
| `sqlite`              | high        |          53 / 33 | Powierzchnia providera EF Core SQLite — integracja z DB i dane użytkownika.                |
| `proxies`             | medium      |           11 / 5 | Proxy change-tracking/lazy loading — zachowanie dostępu do danych w opcjonalnym pakiecie.  |

Kontekst poza obszarami (`evidence`): buckety `platform` 645 (8,9%), `shared` 623 (8,6%), `docs` 87 (1,2%); `inmemory` 24 zmiany/17 commitów (6 autorów ludzkich, top Andriy 4/11); `unmapped` 4 zmiany w 4 commitach (`src/stubs/EFCore.Design.csproj` ×2 — usunięty root, `src/Directory.Build.props`, `EFCore.slnx.DotSettings`).

## Ludzie wg możliwości

Legenda: `H` = commity ludzkie; `A` = commity agenta `Copilot` (aktywność); `osoby` = liczność autorów ludzkich; `top` = udział najaktywniejszej osoby w H; `co-auth` = udział commitów H ze trailerem agenta. Okres = pierwszy..ostatni commit w oknie. Grupy tematów pochodzą z tematów commitów i ścieżek (`evidence`); dopasowanie tematyczne to `inference`. We wszystkich obszarach pozostali autorzy mają ≤ 6 commitów (poza wskazanymi). Pełne listy w `.work/people-scan.txt`.

### query — H=319, A=61, osoby=66, top=20,7%, co-auth=4,1% (13/319), 6 commitów tylko-proza (`.agents/skills/query-pipeline`)

| Osoba          | H (udział) | Okres                  | Grupy tematów (tematy + ścieżki)                                                                                                                                                                                                                                                     |
| -------------- | ---------: | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shay Rojansky  | 66 (20,7%) | 2025-12-27..2026-06-12 | Tłumaczenia providerów (NULLIF, FULL OUTER JOIN, SIGN→CAST, Cosmos `Any()`→`LIMIT 1`, funcletization); compat level 160; ciężkie zestawy testów `test/EFCore.{SqlServer,Relational.Specification,SQLite,Cosmos.FunctionalTests}/Query`, `src/EFCore.SqlServer/Query`                 |
| Andriy Svyryd  | 58 (18,2%) | 2025-12-22..2026-12-17 | Pipeline relacyjny (`src/EFCore.Relational/Query` 68); SQL Server `Contains` na kolekcjach parametrów (#39879); gettery kolumn buforowanych (#39918); context-aware value converters (#39893); JSON reader/writer (#39483), domyślne nazwy kolumn JSON (#39891)                      |
| İlker amca     |  22 (6,9%) | 2026-09-10..2026-12-11 | Tłumaczenia/SQL providerów: `char.ToString()`→nvarchar(1) (#39969), cytowanie kluczy JSON `json_each`/`json_set` SQLite (#39853), precyzja dat w `ToQueryString` (#39496), `DateTime.Millisecond` SQLite (#39382), pusty `IndexOf`→LIKE (#39495), uproszczenie NULL-checków (#39967) |
| Jiri Cincura ↹ |  20 (6,3%) | 2025-12-18..2026-12-16 | Backporty `release/11.0` i poprawki: `JSON_CONTAINS` (zagnieżdżone/typy, #39715/#39806/#39922), `FromSql` bez mapowania tabeli (#39938), ujemne limity SQLite (#39953), baseline'y nullable distinct SQL Server (#40020)                                                             |

Poza top 4 (`evidence`): Benedict O'Donovan 14 (agregacje GroupBy/window functions, nullability joinów), Arthur Vickers 13 (owned JSON collections, right/full join), JoasE 13 (Cosmos query/serializacja), Aykut Cıncık 11 (date/time SQLite, GROUPING SETS); pozostali 62 osoby ≤ 6.

### model-building — H=76, A=31, osoby=20, top=42,1%, co-auth=0,0% (0/76), 3 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                 |
| -------------- | ---------: | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 32 (42,1%) | 2026-02-23..2026-12-16 | Metadane core/relacyjne (`src/EFCore/Metadata` 158, `src/EFCore.Relational/Metadata` 61): JSON reader/writer (#39483), context-aware converters (#39893), `INavigation.IsNullable`/field-changed convention (#39971), unconstrained FK (#39881), zmiany z API review (#39888) |
| Shay Rojansky  | 10 (13,2%) | 2025-12-28..2026-04-26 | Powierzchnia metadanych SQL Server (`src/EFCore.SqlServer/Metadata` 21): full-text catalog/index (#37652), vector indexes (#37538), temporal period properties (#38110); usuwanie pre-v11 API (#38145), walidacja modelu (#37646), partial property loading (#37857)          |
| Arthur Vickers |   5 (6,6%) | 2026-06-09..2026-12-17 | Poprawność metadanych: filtered index vs FK index (#39652), null vs empty owned JSON collections (#39630), store type dla `Dictionary<string,object>` (#38433), many-to-many loader factory (#38411), unconstrained FK (#38361)                                               |
| JoasE          |   4 (5,3%) | 2025-12-18..2026-07-17 | Metadane Cosmos/complex properties, przeniesienie `PropertyExtensions` Update→Metadata, zmiany serializacji dotykające metadanych                                                                                                                                             |

Poza top 4: Maxwell 4 (temporal period not hidden, file-scoped types, komunikaty konfliktów); pozostali 15 osób ≤ 2.

### storage-types — H=66, A=15, osoby=22, top=31,8%, co-auth=7,6% (5/66), 0 proza-only

| Osoba         | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                        |
| ------------- | ---------: | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Andriy Svyryd | 21 (31,8%) | 2026-03-13..2026-12-17 | `src/EFCore/Storage` (85), `src/EFCore.Relational/Storage` (48), Cosmos/SQLite storage: typed vector nulls w batch insert (#39889), reset stanu poola połączeń (#39878), context-aware converters (#39893), JSON reader/writer (#39483), gettery kolumn buforowanych (#39918)        |
| İlker amca    |  9 (13,6%) | 2026-09-10..2026-11-26 | Edge cases konwersji: enum z liczbowych stringów poza zakresem (#39794), unsigned enum→decimal (#39228), invariant culture dla DateOnly/TimeOnly/JSON/vector (#39068/#39069/#38725), literały TimeSpan SQL Server (#39229), `SQLITE_DETERMINISTIC` przy rejestracji funkcji (#39159) |
| JoasE         |  7 (10,6%) | 2025-12-18..2026-07-17 | Modernizacja serializacji Cosmos (`JsonReaderData`, `StructuralJsonTypeMappings`), value converters dla nulli (#37984), session tokens (#37941), update pipeline complex properties                                                                                                  |
| Shay Rojansky |  7 (10,6%) | 2025-12-30..2026-04-26 | `JSON_CONTAINS` dla primitive collections (#37562), JSON SQL Server na non-max nvarchar (#37425), InvalidCastException dla `IEnumerable` z enumami (#38021), Application Name injection (#37428), usuwanie pre-v11 API (#38145)                                                      |

Pozostali 18 osób ≤ 3 (Jiri Cincura ↹ 3 — kolacje/format decimal; Aykut Cıncık 2, Cheena Malhotra 2).

### update — H=82, A=21, osoby=22, top=45,1%, co-auth=2,4% (2/82), 6 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                      |
| -------------- | ---------: | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 37 (45,1%) | 2025-12-22..2026-12-16 | Relacyjny update pipeline (`src/EFCore.Relational/Update` 22): utrata danych JSON complex collections przed DetectChanges (#39778), ochrona dodanych owned refs przy tracking queries (#39736), value converters/JSON config, value generation; 7 ścieżek `.agents/skills/update-pipeline` (proza) |
| Shay Rojansky  | 14 (17,1%) | 2025-12-28..2026-06-02 | BulkUpdates (testy SQLite/SQL Server/relational/spec — 66 dotknięć w top ścieżkach): `ExecuteUpdate` z nawigacjami na SQLite (#38010/#38056), `SetProperty` discard dla nullable (#38007), strip no-op CAST (#38156), FULL OUTER JOIN (#37633)                                                     |
| JoasE          |   8 (9,8%) | 2025-12-18..2026-07-17 | Cosmos update pipeline i serializacja (#38024, #38662), complex properties (model/query/update), value converters dla nulli (#37984), ValueGeneration                                                                                                                                              |
| Arthur Vickers |   2 (2,4%) | 2026-12-09..2026-12-09 | Null vs empty owned JSON collections (#39630), baseline'y rozmiaru parametru JSON SQL Server (#39961)                                                                                                                                                                                              |

Poza top 4: Jeremy Morren 2 (complex properties on owned types #39522), Aykut Cıncık 2 (sproc update scalający delete+insert #39727, fold podzapytań filtra na SQLite #38692), İlker amca 2 (#39104, #39140); 14 osób po 1.

### design-tools — H=73, A=35, osoby=25, top=34,2%, co-auth=2,7% (2/73), 6 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                     |
| -------------- | ---------: | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 25 (34,2%) | 2026-02-09..2026-12-16 | Komendy design-time (`src/ef/Commands`, `src/EFCore.Relational/Design`), proza/eval skilla `tooling` (7), workflowy harness-evaluation (#39957), API review (#39888), JSON config/normalizacja, scaffolding migracji full-text (#39787)                           |
| Shay Rojansky  |  8 (11,0%) | 2026-02-05..2026-10-20 | SQL Server design-time (`src/EFCore.SqlServer/Design` 8): sekwencje HiLo w snapshotach (#39325), VECTOR_SEARCH/WithApproximate (#38144), full-text metadata (#37652), vector indexes (#37538), temporal period properties (#38110), usuwanie pre-v11 API (#38145) |
| Arthur Vickers |   6 (8,2%) | 2026-11-13..2026-12-11 | CLI/PMC/EFCore.Tools: `migrations remove` z `--output-dir` (#39567), umieszczanie snapshotu w `--output-dir` (#39565), odkrywanie DbContext bundla out-of-process (#38456), best-effort service provider discovery (#39562), ścieżka skryptów `--output` (#39566) |
| İlker amca     |   5 (6,8%) | 2026-09-10..2026-10-23 | Literały `CSharpHelper`: `[Flags]` bez nazw bitów (#39381), invariant kultura dla małych/unsigned intów (#39319), separatory Unicode (#38711), NaN/Infinity (#38696), jawne typy elementów tablic nullable (#38712)                                               |

Poza top 4: Manish Kumar 4 (walidacja opcji dotnet-ef #39894, nazwy bundli #39895, `IDesignTimeServices` #39899, `Optimize-DbContext` #39509); pozostali 20 osób ≤ 2.

### migrations — H=74, A=33, osoby=25, top=35,1%, co-auth=1,4% (1/74), 6 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                                                                         |
| -------------- | ---------: | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 26 (35,1%) | 2026-03-06..2026-12-16 | Snapshoty/porównanie modeli (`src/EFCore.Relational/Migrations` 14, `src/EFCore.Design/Migrations` 7, `test/EFCore.Design.Tests/Migrations` 16): locking migracji w transakcji (#39868), ścieżki complex property w kluczach snapshotu (#39650), scaffolding migracji full-text (#39787), JSON naming/API review; 8 ścieżek prozy skilla `migrations` |
| Shay Rojansky  | 10 (13,5%) | 2025-12-28..2026-10-20 | Migracje SQL Server (`src/EFCore.SqlServer/Migrations` 5): HiLo sequences w snapshotach (#39325), filtrowanie operacji full-text z history table (#38050), wykluczenie FK z migracji (#37815), vector indexes (#37538), pre-v11 API (#38145)                                                                                                          |
| Arthur Vickers |   5 (6,8%) | 2026-06-09..2026-12-17 | `migrations remove`/snapshot z `--output-dir` (#39567, #39565), filtered index vs FK (#39652, #39574), unconstrained FK (#38361)                                                                                                                                                                                                                      |
| İlker amca     |   5 (6,8%) | 2026-09-10..2026-12-16 | Generowanie SQL migracji SQL Server: ucieczka nazw tabel temporalnych (#39854), delimiter domyślnych constraints (#39384), identity seed jako long/DBCC CHECKIDENT (#39157), klucze mapy temporal po surowym schema (#39099), emisja oldStored (#38724)                                                                                               |

Poza top 4: Maxwell 4 (temporal not hidden #38225, CREATE INDEX DROP_EXISTING #38271, DROP DEFAULT CONSTRAINT #38250), Jeremy Morren 3, Aziz-Dhiab 2, Tunahan Ali Ozturk 2; 17 osób po 1.

### scaffolding — H=69, A=7, osoby=24, top=33,3%, co-auth=4,3% (3/69), 4 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                |
| -------------- | ---------: | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 23 (33,3%) | 2026-02-05..2026-12-16 | Reverse engineering (`src/EFCore.Design/Scaffolding`, testy wszystkich providerów): primitive collection scaffolding (#39917), unconstrained FK (#39881), JSON config/normalizacja, context-aware converters, API review, proza skilla/evals |
| Shay Rojansky  | 12 (17,4%) | 2025-12-28..2026-10-15 | Powierzchnia scaffolding SQL Server: zachowanie komentarzy widoków (#39265), full-text/vector (#37652/#37538), temporal periods (#38110), walidacja `IsExcludedFromMigrations` w runtime modelu (#37869), pre-v11 API (#38145)               |
| Arthur Vickers |  7 (10,1%) | 2026-06-09..2026-12-17 | Reguły scaffoldowania FK: inny typ kolumny niż klucz główny (#39633), filtered unique index nie jako one-to-one (#39574), unconstrained FK (#38361), pomijanie indeksów po wyrażeniach SQLite (#39577), owned JSON collections (#39630)      |
| İlker amca     |   3 (4,3%) | 2026-09-10..2026-10-22 | Edge case'y domyślnych wartości: concat stringów nie jako jeden literał (#39318), unescape podwojonych cudzysłowów (#39101), nazwy nawigacji dla self-referencing M2M join table                                                             |

Poza top 4: Robbie Groenewoudt 2 (compiled model: fully qualified type names #39860, deterministyczny model ID #39856), Jeremy Morren 2, Aykut Cıncık 2, JoasE 2; 16 osób po 1.

### sqlserver — H=66, A=17, osoby=23, top=31,8%, co-auth=1,5% (1/66), 0 proza-only

| Osoba         | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                      |
| ------------- | ---------: | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shay Rojansky | 21 (31,8%) | 2025-12-28..2026-10-20 | Powierzchnia providera (`src/EFCore.SqlServer/Extensions` 25, Properties 8, Infrastructure 7): compat level 160 (#38199), vector search (#38144/#38075), full-text catalog/index (#37652), temporal period properties (#38110), DateTimeOffset translations (#38076), pre-v11 API (#38145)         |
| Andriy Svyryd | 20 (30,3%) | 2026-03-03..2026-12-17 | Infrastruktura/abstrakcje providera: `Contains` false positives dla kolekcji parametrów (#39879), typed vector nulls w batch insert (#39889), reset poola połączeń (#39878), JSON config (#39483), API review (#39888), testy Azure SQL (#39360), ostrzeżenie o scalar-mapped collections (#39664) |
| Jeremy Morren |   4 (6,1%) | 2026-10-30..2026-11-23 | Deferrable FK (#39443), complex properties on owned types (#39522), filtr discriminatora dla table-splitting TPH (#39528), complex JSON/compiled model (#39448)                                                                                                                                    |
| İlker amca    |   2 (3,0%) | 2026-11-18..2026-12-11 | `char.ToString()`→nvarchar(1) (#39969), sub-sekundowy TimeSpan command timeout (#39655)                                                                                                                                                                                                            |

Poza top 4: 15 osób po 1 commicie, m.in. eythalia (throttling retry delay #39669), Cheena Malhotra (revert Application Name injection #39700), Dhananjay Aggarwal (testy Find #39950).

### cosmos — H=46, A=14, osoby=11, top=50,0%, co-auth=0,0% (0/46), 5 proza-only

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------: | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd  | 23 (50,0%) | 2026-02-03..2026-12-16 | `test/EFCore.Cosmos.FunctionalTests` (25), `src/EFCore.Cosmos/Extensions` (15), Infrastructure (5): context-aware converters (#39893), JSON config (#39483), session tokens/konflikty (w tym skipy testów na Linux emulator #39776/#38808), proza skilla `cosmos-provider` (6), linki docs complex types (#38717) |
| JoasE          |  9 (19,6%) | 2025-12-18..2026-07-17 | Modernizacja serializacji Cosmos w query/materializer/update (#38662/#38550/#38024), complex properties (model building/query/binding #37919/#37577/#37400), session tokens (#37941), usunięcie file-based seeding (#38005)                                                                                       |
| Shay Rojansky  |  6 (13,0%) | 2026-02-12..2026-04-26 | Test infra: Linux emulator (#38088), non-shared test classes (#37681), skip testu (#37706), usunięcie `SqlExpressionVisitor` (#37927), pre-v11 API (#38145), walidacja modelu (#37646)                                                                                                                            |
| Arthur Vickers |   1 (2,2%) | 2026-12-09..2026-12-09 | Null vs empty owned JSON collections (#39630) w infrastrukturze/testach Cosmos                                                                                                                                                                                                                                    |

Poza tym 7 osób po 1 commicie (w sumie 11 autorów): Dhananjay Aggarwal, Nikolay Zdravkov, Jeremy Morren, İlker amca, Christopher Jolly, Muneeb Mughal, Giulio Caprino.

### sqlite-adonet — H=51, A=12, osoby=18, top=27,5%, co-auth=3,9% (2/51), 5 proza-only

| Osoba            | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ---------: | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| İlker amca       | 14 (27,5%) | 2026-10-08..2026-12-11 | Edge case'y `Microsoft.Data.Sqlite`: kwalifikacja kolumn w `GetSchemaTable` (#39966), ponowna rejestracja funkcji o tej samej nazwie (#39965), rozwijanie `DataDirectory`+separator (#39851), stale changes dla statements zwracających wiersze (#39850), `SqliteParameter.Size` dla string/binary (#39793), nullable enum w `GetFieldValue<T>` (#39792), milisekundy DateTime/TimeOnly jako REAL (#39791), ujemne timeouty (#39657) |
| Andriy Svyryd    | 10 (19,6%) | 2026-03-06..2026-12-16 | Infra repo + proza skilla `sqlite-adonet` (5) + API review (#39888): reset busy dla write statements (#39948), usunięcie wewnętrznej zależności xUnit, testy Helix (#39635), eval harness (#39002), Deactivate na usuniętym handle (#38574)                                                                                                                                                                                          |
| Alaric Dailey    |  6 (11,8%) | 2026-10-09..2026-10-22 | Żywotność readera i schema collections: reader po dispose command (#39337), brak obcinania przy Size=0 (#39377), limit kopiowania w `GetValues` (#39354), `GetOrdinal` dla nieznanej nazwy (#39353), schema metadata/collections (#39219/#39188)                                                                                                                                                                                     |
| Huzaifa Iftikhar |   3 (5,9%) | 2026-09-11..2026-09-14 | Obsługa błędów/transakcji: kolumna bez tabeli (#38976), nieukończony późniejszy statement/busy commit (#38971), rollback hook na zamykanym handle (#38880)                                                                                                                                                                                                                                                                           |

Poza top 4: Sebastian Öberg 2 (pooling połączeń z nierozliczonymi transakcjami #39083, #39009), Joel Verhagen 2 (binding Memory/ReadOnlyMemory #37485, raw span #37436); 10 osób po 1.

### change-tracking — H=35, A=18, osoby=12, top=51,4%, co-auth=0,0% (0/35), 4 proza-only

| Osoba                | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ---------: | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd        | 18 (51,4%) | 2026-01-06..2026-12-16 | `src/EFCore/ChangeTracking` (58): stack overflow przy cascade delete (#39882), context-aware converters (#39893), `INavigation.IsNullable`/field-changed convention (#39971), utrata danych JSON complex collections przed DetectChanges (#39778), dodane owned refs przy tracking queries (#39736), proza skilla `change-tracking` (4) |
| Arthur Vickers       |  4 (11,4%) | 2026-06-11..2026-12-09 | Zdrowie stanu trackera: czysty kontekst po nieudanym trackowaniu (#39614), słabe referencje do detached entries (#38387), many-to-many loader factory (#38411), null vs empty owned JSON collections (#39630)                                                                                                                           |
| Tanzim Hossain Romel |   3 (8,6%) | 2025-12-23..2026-06-27 | Błędy complex properties: `OriginalValues.ToObject` dla dodanych complex collections (#38493), reload gdy nullable complex property jest null (#37560), `ON DELETE SET DEFAULT` (#37380)                                                                                                                                                |
| İlker amca           |   2 (5,7%) | 2026-09-23..2026-12-11 | `SetValues` dla wymaganego zagnieżdżonego complex property (#39968), invariant culture dla DateOnly/DateTime/DateTimeOffset                                                                                                                                                                                                             |

Poza top 4: 8 osób po 1 commicie, m.in. Bart Koelman (#39886 walidacja null-collection), AsadIqbal-Software Engineer (#39385 local view bindings), Phil Carbone (#39014 wymagane kolekcje nieobecne w JSON).

### analyzers-apicompat — H=16, A=6, osoby=3, top=68,8%, co-auth=6,3% (1/16), 2 proza-only

| Osoba         | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                                                                                                                                                           |
| ------------- | ---------: | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Andriy Svyryd | 11 (68,8%) | 2026-01-08..2026-09-30 | Narzędzie/workflow ApiChief (`eng/Tools/ApiChief` 35, `test/EFCore.ApiBaseline.Tests` 16): format baseline'ów (#39122, #38116), format diffu/komentarza (#38100, #38084), bramka CI na niezbaselinowanych zmianach API (#38089), diff generation (#38270), klucze/indeksy przez complex types (#38192), proza skilla `run-apichief` (4) |
| Shay Rojansky |  3 (18,8%) | 2025-12-31..2026-04-21 | Testy analizatorów i obsolete interpolowanych API SQL (#37576), naprawa/re-enable testów (#37427), konsolidacja workflow CI (#38147)                                                                                                                                                                                                    |
| Maxwell       |  2 (12,5%) | 2026-05-04..2026-06-08 | Nowe analizatory: EF1003 `string.Format`/`Concat` w raw SQL (#38208), EF1004 `ToAsyncEnumerable` na `IQueryable` (#38218)                                                                                                                                                                                                               |

### sqlite — H=25, A=8, osoby=15, top=28,0%, co-auth=4,0% (1/25), 0 proza-only

| Osoba         | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                                  |
| ------------- | ---------: | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shay Rojansky |  7 (28,0%) | 2025-12-28..2026-04-28 | Test infra i powierzchnia: cytowanie nazw collations (#37463), complex types TPC/owned JSON (#37410/#37363), non-shared klasy testowe (#37681), walidacja modelu (#37646), strip CAST (#38156) |
| Andriy Svyryd |  3 (12,0%) | 2026-06-19..2026-12-16 | Context-aware value converters (#39893), linki docs complex types (#38717), oznaczanie encji jako unchanged po dopasowaniu z DB (#38452)                                                       |
| Jeremy Morren |  3 (12,0%) | 2026-10-30..2026-11-20 | Complex properties on owned types (#39522), filtr discriminatora TPH table-splitting (#39528), complex JSON/compiled model (#39448)                                                            |
| Aykut Cıncık  |   1 (4,0%) | 2026-12-12..2026-12-12 | Tłumaczenie memberów/operatorów TimeSpan (#39739)                                                                                                                                              |

Poza top 4: 11 osób po 1 commicie, m.in. Arthur Vickers (#39577 indeksy po wyrażeniach), Omri Klein (#39100 eksperymentalny ExecuteMerge), Jiri Cincura ↹ (#39953 clamp ujemnych limitów), İlker amca, Tanzim Hossain Romel.

### proxies — H=3, A=2, osoby=2, top=66,7%, co-auth=0,0% (0/3)

| Osoba          | H (udział) | Okres                  | Grupy tematów                                                                                                                                                                |
| -------------- | ---------: | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arthur Vickers |  2 (66,7%) | 2026-12-11..2026-12-16 | Guardrails proxy: wyjątek dla proxy properties z setterami nie do nadpisania (#39592), nawigacji z accessorami nie do nadpisania (#39591); testy `test/EFCore.Proxies.Tests` |
| Andriy Svyryd  |  1 (33,3%) | 2026-03-13..2026-03-13 | Drobne poprawki proxy znalezione przez Copilota (#37916)                                                                                                                     |

## Koncentracja względem bazy

Reguła 6 fałszywych sygnałów: `humans_in_window` = 118 >> 3, więc stosujemy bazę zespołową: **udział najaktywniejszej osoby we wszystkich ludzkich commitach = Andriy Svyryd 186/710 = 26,2%** (top 3 = 49,0%, top 5 = 57,6%).

Progi (`inference` na podstawie reguły kontraktu „większość ORAZ znacznie powyżej udziału zespołowego”): skoncentrowane = top > 50% commitów ludzkich możliwości i zarazem ≈ ≥2× bazy (> ~52%); udział liczony na commitach **kodowych** (bez commitów tylko-proza, reguła 8), z wartością surową w nawiasie.

| Możliwość             |   H | Osoby | Top (kod / surowo)          | Udział kodowy | ×baza | Werdykt                                                                                        |
| --------------------- | --: | ----: | --------------------------- | ------------: | ----: | ---------------------------------------------------------------------------------------------- |
| `analyzers-apicompat` |  16 |     3 | Andriy Svyryd 9/14 (11/16)  | 64,3% (68,8%) | 2,45× | **skoncentrowana** (mała próba: 14 commitów kodowych, 3 osoby)                                 |
| `proxies`             |   3 |     2 | Arthur Vickers 2/3          | 66,7% (66,7%) | 2,54× | skoncentrowana nominalnie — próba 3 commitów / 2 osób, sygnał mechaniczny (małe n), nie ryzyko |
| `change-tracking`     |  35 |    12 | Andriy Svyryd 14/31 (18/35) | 45,2% (51,4%) | 1,72× | nie (surowo większość znika po wyłączeniu 4 commitów prozy skilla)                             |
| `cosmos`              |  46 |    11 | Andriy Svyryd 18/41 (23/46) | 43,9% (50,0%) | 1,68× | nie (surowo dokładnie połowa, po prozie poniżej)                                               |
| `update`              |  82 |    22 | Andriy Svyryd 31/76 (37/82) | 40,8% (45,1%) | 1,56× | nie                                                                                            |
| `model-building`      |  76 |    20 | Andriy Svyryd 29/73 (32/76) | 39,7% (42,1%) | 1,52× | nie                                                                                            |
| `storage-types`       |  66 |    22 | Andriy Svyryd 21/66         |         31,8% | 1,21× | nie                                                                                            |
| `sqlserver`           |  66 |    23 | Shay Rojansky 21/66         |         31,8% | 1,21× | nie                                                                                            |
| `sqlite-adonet`       |  51 |    18 | İlker amca 14/46            |         30,4% | 1,16× | nie                                                                                            |
| `migrations`          |  74 |    25 | Andriy Svyryd 20/68 (26/74) | 29,4% (35,1%) | 1,12× | nie                                                                                            |
| `scaffolding`         |  69 |    24 | Andriy Svyryd 19/65 (23/69) | 29,2% (33,3%) | 1,12× | nie                                                                                            |
| `design-tools`        |  73 |    25 | Andriy Svyryd 19/67 (25/73) | 28,4% (34,2%) | 1,08× | nie                                                                                            |
| `sqlite`              |  25 |    15 | Shay Rojansky 7/25          |         28,0% | 1,07× | nie                                                                                            |
| `query`               | 319 |    66 | Shay Rojansky 66/313        |         21,1% | 0,80× | nie — rozproszona (poniżej bazy zespołowej)                                                    |

- `evidence` — żadna możliwość nie ma jednego autora ludzkiego w oknie (zero „only one person has ever touched”); najmniejsze zespoły: `proxies` 2 osoby (3 commitów), `analyzers-apicompat` 3 osoby (16 commitów), `inmemory` 6 osób (11 commitów, poza obszarami).
- Reguła 4 (wspólna przyczyna): ta sama wiązka cross-cutting commitów Andriy'ego pojawia się w tematach większości obszarów (`#39893` context-aware converters, `#39483` JSON reader/writer config, `#39891` domyślne nazwy kolumn JSON, `#39888` API review, `#39971` `INavigation.IsNullable`), więc jego udział w `query`/`model-building`/`storage-types`/`update`/`migrations`/`scaffolding`/`design-tools` częściowo pochodzi z jednego zestawu zmian liczonym w każdej możliwości osobno — nie z osobnej pracy w każdej z nich (`inference`, potwierdzone powtórzonymi tematami w blokach autorów).
- Reguła 7: 677 commitów botów wykluczonych; 8 commitów mass (wszystkie Andriy Svyryd: XUnit v3, cleanup src/test, nullability, StyleCop; 4411 wpisów) wykluczonych — ich brak w licznikach zapobiega zawyżeniu jego udziału i „spilloverowi” (reguła 12). 217 commitów `Copilot` to aktywność, nie osoba.
- Reguła 8: commity wyłącznie-proza (`.agents/skills/**`) per możliwość: `query` 6, `update` 6, `design-tools` 6, `migrations` 6, `cosmos` 5, `sqlite-adonet` 5, `scaffolding` 4, `change-tracking` 4, `model-building` 3, `analyzers-apicompat` 2 (z 16), `docs` 14. Traktowane jako dyskusja, wyłączone z udziałów kodowych; to głównie proza skilli/evals Andriy'ego.
- Reguła 5: tematy typu „Fix …” w `sqlite-adonet`/`query` odzwierciedlają iteracyjny charakter pracy nad edge case'ami, nie służą do rankingowania ryzyka.

## Współautorstwo agentów

`evidence` — globalnie: 217 commitów autorstwa `Copilot` = 23,4% z 927 commitów zliczonych (13,5% z 1612 surowych nie-merge w oknie); wg kontraktu ~17% zmian zliczonych (1223/7222). Ludzkie commity z trailerem agenta: **41/710 = 5,8%** (kategorie kontraktu); z rozszerzonym regexem 42/710 = 5,9% (jeden dodatkowy `Claude Code` w `docs`). Trailer nie zmienia autorstwa ludzkiego — kontekst, nie filtr.

| Możliwość             |   H |   A | A / (H+A) | co-auth agenta (H) |       udział | proza-only |
| --------------------- | --: | --: | --------: | -----------------: | -----------: | ---------: |
| `query`               | 319 |  61 |     16,1% |                 13 |         4,1% |          6 |
| `model-building`      |  76 |  31 |     29,0% |                  0 |         0,0% |          3 |
| `storage-types`       |  66 |  15 |     18,5% |                  5 |         7,6% |          0 |
| `update`              |  82 |  21 |     20,4% |                  2 |         2,4% |          6 |
| `design-tools`        |  73 |  35 |     32,4% |                  2 |         2,7% |          6 |
| `migrations`          |  74 |  33 |     30,8% |                  1 |         1,4% |          6 |
| `scaffolding`         |  69 |   7 |      9,2% |                  3 |         4,3% |          4 |
| `sqlserver`           |  66 |  17 |     20,5% |                  1 |         1,5% |          0 |
| `cosmos`              |  46 |  14 |     23,3% |                  0 |         0,0% |          5 |
| `sqlite-adonet`       |  51 |  12 |     19,0% |                  2 |         3,9% |          5 |
| `change-tracking`     |  35 |  18 |     34,0% |                  0 |         0,0% |          4 |
| `analyzers-apicompat` |  16 |   6 |     27,3% |                  1 |         6,3% |          2 |
| `sqlite`              |  25 |   8 |     24,2% |                  1 |         4,0% |          0 |
| `proxies`             |   3 |   2 |     40,0% |                  0 |         0,0% |          0 |
| _inmemory (kontekst)_ |  11 |   6 |     35,3% |                  0 |         0,0% |          0 |
| _platform (bucket)_   | 137 |  39 |     22,2% |                 23 |        16,8% |          0 |
| _shared (bucket)_     | 157 |  51 |     24,5% |                  6 |         3,8% |          0 |
| _docs (bucket)_       |  19 |   2 |      9,5% |  1 (2 rozszerzone) | 5,3% (10,5%) |         14 |

Najwyższy udział aktywności agenta: `proxies` 40,0% (2 commity), `change-tracking` 34,0%, `design-tools` 32,4%, `migrations` 30,8%, `model-building` 29,0%, `analyzers-apicompat` 27,3%; najniższy: `scaffolding` 9,2%. Najwyższy udział ludzkich commitów ze współautorem agentem: `storage-types` 7,6% (5), `analyzers-apicompat` 6,3% (1), `scaffolding` 4,3% (3), `query` 4,1% (13), `sqlite` 4,0% (1); w `model-building`, `cosmos`, `change-tracking`, `proxies` 0%.

## Implikacje

`inference` — kogo zapytać przed zmianą danego rodzaju (na podstawie tematów i ścieżek z tabel powyżej) oraz które PR-y przeczytać:

| Przed zmianą w…                           | Zapytaj (obszar pracy)                                                                                                                                                              | PR-y do przeczytania (z tematów)                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `query` — tłumaczenia providerów, joiny   | Shay Rojansky (FULL OUTER JOIN, NULLIF, compat level), İlker amca (SQL Server/SQLite tłumaczenia), Jiri Cincura ↹ (JSON_CONTAINS, FromSql, release/11.0)                            | #37633/#38340, #39879, #39715/#39806, #39853, #39496, #39918             |
| `query` — pipeline relacyjny/JSON/GroupBy | Andriy Svyryd (pipeline, konwertery, JSON), pobocznie Benedict O'Donovan (agregacje GroupBy/window, nullability joinów), Aykut Cıncık (date/time SQLite, GROUPING SETS)             | #39893, #39483, #39240, #39693, #39962, #39853                           |
| `model-building`                          | Andriy Svyryd (metadane, JSON config, konwencje), Shay Rojansky (metadane SQL Server: full-text/vector/temporal), Arthur Vickers (poprawność FK/indeksów)                           | #39483, #39893, #39971, #37652, #37538, #39652                           |
| `storage-types`                           | Andriy Svyryd (mapowanie, pooling, JSON), İlker amca (konwersje enumów/kultura), JoasE (serializacja Cosmos), Shay Rojansky (JSON_CONTAINS/typy JSON)                               | #39794, #39228, #39069, #39878/#39889, #38662, #37562                    |
| `update` — SaveChanges/JSON/complex       | Andriy Svyryd (pipeline relacyjny, JSON complex collections), JoasE (Cosmos update pipeline), Shay Rojansky (BulkUpdates/ExecuteUpdate)                                             | #39778, #39736, #38010/#38056, #38007, #38024, #39727                    |
| `design-tools` — CLI/PMC/design-time      | Arthur Vickers (ef/dotnet-ef, `--output-dir`, bundling), Andriy Svyryd (design-time, API review), Shay Rojansky (SQL Server design-time), İlker amca (CSharpHelper)                 | #39567, #39565, #38456, #39325, #38144, #39381, #38711                   |
| `migrations` — snapshoty/operacje         | Andriy Svyryd (locking, snapshoty, full-text), Shay Rojansky (SQL Server migracje), Arthur Vickers (`--output-dir`, filtrowane FK), İlker amca (SQL Server migration SQL)           | #39868, #39650, #39325, #38050, #39565, #39574, #39854, #39384, #39157   |
| `scaffolding` — reverse engineering       | Andriy Svyryd (scaffolding core), Shay Rojansky (powierzchnia SQL Server), Arthur Vickers (reguły FK/indeksów), İlker amca (literały domyślne); Robbie Groenewoudt (compiled model) | #39917, #39881, #39265, #39633, #39574, #39577, #39860/#39856            |
| `sqlserver`                               | Shay Rojansky (funkcje providera: compat, vector, full-text, temporal), Andriy Svyryd (infrastruktura/abstrakcje), Jeremy Morren (deferrable FK, TPH table-splitting)               | #38199, #38144/#38075, #37652, #39879, #39889, #39878, #39443, #39528    |
| `cosmos`                                  | JoasE (serializacja, complex properties), Andriy Svyryd (testy, extensions, session tokens), Shay Rojansky (test infra)                                                             | #38662/#38550/#38024, #37919/#37577/#37400, #37941, #39776/#38808        |
| `sqlite-adonet`                           | İlker amca (szeroki przegląd edge case'ów API), Alaric Dailey (reader/schema collections), Huzaifa Iftikhar (błędy/transakcje), Sebastian Öberg (pooling)                           | #39966/#39965/#39791, #39337/#39188, #38976/#38971/#38880, #39083/#39009 |
| `change-tracking`                         | Andriy Svyryd (cascade, DetectChanges/JSON), Arthur Vickers (stan trackera, słabe referencje), Tanzim Hossain Romel (complex properties)                                            | #39882, #39778, #39614, #38387, #38493, #37560                           |
| `analyzers-apicompat`                     | Andriy Svyryd (ApiChief/baseline/CI), Shay Rojansky (analizatory/obsolete API), Maxwell (nowe EF1003/EF1004)                                                                        | #38089, #38270, #39122, #38116, #37576, #38208, #38218                   |
| `sqlite`                                  | Shay Rojansky (powierzchnia, complex types TPC), Jeremy Morren (owned complex properties), Aykut Cıncık (TimeSpan)                                                                  | #37463, #37410, #39522, #39528, #39739                                   |
| `proxies`                                 | Arthur Vickers (guardrails proxy) — 3 ludzkie commity w oknie, pytaj też zespół `@dotnet/efteam`                                                                                    | #39591, #39592                                                           |

- Cross-cutting: przed zmianą w jednym z obszarów przeczytaj raz wiązkę Andriy'ego (`#39893`, `#39483`, `#39891`, `#39888`, `#39971`) — te same commity zasilają query/model-building/storage-types/update/migrations/scaffolding/design-tools (reguła 4).
- `evidence` — formalne ownership z `.github/CODEOWNERS`: `*` → `@dotnet/efteam`; ścieżki build/infra (`/azure-pipelines*.yml`, `/global.json`, `/eng/`, `/.github/`, `/.config/`, `/NuGet.config`, `Directory.Build.*`, `Directory.Packages.props`, `/github-merge-flow.jsonc`) → `@AndriySvyryd @wtgodbe`; `/.agents/` i `/benchmark/` → `@dotnet/efteam`. Brak per-możliwościowych ownerów — CODEOWNERS nie odpowiada na pytanie „kogo zapytać o query vs migrations”.

## Niewiadome

- `unknown` — kto jest nadal w zespole / formalne przypisanie per możliwość: historia okna pokazuje aktywność, nie zatrudnienie ani właścicieli; CODEOWNERS daje tylko wspólny `@dotnet/efteam` i build/infra dla `@AndriySvyryd`/`@wtgodbe`.
- `unknown` — aktywność recenzentów i dyskusje PR: nie mierzone w tym źródle (autorstwo ≠ review); do weryfikacji w innych dowodach mapy.
- `unknown` — mapowanie wszystkich nazw wyświetlanych na handle GitHub poza `@AndriySvyryd`, `@wtgodbe`, `@dotnet/efteam`; `gh` jest dostępne (bez instalacji) i mogłoby to uzupełnić przez `gh api` w przyszłości, jeśli wymagane.
- `unknown` — semantyka trailerów `Co-authored-by` (czy agent napisał kod, czy tylko zasugerował) — potraktowane wyłącznie jako kontekst.
- `unknown` — kompletność scalenia tożsamości: 3 scalenia wg kontraktu; 5 nazw wyświetlanych ma po 2 e-maile (`Andriy Svyryd`, `Cheena Malhotra`, `Tanzim Hossain Romel`, `Jan Jones`, `Shady Nagy`) i zwija się pod jedną nazwą `%aN`; ewentualne pary o różnych nazwach i e-mailach pozostają nieznane.
- `unknown` — czy proza w `.agents/skills/**` (m.in. `query-pipeline`, `update-pipeline`, `migrations`, `tooling`, `cosmos-provider`, `sqlite-adonet`, `run-apichief`) odzwierciedla decyzje projektowe czy jest szablonem/ewaluacją; wliczona do dyskusji i wyłączona z udziałów kodowych.
- `unknown` — `inmemory` (low, poza obszarami: 11 H / 6 A / 6 autorów, top Andriy 4) i `unmapped` (4 zmiany w 4 commitach: usunięty stub `src/stubs/EFCore.Design.csproj` ×2, `src/Directory.Build.props`, `EFCore.slnx.DotSettings`) nie były rozwijane per autor.
- `unknown` — długi ogon (autorzy 1-commitowi, np. w `query` 62 osoby ≤ 6 commitów, w `sqlite-adonet` 10 osób po 1) — intencja/trwałość wkładu nie wynika z logu.

## Polecenia

- `git -c core.quotepath=off rev-parse HEAD`; `git -c core.quotepath=off status --short`; `git -c core.quotepath=off log --since=2025-12-18 --no-merges --format="%an" HEAD | Group-Object ...`
- `git -c core.quotepath=off ls-files | Select-String -Pattern 'CODEOWNERS|OWNERS'` + odczyt `.github/CODEOWNERS` (potwierdzenie formalnego ownership)
- `node context/map/.work/coverage.mjs` (kontrola liczb kontraktu: 927/217/7222/4 unmapped)
- `node context/map/.work/people-scan.mjs > context/map/.work/people-scan.txt` (autorzy per możliwość: 710 H, 118 ludzi, baza 26,2%)
- `node context/map/.work/people-diag.mjs`; `people-names.mjs`; `people-extra.mjs` (współautorstwo agentów, proza); `people-codeonly.mjs` (udziały kodowe); `people-trailer-check.mjs` (41 vs 42); `node -e` (top3/top5, sumy)
