# Usuwanie zapisanych danych klientów, aut i usług (S-06) — Plan Brief

> Full plan: `context/changes/record-removal/plan.md`

## What & Why

S-06 domyka FR-008: właściciel warsztatu musi móc trwale usunąć klienta, auto lub usługę, ale dopiero po jawnym potwierdzeniu, które pokaże konsekwencje. To ostatnia brakująca operacja utrzymania danych przed wyszukiwaniem AI (north star S-04), a ryzyko roadmapy dotyczy obsługi powiązań klient → auto → usługa i ochrony zapisanej historii.

## Starting Point

Schemat bazy ma już polityki RLS `delete` dla `clients`, `vehicles`, `services` i composite FK z `on delete cascade`, więc usuwanie nie wymaga migracji. Aplikacja nie ma żadnego kodu usuwania ani wzorca potwierdzenia; strony edycji z S-05 ustaliły natomiast wzorzec GET/POST w `.astro`, logikę w `src/lib/record-*.ts` i redirecty `303` z `?info=*-updated`, a `ClickableRows` ignoruje kliknięcia w linki i przyciski w klikalnych wierszach.

## Desired End State

Obok każdego „Edytuj” (listy, strony szczegółów, wiersze usług) pojawia się link „Usuń” prowadzący do dedykowanej strony potwierdzenia z danymi rekordu i polskim ogólnym ostrzeżeniem kaskady. Czerwony przycisk „Usuń ...” trwale usuwa rekord i wraca na naturalną stronę nadrzędną z komunikatem `?info=*-deleted`; kaskady usuwają auta i usługi, a usunięty, nieznany lub cudzy rekord daje 404.

## Key Decisions Made

| Decision                | Choice                                                                                                        | Why (1 sentence)                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| UX potwierdzenia        | Dedykowana strona `/[encja]/[id]/delete` (GET + POST)                                                         | Działa bez JS, jest spójna z wzorcem stron edycji z S-05, pokazuje kaskadę i daje 404 dla cudzych.  |
| Siła potwierdzenia      | Pojedynczy czerwony przycisk „Usuń ...”                                                                       | Wystarczające jawne potwierdzenie bez dodatkowego tarcia.                                           |
| Kaskada                 | Usuwanie kaskadowe przez istniejące FK `on delete cascade` z ostrzeżeniem                                     | Zgodne ze schematem i FR-008; jeden przepływ bez blokad.                                            |
| Informacja o powiązaniach | Tylko ogólne ostrzeżenie, bez liczników i list rekordów                                                    | Prostsze strony i brak dodatkowych zapytań `count`.                                                  |
| Punkty wejścia          | Linki „Usuń” wszędzie tam, gdzie jest „Edytuj”, łącznie z listami                                             | Pełna symetria z edycją i najkrótsza droga z listy.                                                  |
| Nawigacja po usunięciu  | Klient → `/clients?info=client-deleted`, auto → `/clients/[client_id]?info=vehicle-deleted`, usługa → `/vehicles/[vehicle_id]?info=service-deleted` | Użytkownik wraca na naturalną stronę nadrzędną i widzi komunikat sukcesu.        |
| Model danych            | Bez migracji; istniejące polityki `delete` i kaskadowe FK                                                      | Schemat już realizuje wymagania, więc `database.types.ts` zostaje bez zmian.                          |
| Logowanie               | Tylko nazwy operacji i `errorCode`                                                                             | Zgodność z guardrailem o braku PII w logach.                                                         |

## Scope

**In scope:**
- Trzy strony potwierdzenia `[id]/delete` z GET/POST, 404/500/503 i redirectem `303`.
- Moduł `src/lib/record-deletions.ts` z trzema funkcjami DELETE i testy Vitest.
- Linki „Usuń” na listach, stronach klienta/auta i w wierszach usług; nagłówki tabel „Edycja” → „Akcje”.
- Komunikaty `*-deleted`, ostrzeżenia kaskady i allowlisting `info` (w tym nowa obsługa `?info=` na liście `/clients`).
- Testy pgTAP DELETE/kaskad, kroki smoke anonimowe i zapisowe, aktualizacja README/AGENTS.

