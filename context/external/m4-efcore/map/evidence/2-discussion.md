# Evidence: discussion

**Źródła i zakres** `evidence`

- Repo: `C:\Repositories\external\efcore` (`dotnet/efcore`), okno `2025-12-18..2026-12-18`, HEAD `e8b2fabdf0` (z `scan-contract.md`).
- Git: `.work/git-log.txt` (1612 commitów non-merge; 927 policzonych po botach/mass/noise), `commits.tsv`, `capabilities.tsv`, `noise-regexes.txt`, reguły z `coverage.mjs`.
- Forge: `gh` read-only (GraphQL `search`, `type:ISSUE is:pr|is:issue`), 13 miesięcznych chunków, każdy `fetched == searchCount` (max 281 PR-ów, max 91 zgłoszeń w chunku) — limit ~1000 wyników nie osiągnięty. Węzły `reviews`/`comments` pobrane `first:100`; max w danych 89 recenzji / 22 komentarze — brak ucięcia. Nie pobierano list plików per PR.
- PR-y utworzone w oknie: **1932** (MERGED 1617, CLOSED 234, OPEN 81). **817** zmapowanych przez git (temat `(#N)` → pliki commita → capabilities; wszystkie MERGED). **1115** niezmapowanych: boty 878 (`dotnet-maestro` 363, `dependabot` 324, `github-actions` 144, `vseanreesermsft` 27, `dotnet-bot` 10, `dotnet-release-bot` 10), agent `copilot-swe-agent` 52, ludzie 185 (81 closed-unmerged, 77 open, 27 merged — głównie PR-y mass-commitów/release-merge wykluczone z git). 851 numerów PR w git ogółem; 34 z nich utworzono przed oknem.
- Zgłoszenia utworzone w oknie: **700** (OPEN 163, CLOSED 537). Repo **nie ma etykiety `bug`**; najbliższy zamiennik to `regression` (55 zgłoszeń, w tym 5 otwartych). Atrybucja zgłoszeń: heurystyka etykieta→capability z priorytetem cechy nad providerem + słownik tytułów (489 etykieta, 111 tytuł); **600/700 (85.7%)** przypisane, **100 (14.3%, w tym 3 otwarte)** nieprzypisane. To `inference`, nie mapowanie plikowe.
- Przypisanie PR: 817 PR-ów → 1545 par PR×capability (PR wieloobszarowe liczą się w każdej możliwości).

## Buzz per capability

Kolumny: `commity` = policzone commity z git (w nawiasie fix-like % wg heurystyki kontraktu, sygnał mechaniczny); `PR` = PR-y utworzone w oknie zmapowane przez git→forge; `bez merge` = per capability `unknown` (patrz Friction/Unknowns — brak commita = brak mapowania plików); `recenzje` = PR-y z ≥1 ludzkim APPROVED / CHANGES_REQUESTED; zdarzenia APPROVED / CHANGES_REQUESTED (boty wykluczone); `rewerty` = regex kontraktu `^Revert|revert:`; `otwarte` = otwarte zgłoszenia z okna (w tym z etykietą `regression`); `proza` = zmiany `.md`/skill w oknie (reguła 8); `markery` = liczba i na 1000 linii (po filtrze szumu).

