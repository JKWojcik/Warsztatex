# Zapis usługi i lista usług auta (S-03) — plan brief

> Full plan: `context/changes/service-history-entry/plan.md`

## What & Why

S-03 z roadmapy dodaje korpus historii usług: właściciel zapisuje wykonaną usługę (notatka + data) dla wybranego auta i przegląda usługi tego auta. Bez tej encji wyszukiwanie AI (S-04) nie ma na czym pracować, a FR-005 i FR-006 pozostają niezrealizowane.

## Starting Point

Klienci i auta są gotowi (S-02): istnieją tabele z RLS, trasy `POST`, strony SSR, guard pgTAP, smoke z zapisami i cały wzorzec walidacji oraz komunikatów. Brakuje tabeli `services`, strony auta, jakiejkolwiek trasy usług oraz ograniczenia `unique (id, user_id)` na `vehicles`, którego wymaga composite FK.

## Desired End State

Właściciel otwiera stronę auta z listy aut lub ze strony klienta, widzi historię usług od najnowszej i filtr (tekst w opisie + zakres dat). Dodaje usługę z auta, datą nie późniejszą niż dziś i wymaganym opisem; po zapisie wraca na stronę auta z polskim potwierdzeniem. Listy klientów i aut mają tabele z sortowaniem po nagłówkach, wyszukiwanie w locie, paginację i klikalne wiersze; numer rejestracyjny jest pierwszą kolumną i domyślnym sortowaniem aut.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Pola usługi | Opis + data wykonania (oba wymagane) | Minimalny, surowy zapis pod AI i najmniej PII; PRD mówi o notatkach. |
| Lista usług | Nowa strona auta `/vehicles/[id]` | Dokładnie „lista usług tego auta”, spójne miejsce pod oś czasu S-07. |
| Po zapisaniu auta | Redirect na stronę auta | Płynna pętla klient → auto → usługa i przechwycenie UUID auta w smoke. |
| Polityka daty | Do dziś włącznie, „dziś” w Europe/Warsaw | Chroni korpus AI przed przyszłymi datami i nie odrzuca wpisów wieczorem. |
| Kolejność listy | Najnowsza data, remis → najpóźniej dodany | Naturalna historia serwisowa, zgodna z przyszłą osią czasu. |
| Formularz | Osobna strona `/services/new?vehicle=<uuid>` | Spójność z formularzami S-02, prosty redirect błędu, osobny pusty stan. |
| Filtr listy | Tekst w opisie AND zakres dat (GET `q`, `from`, `to`) | Wybór użytkownika; bez JavaScriptu, walidacja parametrów po stronie serwera. |
| Zakres | Minimalny + filtr; bez edycji, usuwania, liczników i AI | Edycja/usuwanie to S-05/S-06, oś czasu S-07, wyszukiwanie AI S-04. |
| Listy i UX (Phase 5) | Tabele, sortowanie po nagłówkach, live search, klikalne wiersze, domyślnie numer rejestracyjny | Rozszerzenie po review: szybsze przeglądanie i spójne zachowanie list klientów/aut. |

## Scope

**In scope:** migracja `services` i `unique (id, user_id)` na `vehicles`; RLS i pgTAP; typy z bazy; `records.ts` z walidacją daty/opisu, parserem filtra i eskejpowaniem LIKE; `POST /api/services`; zmiana redirectu `/api/vehicles`; strona auta z listą i filtrem; formularz usługi; linki ze strony klienta i listy aut; ochrona middleware; testy jednostkowe; smoke; README/AGENTS. Phase 5: widoki `clients_with_counts`/`vehicles_with_owners`, kolumny `*_sort`, tabele z sortowaniem po nagłówkach, live search, klikalne wiersze, domyślne sortowanie po numerze i uproszczony formularz usługi.

**Out of scope:** edycja i usuwanie usług (S-05/S-06), oś czasu (S-07), AI/STT (S-04), globalna lista `/services`, liczniki usług, infinite scroll, pola tytułu/przebiegu/kosztu, nowe zależności i wyspy React, zmiany auth/observability/deploy.

## Architecture / Approach

Zapis idzie przez `POST /api/services` w konwencji S-02: `formData()`, `withOperation`, logger z samymi kodami błędów, walidacja i redirect `?error=` z zachowaniem auta. Odczyt i filtr odbywają się w SSR-owej stronie auta: auto i usługi pobierane równolegle, filtr składany warunkowo (`ilike` z eskejpowanymi wildcardami, `gte`/`lte` po dacie). Baza wymusza izolację przez RLS, własny `user_id` i composite FK `(vehicle_id, user_id) → vehicles (id, user_id)`, dlatego migracja najpierw dodaje brakujące `unique (id, user_id)` na `vehicles`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Model danych i izolacja | Tabela `services`, `unique` na `vehicles`, RLS, pgTAP, typy | Zła kolejność DDL lub pominięty indeks `user_id` łamie migrację/guard |
| 2. API zapisu i filtra | Parsery daty/filtra, `POST /api/services`, redirect auta, testy | Data w złej strefie czasowej lub nieskejpowany wzorzec LIKE |
| 3. Ekrany produktu | Strona auta z listą i filtrem, formularz usługi, linki, middleware | Utrata parametrów filtra/auta przy błędach i niespójne puste stany |
| 4. Smoke, dokumentacja i weryfikacja | Smoke z UUID auta, usługą i filtrem, README/AGENTS, pełne kontrole | Smoke bez UUID auta i dokumentacja niezgodna z nowym redirectem |
| 5. Rozszerzenia list, tabel i UX | Widoki i sortowania, tabele, live search, klikalne wiersze, formularz usługi, navbar | Dryf filtrów count/data, migracje produkcyjne przed deployem |

**Prerequisites:** Node 26, lokalny Supabase (Docker; w razie potrzeby WSL), zamknięte S-02 i F-02. Lokalne `db:test` uruchamiaj po `db:reset` — testy kaskad zakładają czystą bazę.
**Estimated effort:** około 2–3 sesji roboczych na cztery fazy; testy jednostkowe bez Dockera, pgTAP i smoke z lokalnym Supabase.

## Open Risks & Assumptions

- `Intl.DateTimeFormat` z `Europe/Warsaw` działa w Node i Cloudflare Workers; jeśli strefa byłaby niedostępna, walidacja daty wymaga innego źródła „dziś”.
- Eskejpowanie wzorca `ilike` zakłada standardową semantykę `ESCAPE` PostgREST; test smoke i ręczne przejście potwierdzają zachowanie `%` i `_`.
- Zmiana redirectu `/api/vehicles` dotyka kontraktu S-02; test trasy, smoke i README muszą zostać zaktualizowane razem.
- Dodanie `unique (id, user_id)` na istniejącej tabeli jest bezpieczne (id jest PK), ale na produkcji wykona krótkie blokady — tabela jest mała.
- Filtr działa w obrębie jednego auta i przy skali MVP wystarcza bez indeksu composite; długie historie będą wymagać paginacji.

## Success Criteria (Summary)

- Właściciel zapisuje usługę z datą dla wybranego auta i widzi ją na stronie auta od najnowszej.
- Filtr tekstowy i zakres dat zawężają historię łącznie, a dane innych kont pozostają niewidoczne.
- Lint, testy jednostkowe, typecheck, build, pgTAP i smoke przechodzą, a typy z bazy są zacommitowane.