**Out of scope:**
- Miękkie usuwanie, kosz, przywracanie, audyt, usuwanie zbiorcze.
- Blokowanie usuwania rodzica z dziećmi, liczniki/listy powiązanych rekordów, checkbox lub wpisywanie nazwy.
- `window.confirm()`, modale, wyspy React, inline formularze POST w tabelach, trasy API `DELETE`.
- Zmiany schematu, migracji, seeda, typów, auth, middleware, filtrów, edycji i tworzenia.

## Architecture / Approach

Wspólny moduł `record-deletions.ts` wykonuje `delete().eq("id", id).select("id").maybeSingle()` i mapuje wynik na `deleted` / `not_found` / `failed` (z `readRecordErrorCode`). Każda strona `[id]/delete` wczytuje rekord przez `withOperation`, renderuje dane i ostrzeżenie, a POST usuwa go przez moduł i wraca `303` z `?info=*-deleted`; RLS pozostaje jedyną granicą izolacji. Strony docelowe allowlistują nowe kody i pokazują zielone banery; listy i szczegóły dostają linki „Usuń” obok „Edytuj”.

## Phases at a Glance

| Phase     | What it delivers                                        | Key risk                                                              |
| --------- | ------------------------------------------------------- | --------------------------------------------------------------------- |
| 1. Wspólna warstwa usuwania i komunikaty | Moduł DELETE, komunikaty/ostrzeżenia, testy jednostkowe | Błędne potraktowanie zera wierszy jako sukcesu.                        |
| 2. Usuwanie usługi | Strona `/services/[id]/delete`, link w historii auta | Pominięty allowlist `service-deleted` gubi komunikat po powrocie.      |
| 3. Usuwanie auta | Strona `/vehicles/[id]/delete`, linki na liście/stronach, komunikat u klienta | Brak `client_id` przy redirectcie i poprawne kaskadowe usunięcie usług. |
| 4. Usuwanie klienta | Strona `/clients/[id]/delete`, linki, `?info=` na liście | Lista `/clients` musi dostać nową obsługę `?info=client-deleted`.      |
| 5. Izolacja w bazie, smoke, dokumentacja i pełna weryfikacja | pgTAP DELETE/kaskad, smoke, README/AGENTS, kontrole CI | Kolejność kroków smoke — usuwanie musi być na końcu bloku zapisu.      |

**Prerequisites:** S-02 i S-03 ukończone; lokalny stack Supabase (Docker/WSL) do pgTAP; zbudowana aplikacja do smoke.
**Estimated effort:** ~2–3 sesje robocze w 5 fazach; brak migracji.

## Open Risks & Assumptions

- Usuwanie jest twarde i nieodwracalne; ogólne ostrzeżenie bez liczników nie pokazuje skali utraty przed kliknięciem (świadoma decyzja).
- Lista `/vehicles` nie obsługuje `?info=` i nie potrzebuje — auto po usunięciu wraca na stronę klienta.
- Komunikaty sukcesu i ostrzeżeń są asertowane w smoke, więc zmiana polskich treści w `records.ts` wymaga aktualizacji smoke.
- Pełna weryfikacja pgTAP wymaga działającego Dockera; na Windowsie przez WSL (lekcja projektu) albo CI.

## Success Criteria (Summary)

- Właściciel usuwa usługę, auto i klienta po potwierdzeniu na stronie, z polskim komunikatem sukcesu i poprawną kaskadą (klient → auto → usługa).
- Cudzy, nieznany lub usunięty rekord daje 404 na GET i POST i nie zmienia danych; logi nie zawierają PII.
- `npm test`, `npm run lint`, `astro check`, `npm run build`, `npm run db:test`, smoke zapisowy i anonimowy przechodzą; `database.types.ts` bez zmian.