| capability            | commity (fix-like %) | PR (git→forge) | bez merge | recenzje: PR appr/chg; zdarzenia appr/chg |                 rewerty | otwarte (regression) | proza | markery (/1000 linii) |
| --------------------- | -------------------: | -------------: | --------- | ----------------------------------------: | ----------------------: | -------------------: | ----: | --------------------: |
| `query`               |          380 (29.5%) |            337 | unknown   |                              337/8; 415/8 | 0 (+1 `[release/11.0]`) |               94 (3) |    11 |            278 (0.49) |
| `update`              |          103 (24.3%) |             91 | unknown   |                               91/6; 115/6 |                       0 |                8 (1) |     7 |             10 (0.10) |
| `change-tracking`     |           53 (37.7%) |             47 | unknown   |                                47/2; 63/2 |                       0 |                2 (0) |     4 |             10 (0.11) |
| `model-building`      |          107 (28.0%) |             96 | unknown   |                               96/4; 118/4 |                       1 |               21 (0) |     5 |             23 (0.09) |
| `migrations`          |          107 (29.9%) |            106 | unknown   |                              106/5; 128/5 |                       1 |                7 (0) |     8 |             30 (0.32) |
| `scaffolding`         |           76 (18.4%) |             67 | unknown   |                                67/3; 76/3 |                       1 |                3 (0) |     4 |              4 (0.10) |
| `design-tools`        |          108 (16.7%) |            107 | unknown   |                              107/5; 138/5 |                       0 |                7 (0) |    14 |              8 (0.25) |
| `storage-types`       |           81 (22.2%) |             76 | unknown   |                                76/1; 96/1 |                     1 † |                0 (0) |     0 |             38 (0.57) |
| `sqlserver`           |           83 (18.1%) |             79 | unknown   |                                79/1; 95/1 |                     1 † |                0 (0) |     4 |              5 (0.07) |
| `sqlite`              |           33 (15.2%) |             31 | unknown   |                                31/1; 39/1 |                       0 |                2 (0) |     3 |              0 (0.00) |
| `sqlite-adonet`       |            63 (9.5%) |             60 | unknown   |                                60/4; 77/6 |                       0 |                4 (1) |     6 |              8 (0.40) |
| `cosmos`              |           60 (16.7%) |             55 | unknown   |                                55/3; 68/3 |                       0 |                6 (0) |     8 |              7 (0.34) |
| `inmemory`            |           17 (29.4%) |             16 | unknown   |                                16/1; 19/1 |                       0 |                0 (0) |     1 |              0 (0.00) |
| `proxies`             |            5 (20.0%) |              5 | unknown   |                                  5/0; 5/0 |                       0 |                0 (0) |     1 |              0 (0.00) |
| `analyzers-apicompat` |            22 (4.5%) |             22 | unknown   |                                22/1; 25/1 |                       0 |                1 (0) |     7 |              1 (0.17) |
| `platform`            |          176 (14.2%) |            136 | unknown   |                              134/4; 165/4 |                       5 |                1 (0) |    51 |              3 (0.09) |
| `shared`              |          208 (19.7%) |            194 | unknown   |                              194/5; 239/5 |                       0 |                4 (0) |     6 |             38 (0.12) |
| `docs`                |           21 (19.0%) |             20 | unknown   |                                20/1; 22/1 |                       0 |                0 (0) |    85 |              0 (0.00) |
| `unmapped`            |             4 (0.0%) |              4 | unknown   |                                         — |                       0 |                    0 |     0 |              0 (0.00) |

- `†` jeden commit `f7bee10f63` (storage-types + sqlserver). `+1 [release/11.0]` = `67c83dea` nie łapie się na `^Revert|revert:` z kontraktu.
- Poziom PR (nie per capability): 815/817 zmapowanych PR-ów ma ≥1 ludzkie APPROVED; 995 APPROVED, 24 CHANGES_REQUESTED, 1763 COMMENTED (ludzkie), 2509 botowych COMMENTED. 42–66% zdarzeń w każdej możliwości pochodzi od jednego recenzenta (`AndriySvyryd`); przy 118 ludziach w oknie to koncentracja procesu przeglądu (`evidence` + `inference`).
- Zgłoszenia: 160 otwartych przypisanych + 3 nieprzypisane = 163; 5 otwartych `regression` wszystkie przypisane.

## Friction

**Rewerty** `evidence` (10 policzonych commitów: 5 w możliwościach biznesowych + 5 w `platform`; +3 rewerty botów wyłączone z liczenia)

