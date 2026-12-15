# Klient i przypisane auto (S-02) — plan brief

> Full plan: `context/changes/client-and-vehicle-records/plan.md`

## What & Why

S-02 z roadmapy dodaje pierwsze trwałe dane produktu: klienta warsztatu i przypisane do niego auto. Bez tych encji nie da się zapisać historii usług ani oprzeć na niej wyszukiwania AI, więc wycinek ustala model danych, izolację per konto i podstawową pętlę dodawania oraz przeglądania.

## Starting Point

Auth, fundament RLS i observability są gotowe: middleware rozwiązuje użytkownika, szablon tabeli właścicielskiej i guard pgTAP istnieją, a CI uruchamia testy bazy i kontrolę typów. Brakuje jednak jakichkolwiek tabel produktowych, tras API, stron i zapytań Supabase — `src/lib/database.types.ts` ma puste `public.Tables`, a jedyna migracja tworzy tylko schemat `private`.

## Desired End State

Zalogowany właściciel widzi w panelu wejścia do list „Klienci” i „Auta”. Dodaje klienta (imię i nazwisko, telefon), trafia na jego stronę i stamtąd dodaje auto (marka, model, numer rejestracyjny). Listy pokazują dane i prowadzą w obie strony: od klienta do jego aut i od auta do właściciela. Duplikat numeru rejestracyjnego jest blokowany polskim komunikatem, a brak klientów pokazuje pusty stan z powrotem do formularza auta. Dane są izolowane przez RLS, logi nie zawierają PII, a testy, build i smoke przechodzą.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Pola klienta | Imię i nazwisko + telefon (wymagane) | Minimalny zestaw do identyfikacji i kontaktu w warsztacie; mniej PII. |
| Pola auta | Marka, model, numer rejestracyjny (wymagane) | Wystarcza do identyfikacji auta; rok i VIN poza zakresem MVP. |
| Ekrany | Osobne listy i formularze, panel jako hub | Listy i formularze zostają skupione, a panel prowadzi do obu zbiorów. |
| Nawigacja klient ↔ auto | Strona `/clients/[id]` z autami i linkiem „Dodaj auto” | Dwukierunkowe przejście w dwóch kliknięciach i miejsce na przyszłą historię. |
| Listy | Osobne listy klientów i aut z linkami do właściciela | Czytelny podział zbiorów i jednoznaczne przejście do strony klienta. |
| Kolejność | Klienci po nazwie; auta po marce, modelu i numerze | Stała, przewidywalna kolejność bez konfiguracji użytkownika. |
| Unikalność | Numer rejestracyjny unikalny per konto po normalizacji | Blokuje przypadkowe duplikaty auta, które psułyby późniejsze wyszukiwanie. |
| Brak klientów | Pusty stan w `/vehicles/new` z linkiem i powrotem `return=vehicle` | Jeden zapis na żądanie i jasny podział odpowiedzialności. |
| Formularze | Serwerowe Astro + `POST` API, bez nowych wysp React | Zgodne z preferencją `.astro` i wymusza walidację po stronie serwera. |
| Logowanie błędów DB | Tylko `errorCode`/`errorStatus`, bez `message`/`details` | Szczegóły PostgREST mogą zawierać numer rejestracyjny i inne PII. |

## Scope

**In scope:** migracja `clients` i `vehicles` z RLS, composite FK i unikalnym numerem per konto; testy pgTAP izolacji i kaskad; typy z bazy; trasy `POST /api/clients` i `/api/vehicles`; walidacja i polskie komunikaty; strony `/clients`, `/clients/new`, `/clients/[id]`, `/vehicles`, `/vehicles/new`; nawigacja z panelu; ochrona routera; testy jednostkowe; smoke; README/AGENTS.

**Out of scope:** edycja i usuwanie (S-05/S-06), usługi (S-03), AI/STT (S-04), oś czasu (S-07), rok/VIN/e-mail/adres, wyszukiwanie i paginacja, tworzenie klienta inline, nowe zależności, zmiany auth/observability/deploy.

## Architecture / Approach

Zapis idzie przez dwie trasy API w konwencji auth: `formData()`, `withOperation`, logger, walidacja i redirect z `?error=`. Odczyt odbywa się w SSR-owych stronach Astro, które tworzą klienta Supabase z ciasteczek, pobierają dane w `withOperation` i renderują karty; listy łączą dwa zapytania w JS bez embedowania przez composite FK. Baza wymusza izolację przez RLS i własny `user_id` w każdej tabeli, a relację auta z klientem przez `unique (id, user_id)` i composite FK.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Model danych i izolacja | Tabele `clients`/`vehicles`, RLS, composite FK, unikalny numer, testy pgTAP, typy | Błąd w indeksie wyrażeniowym lub composite FK osłabia izolację |
| 2. API zapisu klienta i auta | Walidacja, trasy `POST`, polskie komunikaty, logi bez PII, testy | Błędy PostgREST mogą wyciec do logów razem z numerem rejestracyjnym |
| 3. Ekrany produktu | Listy, formularze, strona klienta, panel, puste stany i przejścia | Utrata kontekstu przy błędzie formularza i niespójna nawigacja |
| 4. Smoke, dokumentacja i weryfikacja | Smoke CRUD, README/AGENTS, pełny zestaw kontroli | Smoke wymaga lokalnego Supabase, a dokumentacja musi nadążyć za nowym stanem |

**Prerequisites:** Node 26, lokalny Supabase (Docker; w razie potrzeby WSL), zamknięte S-01 i F-01.
**Estimated effort:** około 2–3 sesji roboczych na cztery fazy; unit testy bez Dockera, pgTAP i smoke z lokalnym Supabase.

## Open Risks & Assumptions

- Zakładamy polskie tablice i format numeru, który normalizacja sprowadza do wielkich liter bez spacji i łączników; inne formaty są traktowane jak zwykły tekst.
- Unikalność numeru per konto blokuje ponowne dodanie tego samego auta; zmiana właściciela auta będzie wymagać edycji w S-05, a usunięcia w S-06.
- Błędy `23503` i `42501` mogą pojawić się w różnych warstwach (FK vs RLS), dlatego oba są mapowane na ten sam komunikat o braku wybranego klienta.
- Brak paginacji jest akceptowalny przy skali MVP; przy większej historii listy wymagają paginacji po stronie bazy.
- Smoke tworzy dane w lokalnej bazie pod unikalnym użytkownikiem; nie czyści ich, tak jak obecny smoke auth.

## Success Criteria (Summary)

- Właściciel dodaje klienta i auto, widzi je na listach oraz przechodzi w obie strony między klientem a jego autami.
- Duplikat numeru rejestracyjnego i brak klienta kończą się polskim komunikatem, a dane innych kont pozostają niewidoczne.
- Lint, testy jednostkowe, typecheck, build, pgTAP i smoke przechodzą, a typy z bazy są zacommitowane.
