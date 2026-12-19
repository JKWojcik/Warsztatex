# KOPIA — artefakty modułu 4 (10xArchitect) z repozytorium dotnet/efcore

> **To jest kopia.** Pliki w tym katalogu powstały 2026-12-18 w lokalnym klonie roboczym repozytorium
> [dotnet/efcore](https://github.com/dotnet/efcore) (commit `e8b2fabdf0`; okno analizy: 12 miesięcy od 2025-12-18)
> i zostały skopiowane tutaj 2026-12-19 bez zmian treści, żeby je zachować i móc podlinkować z raportu (formatowanie Markdown znormalizowane przez Prettier zgodnie z hookiem tego repo).

- **Źródło:** https://github.com/dotnet/efcore, commit `e8b2fabdf0`
- **Oryginalna lokalizacja:** katalog `context/` w lokalnym klonie roboczym dotnet/efcore (poza repozytorium upstream — te pliki nie są częścią dotnet/efcore)
- **Kopia:** `context/external/m4-efcore/` w tym repozytorium (Warsztatex); pliki skopiowane bez zmian treści (przed formatowaniem zweryfikowane hashem 1:1 z oryginałem)
- **Uwaga o ścieżkach:** wszystkie ścieżki w cytatach wewnątrz artefaktów (`src/EFCore/...`, `test/...`) oraz odwołania do `context/map/...` odnoszą się do repozytorium **dotnet/efcore**, nie do Warsztatex.

## Mapowanie na lekcje modułu 4

| Lekcja | Artefakt                                     | Pliki                                                                                                 |
| ------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| L2     | Mapa repozytorium                            | `map/repo-map.md`, `map/evidence/{1-history,2-discussion,3-structure,4-people}.md`                    |
| L3     | Research przepływu `query-translation-flow`  | `changes/query-translation-flow/{change.md,research.md}`                                              |
| L4     | Plan refaktoryzacji `refactor-opportunities` | `changes/refactor-opportunities/{change.md,research.md,plan.md,plan-brief.md,reviews/plan-review.md}` |

## Czego tu nie ma

- `map/.work/` — surowe dane robocze (93 pliki, ~7,1 MB) zostały w oryginalnym klonie EF Core.
- Szablonowe README z `context/{archive,foundation,changes}` klonu EF Core.
- Artefakty L5 (`context/domain/*`) — powstały bezpośrednio w Warsztatex, nie są kopią.

## Powiązane

- Raport modułu 4: [`context/architect-report.md`](../../architect-report.md)