- `query`: `67c83dea9e` (2026-12-14, `[release/11.0] Revert "Reuse a single-result subquery across its projected members" (#39952)`) — rewert #38502 (2026-06-30), po wcześniejszym #39107 "Fix and extend single-result subquery lifting" (2026-10-09); brak re-land w oknie. W oknie jest zamknięte zgłoszenie #39605 (regression/area-query) o regresji wydajności po #38502 — powiązanie `inference`.
- `model-building`: `040b072089` (2026-03-04, #37849) rewert #37781 "Fix complex property JSON column not marked nullable in TPH hierarchy" → **re-land następnego dnia** `6a7fa6163f` (2026-03-05, ten sam temat #37781) — para revert→re-land w 1 dzień.
- `migrations`: `554290fa1e` (2026-04-17, #38120) rewert `PRAGMA defer_foreign_keys`; po ~7 miesiącach `a60d27c27f` (2026-11-23) "Deferrable foreign keys (#39443)" — prawdopodobny re-land (`inference`).
- `scaffolding`: `d816afe261` (2026-02-05, #37634) rewert #37607 "Fix View Indexes not Scaffolded in Sql Server"; pierwotny `69eaf15020` tego samego dnia; brak re-land w oknie.
- `sqlserver` + `storage-types`: `f7bee10f63` (2026-11-17, #39700) rewert `Inject SQL Server Application Name in a more robust way (#37428)` z 2025-12-30; brak re-land.
- `platform` (5): `fe1cbbc95f` (revert wyłączenia testów Cosmos na release/10.0), `7bd0e750ef`, `275cb13858` (sync release/11.0 NuGet/eng), `cba71f3192` (NuGet.config), `a75f47502b` ("Revert some stuff") — głównie mechanika gałęzi release (patrz Mechanical signals).

**Drugie podejścia (≥3 commity fix-like w ≤7 dni, ta sama możliwość + pokrywający się katalog)** `evidence` (heurystyka tematów; klastry z `.work/discussion-git.out.txt`)

- `query`: **9 klastrów** — największe: **25** commitów 2026-11-16..12-17 (19× `test/EFCore.SqlServer.FunctionalTests/Query`, 17× `test/EFCore.Sqlite.FunctionalTests/Query`), **22** w 2026-09-26..11-05, **19** w 2026-03-13..04-20, 10 w 2025-12-22..2026-01-13, 10 w 2026-06, 9 w 2026-02. Najczęściej naprawiane pliki: `PrimitiveCollectionsQuerySqlServerTest.cs` 14, `...SqlServerJsonTypeTest.cs` 14, `PrimitiveCollectionsQuerySqliteTest.cs` 14, `ExpressionTreeFuncletizer.cs` 10, `RelationalShapedQueryCompilingExpressionVisitor...cs` 8.
- `migrations`: 4 klastry (7 commitów 2026-06-18..29; 3 w 10-01..08; 3 w 10-27..30; 3 w 12-01); `MigrationsModelDiffer.cs` 6.
- `model-building`: 4 klastry (4, 3, 5, 4 commity); `RelationalModel.cs` 7, `RelationalModelTest.cs` 8.
- `update`: 3 klastry — 7 commitów 2026-02-25..03-03 (`src/EFCore.Relational/Update`: TPH/owned/concurrency), 4 w 2026-03-23..04-08 (`ExecuteUpdate` SetProperty discard: #37975, #38007), 4 w 2026-10-28..11-02.
- `change-tracking`: 3 klastry 2026-02-06..03-24 wokół complex types/defaultów; `ChangeDetector.cs` 6, `InternalEntryBase.InternalComplexCollectionEntry.cs` 4.
- `design-tools`: 1 klaster 2026-06-03..18, 5 commitów — AOT build fork bomb (#38322, #38386, #38403; powiązane zgłoszenie #38087).
- `storage-types`: 1 klaster 2026-06-17..25 (4). `sqlserver` (1), `shared` (7), `inmemory` (1) to spillover tych samych commitów complex-types (reguła 12).
- 289 z 1612 surowych commitów ma prefiks `[release/...]` (backporty) — część klastrów to ten sam fix main+release, nie niezależne próby.

**Długo otwarte zgłoszenia** `evidence`

- 163 otwartych z 700 utworzonych w oknie: mediana wieku 90 dni, p25 18, p75 243, max 363 dni.
- 5 otwartych z etykietą `regression`: #38300 (212 dni, `update`, TPH discriminator), #38961 (97 dni, `query`, "EF10 Upgrade cause Regression in query times"), #39148 (76 dni, `sqlite-adonet`, RHEL 8 GLIBC), #39690 (30 dni, `query`, GroupBy/query filters), #39898 (15 dni, `query`, TPC NULL).
- Repo nie ma etykiety `bug` — liczby dotyczą `regression`, nie wszystkich defektów (`inference`).

**PR-y zamknięte bez merge** `evidence` (łącznie) / `unknown` (per capability)

- **234/1932 (12.1%)**: 81 autorów ludzkich, 51 agent (`copilot-swe-agent`), 102 boty. Na 81 ludzkich zamkniętych PR-ach 63 ludzkie zdarzenia recenzji (8 APPROVED, 7 CHANGES_REQUESTED).
- 81 otwartych PR-ów (77 ludzkich): 264 ludzkie zdarzenia recenzji (8 APPROVED, 9 CHANGES_REQUESTED).
- Brak mapowania per capability: brak commita w historii git, a list plików per PR nie pobierano (limit w briefie).

**Największe PR-y (linie z forge)** `evidence` z zastrzeżeniem

- #38256 330 829 linii (`copilot-swe-agent`; migrations/scaffolding/design-tools; generowany C#), #38041 57 248 (ApiChief + baseline'y API), #38440 50 315 (7 capabilities; type mapping generic), #38005 34 451 (Cosmos test seeding removal), #38116 29 416 (baseline'y API), #39522 20 343 (11 capabilities; complex properties on owned types). Wolumen linii to głównie baseline'y/generated i refaktory przekrojowe (reguły 1, 7, 12), nie ranking ryzyka.

## Planning attention

- **Brak** `context/changes/`, `context/archive/`, ADR/RFC/`decisions/` w śledzonych plikach (`git ls-files` — 0 trafień). `evidence`
- Artefakty planowania/prozy na HEAD: `.agents/skills/**` — 20 plików w 17 skillach; 10 skilli mapuje się przez `capabilities.tsv` na możliwości (`query-pipeline`, `update-pipeline`, `change-tracking`, `model-building`, `migrations`, `scaffolding`, `cosmos-provider`, `sqlite-adonet`, `tooling`→design-tools, `run-apichief`→analyzers-apicompat), 7 to proces (`code-review` + 3 referencje, `make-custom-agent`, `make-github-actions-workflow`, `make-instructions`, `make-skill`, `servicing-pr`, `triage`) → docs. Oraz `eng/harness-evaluation/**` (101 plików na HEAD, od 2026-09-18; ewaluacje tych samych skilli) i `.github/copilot-instructions.md`, `.github/workflows/pr-docs-check.md` → platform. `evidence`
- Zmiany prozy w oknie: **225 zmian `.md`/skill w 54 commitach** (plus 323 wpisów wszystkich plików `eng/harness-evaluation/**`, liczone do platform): docs 85, platform 51, design-tools 14, query 11, cosmos 8, migrations 8, update 7, analyzers-apicompat 7, sqlite-adonet 6, shared 6, model-building 5, scaffolding 4, change-tracking 4, sqlserver 4, sqlite 3, inmemory 1, proxies 1. `evidence`
- Korekty interpretacyjne: docs 85 to głównie skille procesowe (`make-skill` 9, `make-custom-agent` 7, `servicing-pr` 5, `triage` 5, `testing` 5); liczniki `shared`/`sqlserver`/`sqlite`/`inmemory`/`proxies` to jeden mechaniczny rename `src/*/PACKAGE.md`→`README.md` w #37826 (2026-03-03, reguła 11); część zmian `SKILL.md` (query, migrations, update, cosmos) wsiąka w commity fix (#39806, #39715, #39922). Najwięcej uwagi planistycznej ma **platforma** (harness-evaluation + copilot-instructions + workflow md), a z możliwości biznesowych **query, migrations, cosmos, design-tools, update**. `inference`

## Debt markers

`evidence` — `TODO|FIXME|HACK|XXX` na HEAD, tylko liczby (`git grep -c`); filtr szumu kontraktu wykluczył 652 pliki / 269 773 linie / 6 markerów. Po filtrze: **463 markery w 5865 plikach (1 746 926 linii) = 0.27/1000 linii**.

- Najwięcej: `query` 278 (0.49; 60% wszystkich markerów — uwaga: glob `src/**/Query/**` obejmuje też `src/EFCore.Design/Query/**`), `storage-types` 38 (0.57 — najwyższe na 1000 linii), `shared` 38 (0.12), `migrations` 30 (0.32), `model-building` 23 (0.09), `update` 10 (0.10), `change-tracking` 10 (0.11), `design-tools` 8 (0.25), `sqlite-adonet` 8 (0.40), `cosmos` 7 (0.34), `sqlserver` 5 (0.07), `scaffolding` 4 (0.10), `platform` 3 (0.09), `analyzers-apicompat` 1 (0.17); 0 w `sqlite`, `inmemory`, `proxies`, `docs`, `unmapped`.
- Top pliki: `test/EFCore.Cosmos.FunctionalTests/Query/OwnedQueryCosmosTest.cs` 21; `src/EFCore.Design/Query/Internal/LinqToCSharpSyntaxTranslator.cs` 12; `test/EFCore.Relational.Specification.Tests/Query/AdHocMiscellaneousQueryRelationalTestBase.cs` 12; `test/EFCore.SqlServer.FunctionalTests/Migrations/MigrationsSqlServerTest.cs` 12; `src/EFCore.Cosmos/Query/Internal/CosmosQueryableMethodTranslatingExpressionVisitor.cs` 11; `src/EFCore.Design/Query/Internal/PrecompiledQueryCodeGenerator.cs` 10.

## Mechanical signals

Demoted wg `false-signals.md` — nie mogą być podstawą rankingu ryzyka `inference`:

1. **Boty/agenci w recenzjach (reguła 7)**: 2509 botowych COMMENTED na zmapowanych PR-ach (głównie `copilot-pull-request-reviewer`, `copilot-swe-agent`, `github-code-quality`, `dotnet-policy-service`; 0 botowych APPROVED/CHANGES_REQUESTED) — wyłączone z ludzkich recenzji. PR-y botów (878) to głównie zależności/CI.
2. **Recenzje poza mapowaniem**: 1269 ludzkich zdarzeń recenzji na 1115 niezmapowanych PR-ach (880 APPROVED, 20 CHANGES_REQUESTED): 898 zdarzeń na 930 PR-ach bot/agent (zależności — 833 APPROVED), 371 na 185 ludzkich PR-ach (w tym 264 na otwartych, 63 na closed-unmerged) — nie da się ich przypisać plikowo.
3. **Rewerty platformy/release**: 5 z 10 rewertów w `platform` to sync `NuGet.config`/`eng/` i przełączniki CI release/10.0 (reguła 12/mechanika gałęzi), nie sygnał jakości możliwości.
4. **Backporty `[release/...]`**: 289/1612 surowych commitów; podwójnie liczone commity main+release zawyżają klastry "drugich podejść" (np. complex-types, AOT fork bomb, ExecuteUpdate SetProperty).
5. **Duże PR-y i linie**: #38256/#38041/#38116 to w dużym stopniu baseline'y/generated (lockstep z `ApiChief`/generatorem — reguła 1/3/7); #38440/#39522/#38302 to refaktory przekrojowe (7–11 capabilities) — spillover (reguła 12), nie "najbardziej ryzykowne PR-y".
6. **Proza/rename (reguła 8/11)**: docs 85 to skill'e procesowe; 15 zmian `src/*/README.md` pochodzi z jednego rename w #37826; `SKILL.md` często aktualizowane w commitach fix.
7. **Fix-like % (reguła 5)**: 4.5–37.7% to mechaniczny grep tematów (`fix|bug|revert|...`), nie miara zepsucia; `platform` (14.2%) to głównie iteracja CI; `shared`/`inmemory`/`sqlserver` zawyżone przez spillover complex-types.

## Unknowns

- **Zamknięte bez merge per capability**: `unknown` — 234 PR-y (81 ludzkich, 51 agenta, 102 boty) nie mają commita w git, więc nie mają mapowania plikowego; pełna atrybucja wymagałaby per-PR listy plików (`gh pr view --json files`), czego świadomie nie robiono masowo (limit briefu). To martwy punkt, nie "0".
- **Otwarte PR-y w oknie**: 81 (77 ludzkich) — również `unknown` per capability; 264 ludzkie zdarzenia recenzji (8 APPROVED) poza tabelą.
- **Zgłoszenia**: 100/700 (14.3%; 3 otwarte) nieprzypisane; mapowanie etykieta/słownik tytułów to `inference` (nie mapowanie plikowe). Brak etykiety `bug` — użyto `regression`; inne defekty bez etykiety są niewidoczne w tym wskaźniku.
- **PR-y utworzone przed oknem**, zmergowane w oknie: 34 numery PR z git nie występują w forge-owym `created:>=2025-12-18` (pominięte w statystykach forge, ale liczone w commitach/plikach).
- **Rozkład recenzji**: liczone są zdarzenia autorów ludzkich (review/comment); nie rozdzielono maintainerów od społeczności; komentarze triage (np. `AndriySvyryd` 42–66% zdarzeń) mogą zawyżać „recenzje" względem merytorycznych zatwierdzeń (przy 815/817 PR z APPROVED trudno o czysty wskaźnik).
- **Procesy produkcyjne**: telemetria/błędy produkcji poza zakresem i niewidoczne w repo; brak ADR/RFC/change-docs w repo — planowanie żyje w `.agents/skills` i `eng/harness-evaluation` (oraz poza repo).
- **Narzędzia**: `rg`/ast-grep niedostępne; użyto `git grep`, `Select-String`, skryptów node i `gh api graphql`. Do ewentualnej pełnej atrybucji closed-unmerged PR zalecany jest `gh pr view --json files` per PR (mała próba) albo klon refów PR — bez instalacji.

## Polecenia

- `node .work/coverage.mjs` (weryfikacja liczb kontraktu)
- `node .work/discussion-git.mjs` (git-log.txt + capabilities.tsv + noise-regexes.txt: PR-y, fix-like, rewerty, klastry, re-land)
- `node .work/discussion-gh-fetch.mjs prs|issues <from> <to> .work/gh-*.json` (13 chunków miesięcznych przez `gh api graphql`)
- `node .work/discussion-gh-analyze.mjs`, `node .work/discussion-review-split.mjs`, `node .work/discussion-unmapped.mjs` (agregacje forge/recenzji/niezmapowanych)
- `node .work/discussion-debt.mjs` (`git grep -c -I -E 'TODO|FIXME|HACK|XXX' HEAD`, `git ls-files -z`, liczenie linii plików)
- `node .work/discussion-prose.mjs` (proza/planning artifacts z policzonych commitów)
- `node .work/discussion-final.mjs` (konsolidacja tabel)
- `git -c core.quotepath=off ls-files ...` (artefakty prozy/planowania), `git status --porcelain`, `git -c core.quotepath=off log ...`, zapytania `node -e` do `commits.tsv`/`gh-*.json`
