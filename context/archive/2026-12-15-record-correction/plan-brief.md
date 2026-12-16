# Poprawianie zapisanych danych (S-05) — plan brief

> Full plan: `context/changes/record-correction/plan.md`

## What & Why

Właściciel warsztatu musi móc poprawić zapisane dane klienta, auta i usługi — dziś aplikacja pozwala tylko tworzyć i przeglądać rekordy (FR-007 pozostaje niezrealizowany). Bez edycji każda pomyłka w nazwisku, numerze rejestracyjnym czy dacie usługi wymagałaby usunięcia wpisu, czego PRD zabrania w ramach tego wycinka i co groziłoby utratą historii.

## Starting Point

Istnieją pełne przepływy tworzenia (strony `*/new` + `POST /api/*`), strony szczegółów klienta i auta z listami zależnymi, listy z wyszukiwaniem, sortowaniem i paginacją oraz polityki RLS `update` — nieużywane przez żaden kod. Brak jakiegokolwiek UI edycji, brak `updated_at` i brak czytników wartości formularza do odtworzenia danych po błędzie.

## Desired End State

Z list klientów/aut, stron szczegółów i wierszy usług właściciel otwiera wypełniony formularz edycji, poprawia dane i wraca na stronę szczegółów z polskim komunikatem. Błędne dane pokazują komunikat i zachowują wpisane wartości. Auto można przepisać do innego klienta razem z historią usług; usługa zmienia tylko datę i opis. Cudzy lub nieistniejący identyfikator daje 404, a baza, typy i logi pozostają bez zmian poza nowymi operacjami.

## Key Decisions Made

| Decision               | Choice                                                        | Why (1 sentence)                                                                                                 | Source |
| ---------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------ |
| Powierzchnia edycji    | Osobne strony `/clients/[id]/edit`, `/vehicles/[id]/edit`, `/services/[id]/edit` | Zgodne z SSR i formularzowym wzorcem create-flow; bez nowego JS.                                                 | Plan   |
| Wejścia                | Listy klientów/aut, strony szczegółów i link w każdym wierszu usług | Szybki dostęp w miejscach, gdzie rekord już się pojawia; usługa nie ma własnej strony.                            | Plan   |
| Właściciel auta        | Edycja pozwala przepisać auto do innego klienta                | Błędne przypisanie to typowa pomyłka; composite FK i RLS już je zabezpieczają.                                    | Plan   |
| Zakres edycji usługi   | Tylko data i opis; auto bez zmian                              | Pokrywa realne pomyłki bez przenoszenia wpisów między autami i bez dodatkowej złożoności.                        | Plan   |
| Błąd walidacji         | Strona renderuje się ponownie z wpisanymi wartościami          | Użytkownik nie traci długiego opisu ani zmian; spełnia guardrail „brak cichych błędów”.                           | Plan   |
| POST w stronie edycji  | Strona obsługuje GET i POST; sukces → 303                       | Sesje wyłączone, więc redirect nie przeniesie wartości bezpiecznie; create-flow pozostaje w `/api/*`.             | Plan   |
| Znacznik edycji        | Bez `updated_at` i bez audytu                                  | Zero migracji i zmian w typach/widokach; najmniejszy zakres zgodny z PRD.                                         | Plan   |

## Scope

**In scope:** edycja klienta (nazwisko, telefon), auta (właściciel, marka, model, numer) i usługi (data, opis); wejścia z list i stron szczegółów; komunikaty PL; zachowanie wartości przy błędzie; testy jednostkowe, pgTAP UPDATE i smoke; dokumentacja.

**Out of scope:** usuwanie (S-06), przenoszenie usług między autami, `updated_at`/audyt, blokady optymistyczne, edycja inline/modal, trasy API dla update, nowe zależności, zmiany schematu.

## Architecture / Approach

Trzy serwerowe strony edycji ładują rekord (i kontekst: klientów dla auta, auto/właściciela dla usługi), renderują formularz i obsługują POST w sobie. Wspólna logika update trafia do testowalnego `src/lib/record-updates.ts`, a czytniki surowych wartości i komunikaty sukcesu do `src/lib/records.ts`. Update zawsze filtruje po `id` z adresu; RLS jest granicą bezpieczeństwa, a zero zwróconych wierszy oznacza 404. Linki „Edytuj” są zwykłymi anchorami, więc współistnieją z klikalnymi wierszami (`ClickableRows` ignoruje linki).

## Phases at a Glance

| Phase                          | What it delivers                                                     | Key risk                                                      |
| ------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| 1. Wspólna warstwa             | Czytniki wartości, komunikaty `*-updated`, helpery update + testy    | Błąd w mapowaniu błędów lub payloadzie trafia do wszystkich encji |
| 2. Edycja klienta              | Strona `/clients/[id]/edit` + wejścia z listy i detalu               | Utrata wpisanych wartości przy błędzie walidacji              |
| 3. Edycja auta                 | Strona `/vehicles/[id]/edit` z przepisaniem właściciela + wejścia    | Przypadkowe przeniesienie historii bez jasnej informacji      |
| 4. Edycja usługi               | Strona `/services/[id]/edit` + link w wierszach historii             | Przyszła data lub utrata długiego opisu przy błędzie          |
| 5. Baza, smoke i weryfikacja   | pgTAP UPDATE, smoke edycji, README/AGENTS, pełne CI                  | Niewykryta luka izolacji lub regresja list                    |

**Prerequisites:** ukończone S-02/S-03 (są `done`), lokalny Supabase z Dockerem do pgTAP, Node 26.
**Estimated effort:** ~4–6 sesji w pięciu fazach; faza 1 mała, fazy 2–4 zbliżone rozmiarem, faza 5 weryfikacyjna.

## Open Risks & Assumptions

- Formularz edycji auta ładuje wszystkich klientów konta (jak `/vehicles/new`); przy bardzo dużych kontach select będzie wymagał wyszukiwania — poza zakresem MVP.
- Brak wykrywania konfliktu dwóch kart: obowiązuje ostatni zapis; przy jednym właścicielu konta uznane za akceptowalne.
- Komunikaty i logika opierają się na istniejących allowlistach; nowe kody `info` muszą trafić do obu stron szczegółów, inaczej potwierdzenie zniknie.
- Testy pgTAP wymagają Dockera; zgodnie z lekcjami projektu uruchamiać przez WSL, jeśli Docker Desktop nie jest dostępny bezpośrednio.

## Success Criteria (Summary)

- Właściciel poprawia klienta, auto i usługę z listy lub strony szczegółów i widzi potwierdzenie oraz nowe dane.
- Błędne dane nie giną i nie zapisują się po cichu; cudzy rekord daje 404 bez zmian w bazie.
- Wszystkie kontrole (Vitest, pgTAP, lint, typecheck, build, smoke) przechodzą, a `database.types.ts` pozostaje bez diffu.
