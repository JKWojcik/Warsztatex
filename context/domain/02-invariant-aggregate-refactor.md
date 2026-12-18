---
title: "Plan refaktoru: agregat-strażnik ugruntowanej odpowiedzi AI — Warsztatex"
created: 2026-12-18
type: refactor-plan
---

# Plan refaktoru: niezmiennik ugruntowanej odpowiedzi AI jako agregat-strażnik

> **Status:** plan refaktoru. Dokument nie zmienia kodu produkcyjnego.
> **Wybrany niezmiennik:** **I-11 — odpowiedź AI opiera się wyłącznie na danych konta pobranych przez RLS w tym samym żądaniu; każde twierdzenie odpowiedzi jest poparte cytowaniem rekordu z migawki konta, a cytowanie spoza migawki nie może zostać po cichu pominięte.**
> **Agregat-strażnik:** `GroundedAnswer` (kontekst ograniczony: „Wyszukiwanie historii usług AI”).
> **Dokument powiązany:** `context/domain/01-domain-distillation.md` (ranking §5 wskazał ten sam obszar jako #1; poniżej niezależne odkrycie, klasyfikacja i projekt).

---

## 0. Zakres, źródła i metoda

**Przeczytane dokumenty źródłowe:** `context/foundation/prd.md` (v4), `context/foundation/roadmap.md`, `context/foundation/test-plan.md`, `README.md`, `AGENTS.md`, `context/foundation/shape-notes.md`, `context/foundation/lessons.md`, `context/domain/01-domain-distillation.md`, `context/domain/glossary.md`. Skróty `prd.md`, `roadmap.md`, `test-plan.md`, `README.md`, `AGENTS.md` odnoszą się do powyższych plików.

**Metoda:** statyczny odczyt dokumentów i kodu; wszystkie cytaty `plik:linia` zweryfikowane w drzewie roboczym na 2026-12-18. Praca w krokach: odkrycie (KROK 0–1) → klasyfikacja i wybór (KROK 2) → diagnoza (KROK 3) → projekt agregatu (KROK 4) → before/after, plan, testy, nazwy (KROK 5).

**Ograniczenia zadania:** brak zmian kodu produkcyjnego; fail-fast (nielegalna operacja zatrzymuje operację, zamiast logować i kontynuować); cytować tylko zweryfikowane `plik:linia`; nie zakładać z góry wybranego niezmiennika ani nazw bytów.

---

## KROK 0 — Odkrycie kontekstu: stack, warstwy, gdzie żyje logika biznesowa

**Stack:** Astro 7 SSR (`output: "server"`, `astro.config.mjs:11`), React 19 (wyspa `AskPanel`), TypeScript, Tailwind 4, Supabase Auth + PostgreSQL z RLS, Cloudflare Workers (`AGENTS.md:3`, `README.md:46-62`). Sekrety `SUPABASE_URL`/`SUPABASE_KEY`/`GEMINI_API_KEY`/`GROQ_API_KEY` są wyłącznie serwerowe (`astro.config.mjs:18-28`, `src/lib/supabase.ts:3,6-10`, `AGENTS.md:8-9`).

**Warstwy i rozmieszczenie logiki biznesowej:**

| Warstwa                                              | Gdzie                                                                                                                           | Rola w regułach domenowych                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| UI / SSR                                             | `src/pages/**/*.astro`, `src/components/ai/AskPanel.tsx`, `src/components/records/*`                                            | Renderuje dane i formularze; `AskPanel` wysyła pytanie i wyświetla odpowiedź oraz karty źródeł (`AskPanel.tsx:602-629,768-788`)  |
| Klient (stan wyspy)                                  | `src/lib/ai/ask-panel-state.ts`, `src/lib/ai/validation.ts` (używany też przez klienta)                                         | Waliduje wejście (500 znaków) i kształt odpowiedzi HTTP (`ask-panel-state.ts:26-34,48-64`; `validation.ts:98-160`)               |
| API / trasy                                          | `src/pages/api/ai/ask.ts`, `src/pages/api/ai/transcribe.ts`, `src/pages/api/{clients,vehicles,services}.ts`                     | Walidacja wejścia, wywołanie logiki, mapowanie błędów na HTTP (`ask.ts:37-141`)                                                  |
| Logika aplikacyjna / „domena” (brak klas domenowych) | `src/lib/ai/{search,grounding,account-data,gemini,groq}.ts`, `src/lib/{records,record-edit,record-updates,record-deletions}.ts` | Reguły AI i rekordów żyją w rozproszonych funkcjach i stałych; **brak agregatów ani jednego miejsca egzekwowania niezmienników** |
| Persystencja i niezmienniki                          | `supabase/migrations/*.sql`, `supabase/tests/database/*.sql`                                                                    | Tabele, composite FK, checki, unikalne indeksy, RLS (izolacja per konto)                                                         |
| Observability                                        | `src/lib/observability.ts`, `src/middleware.ts`                                                                                 | `withOperation` (`observability.ts:195-223`), logi bez PII, nagłówki `X-Request-Id`/`Server-Timing` (`AGENTS.md:13-18`)          |

**Wniosek z KROKU 0:** logika biznesowa nie ma wydzielonej warstwy domenowej. Reguły ugruntowanej odpowiedzi AI żyją w pięciu warstwach kodu — w prompcie dostawcy (`gemini.ts`), w parserach (`grounding.ts`, `validation.ts`), w orkiestracji (`search.ts`, `account-data.ts`), w trasie (`ask.ts`) oraz w renderze (`AskPanel.tsx`) — plus w dokumentacji i testach. To zwiększa ryzyko, że żadna z warstw nie egzekwuje niezmiennika w całości.

---

## KROK 1 — Identyfikacja niezmienników biznesowych

Lista reguł, które w domenie Warsztatex **muszą być zawsze prawdziwe**. Źródło dokumentacyjne + stan egzekwowania w kodzie („egzekwuje” = kod wymusza deterministycznie; „deklaruje” = istnieje instrukcja/opis/komunikat bez deterministycznego wymuszenia; „naruszalny” = istnieje ścieżka, która może złamać regułę).

| ID       | Niezmiennik (musi być zawsze prawdziwy)                                                                                                                                                          | Cytat źródłowy                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Gdzie żyje / stan egzekwowania dziś (plik:linia)                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **I-01** | Konto widzi i zmienia wyłącznie własne dane; brak dostępu między kontami                                                                                                                         | `prd.md:41`: „Konto jednego warsztatu nigdy nie widzi danych innego warsztatu.”; `prd.md:121`; `prd.md:126`                                                                                                                                                                                                                                                                                                                                                          | Polityki RLS + composite FK w `supabase/migrations/20261215110307_clients_and_vehicles.sql:14-31,43-47,59-76` i `supabase/migrations/20261215142106_services_history.sql:13-17,23-40`; testy `supabase/tests/database/services_test.sql:31-65`, `owner_isolation_test.sql`, `rls_guard_test.sql`                                                                                                                                                                                              | **egzekwuje** (DB + pgTAP)                                         |
| **I-02** | `user_id` pochodzi wyłącznie z tożsamości sesji (`auth.uid()`), nigdy z formularza                                                                                                               | `AGENTS.md:10`; `README.md:243`: „`user_id` nigdy nie pochodzi z formularza — ustawia je `auth.uid()`.”                                                                                                                                                                                                                                                                                                                                                              | `default auth.uid()` + FK (`...clients_and_vehicles.sql:3,35`; `...services_history.sql:6`); inserty tras nie wysyłają `user_id` (`src/pages/api/clients.ts:47-50`, `src/pages/api/vehicles.ts:49-56`, `src/pages/api/services.ts:49-56`); pgTAP `services_test.sql:59-73`                                                                                                                                                                                                                    | **egzekwuje**                                                      |
| **I-03** | Klient ma imię i nazwisko (1–120 znaków po trim) oraz telefon (1–40 znaków po trim) i należy do konta                                                                                            | `prd.md:71` (FR-003); `README.md:260`                                                                                                                                                                                                                                                                                                                                                                                                                                | Checki w `...clients_and_vehicles.sql:4-5`; walidacja `src/lib/records.ts:55-56,177-185`; RLS `...clients_and_vehicles.sql:16-31`                                                                                                                                                                                                                                                                                                                                                             | **egzekwuje**                                                      |
| **I-04** | Auto należy do konta i jest przypisane do dokładnie jednego klienta z tego samego konta                                                                                                          | `prd.md:73-74` (FR-004); `README.md:260`                                                                                                                                                                                                                                                                                                                                                                                                                             | Composite FK `vehicles_client_owner_fkey` (`...clients_and_vehicles.sql:43-47`); RLS `:61-76`; testy `clients_vehicles_test.sql`                                                                                                                                                                                                                                                                                                                                                              | **egzekwuje**                                                      |
| **I-05** | Numer rejestracyjny jest unikalny w obrębie konta niezależnie od wielkości liter, spacji i łączników                                                                                             | `README.md:15,260`                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Unikalny indeks `vehicles_user_registration_key` (`...clients_and_vehicles.sql:53-57`); mapowanie `23505` na komunikat (`src/lib/records.ts:372-377`)                                                                                                                                                                                                                                                                                                                                         | **egzekwuje**                                                      |
| **I-06** | Zmiana klienta auta przenosi auto wraz z całą historią usług; usunięcie auta/klienta kaskaduje usługi                                                                                            | `README.md:17-18`; `prd.md:87` (FR-008)                                                                                                                                                                                                                                                                                                                                                                                                                              | Usługi wskazują `vehicle_id` (`...services_history.sql:7,13-17`); update auta zmienia `client_id` (`src/lib/record-updates.ts:42-52`); kaskady FK (`...services_history.sql:13-17`, `...clients_and_vehicles.sql:43-47`)                                                                                                                                                                                                                                                                      | **egzekwuje**                                                      |
| **I-07** | Usługa należy do dokładnie jednego auta z tego samego konta (nie można dodać usługi do cudzego auta)                                                                                             | `prd.md:78` (FR-005); `README.md:260`                                                                                                                                                                                                                                                                                                                                                                                                                                | Composite FK `services_vehicle_owner_fkey` (`...services_history.sql:13-17`); RLS `:23-40`; testy `services_test.sql:51-57`                                                                                                                                                                                                                                                                                                                                                                   | **egzekwuje**                                                      |
| **I-08** | Opis usługi ma 1–2000 znaków po przycięciu spacji                                                                                                                                                | `README.md:256,260`                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Check `char_length(btrim(description)) between 1 and 2000` (`...services_history.sql:9`); walidacja `src/lib/records.ts:208-210`; pgTAP `services_test.sql:75-89`                                                                                                                                                                                                                                                                                                                             | **egzekwuje**                                                      |
| **I-09** | Data wykonania usługi jest poprawną datą kalendarzową i nie jest późniejsza niż dziś                                                                                                             | `README.md:256`; komunikat `src/lib/records.ts:17`                                                                                                                                                                                                                                                                                                                                                                                                                   | Tylko walidacja aplikacji: `src/lib/records.ts:202-217,330-332`, ponownie w edycji `src/lib/record-edit.ts:74-98`. DB ma jedynie `date not null` (`...services_history.sql:8`), bez checka daty; formularz edycji ma `max={today}` (`src/pages/services/[id]/edit.astro:249`), formularz tworzenia nie ma `max` (`src/pages/services/new.astro:161-168`)                                                                                                                                      | **częściowo egzekwuje** (aplikacja); DB **naruszalny**             |
| **I-10** | Edycja usługi zmienia tylko datę i opis — nie przenosi wpisu do innego auta i nie gubi wpisu; usunięcie usługi jest jawne                                                                        | `prd.md:43`: „Każda zapisana usługa pozostaje w bazie; żaden wpis nie ginie przy edycji ani wyszukiwaniu.”; `prd.md:85-87`; `README.md:252`                                                                                                                                                                                                                                                                                                                          | Aplikacja wysyła tylko `service_date` i `description` (`src/lib/record-updates.ts:65-86`), formularz edycji ma tylko te pola (`src/pages/services/[id]/edit.astro:240-266`); DB pozwala na `UPDATE services SET vehicle_id = ...` (brak triggera w `...services_history.sql:13-17,33-36`); usuwanie przez strony potwierdzenia (`src/pages/services/[id]/delete.astro:87-151`)                                                                                                                | **częściowo egzekwuje** (konwencja aplikacji); DB **naruszalny**   |
| **I-11** | **Odpowiedź AI opiera się wyłącznie na danych konta pobranych przez RLS w tym samym żądaniu; AI nie zmyśla usług, których nie ma w bazie; źródła i cytowania pochodzą wyłącznie z tych wierszy** | `prd.md:109`: „Na podstawie pytania w języku naturalnym aplikacja odnajduje i wskazuje właściwe zapisane usługi w historii pojazdu; odpowiedź opiera się wyłącznie na danych z bazy.”; `prd.md:42`: „AI nie zmyśla usług, których nie ma w bazie — odpowiedź zawsze opiera się na zapisanych danych.”; `prd.md:56-58`; `prd.md:32-33,37`; `roadmap.md:36`; `AGENTS.md:15`: „citations/source cards are built only from rows fetched through RLS in the same request” | Prompt deklaruje ugruntowanie (`src/lib/ai/gemini.ts:7-16`); parser sprawdza tylko kształt cytowań (`src/lib/ai/grounding.ts:134-152,347-399`); resolver filtruje cytowania wobec migawki i **po cichu pomija** nieprawidłowe (`grounding.ts:424-444`); gdy zostanie ≥ 1 ważne źródło, narracja modelu wraca bez zmian (`grounding.ts:440-444`, test `src/lib/ai-ask-route.integration.test.ts:519-534`); ograniczenie potwierdzone w `README.md:269,285`, `AGENTS.md:25`, `test-plan.md:173` | **deklaruje + częściowo egzekwuje; naruszalny**                    |
| **I-12** | Odpowiedzi AI są w języku pytania (domyślnie polskim)                                                                                                                                            | `prd.md:105`; `README.md:326`                                                                                                                                                                                                                                                                                                                                                                                                                                        | Wyłącznie instrukcja w prompcie: `src/lib/ai/gemini.ts:13,70`; brak walidacji języka w parserze/resolverze (`grounding.ts:347-445`); ocena ręczna `README.md:325-326`                                                                                                                                                                                                                                                                                                                         | **deklaruje**                                                      |
| **I-13** | Pytania, odpowiedzi, kontekst, nagrania i transkrypcje nie są zapisywane w bazie                                                                                                                 | `AGENTS.md:15`: „stores no questions, answers, recordings or transcripts”; `README.md:19,269`                                                                                                                                                                                                                                                                                                                                                                        | Brak tabel/endpointów zapisu w `supabase/migrations/` i `src/pages/api/ai/*`; statyczny guardrail zakazuje mutacji DB w runtime AI (`src/lib/ai/guardrails.test.ts:20,443-451`)                                                                                                                                                                                                                                                                                                               | **egzekwuje**                                                      |
| **I-14** | Limity: pytanie 1–500 znaków, odpowiedź 1–4000, cytowania ≤ 20, źródła ≤ 50, kontekst ≤ 60 000 znaków, nagranie ≤ 5 MB / obsługiwane MIME, limit nagrywania 60 s                                 | `README.md:266-267,269`; `AGENTS.md:41`                                                                                                                                                                                                                                                                                                                                                                                                                              | Stałe `src/lib/ai/config.ts:1-33`; walidacja `src/lib/ai/validation.ts:98-160,178-196`; limit kontekstu `src/lib/ai/grounding.ts:264-345`; limit źródeł tylko w parserze odpowiedzi klienta `validation.ts:5,135-139`                                                                                                                                                                                                                                                                         | **egzekwuje** (z drobną niespójnością źródła ≤ 50)                 |
| **I-15** | Żadna operacja użytkownika nie kończy się cichym błędem; komunikaty po polsku                                                                                                                    | `prd.md:44`; `prd.md:104`; `roadmap.md:84-90`                                                                                                                                                                                                                                                                                                                                                                                                                        | Allowlisty komunikatów `src/lib/records.ts:70-91,386-400`; odpowiedzi JSON i kody statusów `src/pages/api/ai/ask.ts:37-140`; `withOperation` + logger `src/lib/observability.ts:195-223`; UI `AskPanel.tsx:648-661,751-765`                                                                                                                                                                                                                                                                   | **egzekwuje** (z wyjątkiem cichego pomijania złych cytowań w I-11) |
| **I-16** | Polskie pytanie głosowe jest rozpoznawane poprawnie (≥ 9/10) i traktowane jak pytanie tekstowe (bez auto-wysyłki)                                                                                | `prd.md:33,57,96-97,103`; `README.md:269`                                                                                                                                                                                                                                                                                                                                                                                                                            | `language: "pl"` w żądaniu Groq (`src/lib/ai/groq.ts:34-43`); transkrypcja trafia do pola pytania bez auto-wysyłki (`src/lib/ai/ask-panel-state.ts:177-186`); jakość ≥ 9/10 tylko ręcznie (`README.md:325-326`, `test-plan.md:174`)                                                                                                                                                                                                                                                           | **egzekwuje przepływ; jakość deklaruje/ręcznie**                   |
| **I-17** | Odpowiedź na pytanie o historię pojazdu pojawia się w < 30 s dla typowego zapytania                                                                                                              | `prd.md:101`                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Budżet 28 s (`src/lib/ai/config.ts:30`), deadline 27 s (`:31`), timeouty 25 s (`:32-33`), `AbortController` w `src/lib/ai/search.ts:37-41,65-69`; próg `operation.slow` w `src/lib/observability.ts:208-212`; jawne zastrzeżenie `AGENTS.md:25` i `README.md:285` (to nie jest twardy deadline całego żądania)                                                                                                                                                                                | **częściowo egzekwuje**                                            |

---

## KROK 2 — Klasyfikacja i wybór #1

### 2.1 Ocena trzech osi

Oś **(a) rdzeniowość dla sensu produktu** (1–5): odwołanie do wizji (`prd.md:20-26`), Business Logic (`prd.md:107-113`), Success Criteria (`prd.md:30-44`), User Stories (`prd.md:48-58`), north star (`roadmap.md:36`).
Oś **(b) rozsmarowanie po warstwach**: liczba warstw/plików, w których żyje reguła.
Oś **(c) egzekwowanie dziś**: egzekwuje / deklaruje / naruszalny + dowód.

| ID                                      | (a) Rdzeniowość                                                                                                                                                                                                                                 | (b) Rozsmarowanie                                                                                                                                                                                                                                                                                                                                        | (c) Egzekwowanie dziś                                                                                                                                                                                                                                    | Werdykt                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| I-01 izolacja kont                      | 5 — guardrail #1 (`prd.md:41`), Access Control (`prd.md:121`)                                                                                                                                                                                   | DB (RLS, FK), testy pgTAP, middleware                                                                                                                                                                                                                                                                                                                    | **egzekwuje** (DB + testy)                                                                                                                                                                                                                               | nie wybierać                                                      |
| I-02 `user_id` z sesji                  | 4 — ochrona izolacji                                                                                                                                                                                                                            | DB, trasy create, testy                                                                                                                                                                                                                                                                                                                                  | **egzekwuje**                                                                                                                                                                                                                                            | nie wybierać                                                      |
| I-03..I-08 rekordy (klient/auto/usługa) | 3–4 — Supporting, warunek korpusu (`roadmap.md:128`)                                                                                                                                                                                            | DB, walidacja app, trasy/strony, testy                                                                                                                                                                                                                                                                                                                   | **egzekwuje** (DB + app)                                                                                                                                                                                                                                 | nie wybierać                                                      |
| I-09 data ≤ dziś                        | 4 — FR-005 „wykonaną usługę wraz z datą” (`prd.md:78`); korpus AI (`roadmap.md:128`)                                                                                                                                                            | DB (brak), parser app, route create, edit page, formularze                                                                                                                                                                                                                                                                                               | **częściowo** (app); DB naruszalny                                                                                                                                                                                                                       | kandydat #2                                                       |
| I-10 nieprzenoszenie/usuwanie wpisu     | 4 — guardrail trwałości (`prd.md:43`), FR-007/008                                                                                                                                                                                               | DB (brak triggera), update helper, formularz, strony delete                                                                                                                                                                                                                                                                                              | **częściowo** (konwencja app); DB naruszalny                                                                                                                                                                                                             | kandydat #2                                                       |
| **I-11 ugruntowana odpowiedź AI**       | **5** — jedyna reguła Business Logic (`prd.md:109`), guardrail #2 (`prd.md:42`), US-01 AC (`prd.md:56-58`), Primary+Secondary Success Criteria (`prd.md:32-37`), north star S-04 (`roadmap.md:36`), ryzyko #2 test-planu (`test-plan.md:43,55`) | **wysokie (dokumentacja + prompt + parsery + migawka/loader + orkiestracja + trasa + UI + testy):** prompt (`gemini.ts`), parser cytowań (`grounding.ts`), serializer/context (`grounding.ts`), loader (`account-data.ts`), orkiestracja (`search.ts`), trasa (`ask.ts`), UI (`AskPanel.tsx`, `validation.ts`, `ask-panel-state.ts`), dokumentacja/testy | **deklaruje + częściowo egzekwuje; naruszalny**: filtr cytowań działa, ale złe cytowania są pomijane, a narracja wraca bez weryfikacji przy ≥ 1 ważnym źródle (`grounding.ts:424-444`; test `ai-ask-route.integration.test.ts:519-534`; `README.md:285`) | **WYBÓR #1**                                                      |
| I-12 język odpowiedzi                   | 3 — NFR (`prd.md:105`)                                                                                                                                                                                                                          | prompt (`gemini.ts`)                                                                                                                                                                                                                                                                                                                                     | **deklaruje** (brak walidacji)                                                                                                                                                                                                                           | nie wybierać (niski wpływ, brak naturalnego agregatu stanu)       |
| I-13 brak persystencji Q/A              | 4 — NFR/AGENTS (`AGENTS.md:15`)                                                                                                                                                                                                                 | brak tabel, statyczny guardrail (`guardrails.test.ts`)                                                                                                                                                                                                                                                                                                   | **egzekwuje**                                                                                                                                                                                                                                            | nie wybierać                                                      |
| I-14 limity                             | 3 — NFR/kontrakty                                                                                                                                                                                                                               | config, walidatory, serializer, parser klienta                                                                                                                                                                                                                                                                                                           | **egzekwuje** (drobna niespójność źródeł ≤ 50)                                                                                                                                                                                                           | włączyć do agregatu I-11 jako warunki wstępne                     |
| I-15 brak cichych błędów                | 5 — guardrail #4 (`prd.md:44`)                                                                                                                                                                                                                  | allowlisty, trasy, logger, UI                                                                                                                                                                                                                                                                                                                            | **egzekwuje**, ale z wyjątkiem cichego pomijania złych cytowań (`grounding.ts:433-437`)                                                                                                                                                                  | wzmocnić przez I-11                                               |
| I-16 polski STT ≥ 9/10                  | 5 — Primary success criterion (`prd.md:33`), FR-011                                                                                                                                                                                             | Groq client, stan wyspy, manual checklist                                                                                                                                                                                                                                                                                                                | **przepływ egzekwuje; jakość ręcznie**                                                                                                                                                                                                                   | nie wybierać (jakość mowy nie jest niezmiennikiem stanu agregatu) |
| I-17 odpowiedź < 30 s                   | 4 — NFR (`prd.md:101`)                                                                                                                                                                                                                          | config, deadline, observability                                                                                                                                                                                                                                                                                                                          | **częściowo** (budżet/timeouty, nie twardy deadline)                                                                                                                                                                                                     | nie wybierać (ograniczenie czasu, nie niezmiennik stanu)          |

### 2.2 Uzasadnienie wyboru #1

**I-11 jest jednocześnie najbardziej rdzeniowy i najsłabiej egzekwowany.**

1. **Rdzeniowość:** to jedyna reguła zapisana w sekcji „Business Logic” PRD („odpowiedź opiera się wyłącznie na danych z bazy”, `prd.md:109`) i jednocześnie guardrail produktu („AI nie zmyśla usług, których nie ma w bazie — odpowiedź zawsze opiera się na zapisanych danych”, `prd.md:42`). Bez niej sens produktu znika: wizja mówi, że surowe notatki są tanie we wprowadzaniu **tylko dlatego**, że AI wiernie odnajduje właściwe wpisy (`prd.md:22`). Reguła jest też kryterium odbioru US-01 (`prd.md:56-58`), Secondary Success Criterion (źródła odpowiedzi, `prd.md:37`) i osią north star S-04 (`roadmap.md:36`, `roadmap.md:140`: „a odpowiedź musi … nie zmyślać usług”).
2. **Słabe egzekwowanie:** kod egzekwuje wyłącznie **granicę źródeł** (karty tylko z pobranych wierszy), a nie **związanie twierdzeń z danymi**. Przy ≥ 1 ważnym cytowaniu narracja modelu wraca bez zmian (`grounding.ts:440-444`); nieprawidłowe cytowania są po cichu odrzucane (`grounding.ts:433-437`); test integracyjny wprost utrwala, że wymyślona narracja z ważnym źródłem wraca jako 200 (`ai-ask-route.integration.test.ts:519-534`); ograniczenie jest udokumentowane w `README.md:285`, `AGENTS.md:25` i `test-plan.md:173`. Ryzyko #2 w test-planie ma Impact High / Likelihood Medium (`test-plan.md:43`), a kryterium ochrony mówi wprost o odrzucaniu cytowań spoza pobranych identyfikatorów i o komunikacie braku dopasowań (`test-plan.md:55`).
3. **Rozsmarowanie:** reguła żyje w wielu warstwach (dokumentacja, prompt dostawcy, parsery, resolver źródeł, orkiestracja/loader, trasa, UI, testy). Żadna warstwa nie odpowiada dziś za całość; decyzja o „braku dopasowania” zapada w resolverze (`grounding.ts:440-442`), kształt odpowiedzi w parserze (`:347-399`), a „limited” w serializerze/loaderze (`grounding.ts:264-345`, `search.ts:63-64`). To klasyczny zapach braku agregatu-strażnika.

**Dlaczego nie kandydat #2 (I-09/I-10):** reguły usługi są częściowo egzekwowane w DB (własność, opis, kaskady), a luki (data ≤ dziś, niezmienność `vehicle_id`) są osiągalne dla użytkownika końcowego tylko przez błąd w kodzie serwera lub bezpośredni dostęp do DB — klucz Supabase i sesja są wyłącznie serwerowe (`astro.config.mjs:21-22`, `src/lib/supabase.ts:3,6-10`, `AGENTS.md:8`). Nie umniejsza to wartości refaktoru usług (warto go zaplanować jako osobny krok; patrz I-09/I-10), ale w kryterium „rdzeniowość × słabość egzekwowania” I-11 wygrywa zdecydowanie.

**Otwarta decyzja produktowa (z `01-domain-distillation.md` §5):** jeśli właściciel produktu uzna, że guardrail #2 dotyczy tylko źródeł, a narracja podlega wyłącznie ręcznej ocenie, to niniejszy plan staje się **doprecyzowaniem kontraktu + refaktorem fail-fast złych cytowań** (Faza 1), bez pełnego kontraktu per-claim (Fazy 2–3). Plan poniżej przyjmuje ostrzejszą interpretację: każde twierdzenie musi być poparte cytowaniem rekordu z migawki; decyzja do potwierdzenia w Fazie 0.

---

## KROK 3 — Diagnoza wybranego niezmiennika (I-11)

### 3.1 Mapa: gdzie dziś żyje reguła

| Warstwa                              | Plik:linia                                                                                                                                                                            | Co robi / fragment reguły                                                                                                                                                                                                                                                                                         | Czy egzekwuje I-11?                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Wymaganie                            | `prd.md:42,56-58,109`; `roadmap.md:36,133-141`; `README.md:19,33,269,285`; `AGENTS.md:15,25,41`; `test-plan.md:43,55,173`                                                             | Definicja: odpowiedź wyłącznie z danych konta, AI nie zmyśla, źródła z rekordów pobranych w tym żądaniu                                                                                                                                                                                                           | **deklaruje** (dokument)                                                                                                  |
| Prompt dostawcy                      | `src/lib/ai/gemini.ts:7-16`                                                                                                                                                           | „Odpowiadaj wyłącznie na podstawie dostarczonego kontekstu… nigdy nie korzystaj z wiedzy spoza tego kontekstu” (`:9`), „Dla każdego twierdzenia … cytowanie dokładnej pary {type,id}” (`:10`), „Jeśli … brak … zwróć citations: []” (`:14`)                                                                       | **deklaruje** — instrukcja, nie gwarancja                                                                                 |
| Prompt / kontekst                    | `src/lib/ai/gemini.ts:18-19,58-73,75-92`                                                                                                                                              | Nota `limited: true`, budowa `contents` i wymuszony JSON (`responseMimeType: "application/json"`, `temperature: 0.1`, `maxOutputTokens: 1024`, `:86-90`)                                                                                                                                                          | **deklaruje** (kształt JSON wymuszony, treść nie)                                                                         |
| Parser cytowań                       | `src/lib/ai/grounding.ts:134-152`                                                                                                                                                     | `parseCitation`: dokładnie 2 klucze, `type` ∈ {client, vehicle, service}, `id` UUID, normalizacja do małych liter (`:141-151`)                                                                                                                                                                                    | **egzekwuje tylko kształt** (nie istnienie rekordu)                                                                       |
| Parser odpowiedzi modelu             | `src/lib/ai/grounding.ts:347-399`                                                                                                                                                     | `parseModelAnswer`: `answer` 1–4000 znaków (`:368-370`), `citations` ≤ 20 (`:374-376`), dedupe (`:382-396`); brak sprawdzania wobec migawki                                                                                                                                                                       | **egzekwuje tylko kształt i limity**                                                                                      |
| Wywołanie providera                  | `src/lib/ai/gemini.ts:186-192`                                                                                                                                                        | `parseModelAnswer(text)` → `null` mapuje na `invalid_response` (błąd dostawcy HTTP 502 w trasie `ask.ts:132-137`)                                                                                                                                                                                                 | **egzekwuje** tylko dla niepoprawnego JSON/kształtu                                                                       |
| Migawka danych (loader)              | `src/lib/ai/account-data.ts:84-122,294-341,343-474,476-550`                                                                                                                           | Stronicowane zapytania przez `.range()` i RLS (`.from("clients"/"vehicles"/"services")`, `:90-95,110-114,130+`), prefiltr SQL (`:343-474`), `limited` z `serializeAccountData(...).limited` (`:327`)                                                                                                              | **egzekwuje RLS** (dane tylko z konta), ale **nie jest jedną transakcją** (wiele żądań PostgREST: `:492-549`, `:367-469`) |
| Serializacja kontekstu               | `src/lib/ai/grounding.ts:264-345`                                                                                                                                                     | `serializeAccountData`: limit 60 000 znaków (`:280-283,300-303,320-323`), kompletność rodziców — auto bez klienta pomijane (`:291-295`), usługa bez auta pomijana (`:311-315`); zwraca `included` i `limited`                                                                                                     | **egzekwuje** granicę kontekstu i kompletność w obrębie przekazanej listy                                                 |
| Rozstrzyganie cytowań/źródeł         | `src/lib/ai/grounding.ts:154-221`                                                                                                                                                     | `resolveSource`: usługa wymaga auta w migawce (`:160-171`), auto wymaga klienta (`:184-195`), źródła budowane wyłącznie z wierszy map (`:154-221`)                                                                                                                                                                | **egzekwuje granicę źródeł**                                                                                              |
| Łączenie odpowiedzi                  | `src/lib/ai/grounding.ts:401-445`                                                                                                                                                     | `resolveGroundedAnswer`: mapy z `data` (`:412-420`), dedupe (`:424-432`), **`if (source !== null) sources.push(source)` — ciche pomijanie złych cytowań** (`:433-437`), zero źródeł → `AI_NO_MATCH_MESSAGE` (`:440-442`), **w przeciwnym razie zwraca narrację modelu bez zmian** (`:444`)                        | **egzekwuje granicę źródeł; NIE egzekwuje I-11 dla narracji i połyka błędy**                                              |
| Orkiestracja                         | `src/lib/ai/search.ts:30-99`                                                                                                                                                          | deadline (`:37-41`), `loadAccountData` (`:44`), pusta migawka → `AI_NO_DATA_MESSAGE`/`AI_NO_MATCH_MESSAGE` bez modelu (`:54-61`), `serializeAccountData` (`:63-64`), wywołanie `generateGroundedAnswer` (`:71-79`), `resolveGroundedAnswer({ data: serialized.included })` (`:88-93`)                             | **egzekwuje** przepływ i granicę `included`; nie egzekwuje I-11                                                           |
| Trasa HTTP                           | `src/pages/api/ai/ask.ts:37-141`                                                                                                                                                      | auth 401 (`:38-40`), walidacja wejścia 400 (`:42-64`), brak klienta 503 (`:69-72`), `withOperation("ai.search", 28_000)` (`:74-138`), 200 z `search.result` (`:81-83`), mapowanie błędów providera/danych (`:87-137`)                                                                                             | **egzekwuje kontrakt HTTP**, nie I-11                                                                                     |
| Parser odpowiedzi (klient + wspólny) | `src/lib/ai/validation.ts:118-160`; `src/lib/ai/ask-panel-state.ts:48-64`                                                                                                             | `parseAskResponse`: kształt `{answer, sources, limited}`, długość odpowiedzi, limit 50 źródeł (`validation.ts:5,135-139`), `href` źródła; `resolveAskResponse` zwraca błąd, gdy kształt zły                                                                                                                       | **egzekwuje tylko kształt** (nie sprawdza powiązania z DB — nie może)                                                     |
| UI                                   | `src/components/ai/AskPanel.tsx:602-629,768-788`                                                                                                                                      | Wysyła pytanie, renderuje `answer.answer` (`:771`), `limited` (`:772-776`) i karty `answer.sources` (`:777-786`, `SourceCard` `:92`)                                                                                                                                                                              | **nie egzekwuje** — renderuje to, co dostanie z serwera                                                                   |
| Testy / guardraile                   | `src/lib/ai/grounding.test.ts:379-418`; `src/lib/ai/search.test.ts:103-169`; `src/lib/ai-ask-route.integration.test.ts:235-310,519-534`; `src/lib/ai/guardrails.test.ts:9-20,443-476` | `grounding.test.ts:394-418` utrwala „keeps valid sources and drops invalid ones”; `ai-ask-route.integration.test.ts:519-534` utrwala „returns a fabricated narrative unchanged with the DB source (current contract limitation: narrative is not verified)”; guardrail zakazuje mutacji DB/`console` w runtime AI | **utrwala obecne ograniczenie**                                                                                           |

### 3.2 Wnioski diagnostyczne

1. **Warstwa modelu/providera nie egzekwuje reguły — tylko ją deklaruje.** `SYSTEM_PROMPT` (`gemini.ts:7-16`) instruuje model, a `responseMimeType: "application/json"` + `temperature: 0.1` (`gemini.ts:86-90`) gwarantują co najwyżej kształt JSON. Nie ma żadnej deterministycznej kontroli, czy treść odpowiedzi wynika z rekordów. `parseModelAnswer` (`grounding.ts:347-399`) sprawdza wyłącznie kształt cytowań (typ, UUID, liczba, dedupe), nie ich obecność w migawce.

2. **Błąd jest „połykany” zamiast zatrzymywać operację.** W `resolveGroundedAnswer` (`grounding.ts:424-444`) nieprawidłowe cytowanie (nieistniejący `id`, zły typ encji, brak auta/klienta w migawce) zwraca `null` z `resolveSource`, a pętla **po prostu je pomija** (`:433-437`). Jeżeli zostanie choć jedno ważne źródło, odpowiedź zwracana jest z narracją modelu bez zmian (`:444`). Test `grounding.test.ts:394-418` („keeps valid sources and drops invalid ones”) i `ai-ask-route.integration.test.ts:519-534` wprost utrwalają ten stan. To narusza zarówno I-11, jak i I-15 („brak cichych błędów”, `prd.md:44`): użytkownik nie wie, że część cytowań modelu była zmyślona.

3. **Brak powiązania twierdzeń z cytowaniami.** Kontrakt modelu `{ answer, citations }` (`gemini.ts:15`, `types.ts:3-6`, `grounding.ts:347-399`) ma jedną globalną listę cytowań. Nawet gdyby każde cytowanie było ważne, nie da się ustalić, które zdanie odpowiedzi jest poparte którym rekordem. Test `ai-ask-route.integration.test.ts:519-534` (odpowiedź `FABRICATED_ANSWER` z ważnym źródłem usługi) pokazuje, że guardrail „AI nie zmyśla usług” jest dziś spełniony tylko na poziomie listy źródeł, nie narracji.

4. **Egzekwowanie jest niespójne między warstwami.**
   - Zero ważnych źródeł → `AI_NO_MATCH_MESSAGE` i puste źródła (`grounding.ts:440-442`), ale **jeden ważny + kilka nieprawidłowych** → 200 z narracją modelu i przefiltrowanymi źródłami (`:433-437,444`). Brak zasady „wszystko albo nic”.
   - Kompletność rodziców jest sprawdzana dwukrotnie: w serializerze (`grounding.ts:291-315`) i ponownie w `resolveSource` (`:160-171,184-195`). Limit kontekstu 60 000 znaków jest liczony w serializerze (`:264-345`) i odpytuje go skaner (`account-data.ts:327`). Limit źródeł ≤ 50 jest egzekwowany tylko w parserze odpowiedzi (`validation.ts:5,135-139`), a po stronie serwera limit dotyczy cytowań ≤ 20 (`config.ts:3`). `limited` jest wyliczane w dwóch miejscach (`grounding.ts:274,343`, `search.ts:64`).
   - `parseModelAnswer` akceptuje `citations: []` z niepustym `answer` (`grounding.ts:347-399`), a dopiero resolver zamienia to na no-match (`:440-442`) — walidacja „brak dopasowania” jest więc rozdzielona między parser a resolver.

5. **Klient (UI) nie jest i nie może być strażnikiem ugruntowania.** `AskPanel` wysyła zapytanie i renderuje `answer.answer` oraz `answer.sources` (`AskPanel.tsx:602-629,768-788`); `resolveAskResponse` i `parseAskResponse` sprawdzają wyłącznie kształt odpowiedzi i `href` (`ask-panel-state.ts:48-64`, `validation.ts:118-160`). Klient nie ma dostępu do DB ani do migawki konta (RLS, sekrety serwerowe — `astro.config.mjs:21-22`, `AGENTS.md:8`), więc nie może zweryfikować, czy cytowanie istnieje. Jedynym „strażnikiem” narracji jest dziś ręczna ocena (`README.md:325-326`) — a to nie jest egzekwowanie w kodzie. (Nie ma tu zatem reguły, która dziś żyje tylko w kliencie; egzekucja jest wyłącznie serwerowa i niepełna — po refaktorze pozostaje na serwerze, w agregacie.)

6. **Brak atomowej migawki danych konta.** `loadAccountData` wykonuje wiele osobnych zapytań PostgREST: skany stronami (`account-data.ts:492-549`), a w prefiltrze kilka kolejnych zapytań (`:367-469`). Każde zapytanie to osobny stan bazy. `serializeAccountData` kompensuje to sprawdzaniem kompletności rodziców (`grounding.ts:291-315`), ale w razie równoległej zmiany rekordy mogą zostać uznane za `limited` lub po cichu pominięte, zamiast tworzyć spójną migawkę „z tego samego żądania”. Wymaganie `AGENTS.md:15` („rows fetched through RLS in the same request”) jest spełnione dosłownie, ale nie jako jeden spójny snapshot transakcyjny.

7. **Odpowiedź w języku pytania jest wyłącznie w prompcie** (`gemini.ts:13,70`), bez walidacji w parserze/resolverze (`grounding.ts:347-445`). To osobny, słabszy niezmiennik (I-12), ale wraca w agregacie jako opcjonalny warunek do rozważenia.

### 3.3 Werdykt per warstwa

| Warstwa                   | Egzekwuje I-11?        | Luka                                                                    |
| ------------------------- | ---------------------- | ----------------------------------------------------------------------- |
| Dokumentacja / PRD        | nie (definiuje)        | —                                                                       |
| Prompt modelu             | nie (deklaruje)        | brak wymuszania, model może zmyślać                                     |
| Parser cytowań/odpowiedzi | tylko kształt          | nie sprawdza istnienia rekordu                                          |
| Migawka/loader            | RLS + limit kontekstu  | brak jednej transakcji; wielokrotne zapytania                           |
| Resolver źródeł           | granica źródeł         | ciche pomijanie złych cytowań (`grounding.ts:433-437`)                  |
| Łączenie odpowiedzi       | nie                    | narracja bez zmian przy ≥ 1 źródle (`:444`), brak powiązania twierdzeń  |
| Trasa                     | kontrakt HTTP          | nie wie o naruszeniu ugruntowania                                       |
| UI / klient               | nie                    | tylko renderuje                                                         |
| Testy                     | utrwalają ograniczenie | `grounding.test.ts:394-418`, `ai-ask-route.integration.test.ts:519-534` |

---

## KROK 4 — Projekt agregatu-strażnika

### 4.1 Kontekst ograniczony i miejsce w kodzie

- **Bounded context:** „Wyszukiwanie historii usług AI” (odpowiedź na pytanie o historię).
- **Nowy moduł domenowy (czysty, bez I/O):** `src/lib/ai/grounded-answer.ts` (albo `src/lib/ai/domain/grounded-answer.ts`) — importuje tylko `config.ts`, `messages.ts`, `types.ts`, `records.ts` (`isUuid`). Nie importuje `env.ts`, `supabase.ts`, `fetch` ani loggera. Jest to moduł serwerowy (nie trafia do klienta); jeśli nie będzie importowany przez `AskPanel`, trzeba dopisać go do listy dozwolonych/forbidden w guardrailach i markerów bundla (patrz §5.4).
- **Repozytorium (serwerowe, I/O):** `src/lib/ai/account-snapshot-repository.ts` (interfejs + implementacja Supabase).
- **Usługa aplikacyjna:** `src/lib/ai/search.ts` staje się cienką orkiestracją `AskHistoryService` (ładowanie migawki → wywołanie modelu → `GroundedAnswer.fromDraft`); nie zawiera reguł ugruntowania.
- **Trasa:** `src/pages/api/ai/ask.ts` — tylko parsowanie wejścia, wywołanie usługi, mapowanie stanów/błędów domenowych na HTTP.

### 4.2 Model agregatu i niezmienniki

**Agregat root `GroundedAnswer`** (ephemeralny — odpowiedzi nie są persystowane, `AGENTS.md:15`, I-13) jest jedynym miejscem, które może stwierdzić, że odpowiedź jest ugruntowana. Wewnątrz trzyma:

- `claims: GroundedClaim[]` — uporządkowane twierdzenia odpowiedzi; każde ma `text` i niepustą listę `citations`;
- `sources: AnswerSource[]` — karty źródeł zbudowane **wyłącznie** z rekordów migawki (deduplikowane, w kolejności pierwszego wystąpienia);
- `limited: boolean` — przeniesione z migawki;
- `state: "grounded" | "no_match" | "no_data"`.

**Niezmienniki egzekwowane przez agregat:**

| ID   | Niezmiennik                                                                                                                                                                                                 | Jak egzekwowany                                                                                      |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| AI-1 | Odpowiedź istnieje tylko w stanie `grounded` (z niepustymi twierdzeniami i źródłami), `no_match` (brak dopasowania) lub `no_data` (puste konto)                                                             | Prywatny konstruktor; tylko fabryki `fromDraft`, `noMatch`, `noData`; brak publicznego settera       |
| AI-2 | Każde twierdzenie ma ≥ 1 cytowanie                                                                                                                                                                          | `fromDraft`: `claim.citations.length === 0` → `UnbackedClaimError`                                   |
| AI-3 | Każde cytowanie wskazuje rekord z migawki (właściwy typ; usługa→auto obecne, auto→klient obecny)                                                                                                            | `SourceIndex.resolve(citation)`; brak rekordu → `UngroundedCitationError`                            |
| AI-4 | Źródła budowane wyłącznie z wierszy migawki (żadnych danych modelu)                                                                                                                                         | `AnswerSource` tworzony w `SourceIndex` z `AccountSnapshot`                                          |
| AI-5 | Brak cichego filtrowania: jedno nieprawidłowe cytowanie odrzuca cały draft                                                                                                                                  | Pętla walidacji przed utworzeniem agregatu; wyjątek przerywa konstrukcję                             |
| AI-6 | Wszystkie limity w jednym miejscu: długość odpowiedzi (suma twierdzeń ≤ `AI_ANSWER_MAX_LENGTH`), liczba twierdzeń/cytatowań (≤ `AI_CITATIONS_MAX`), liczba źródeł (≤ 50), brak pustych/za długich twierdzeń | Walidacja w `fromDraft` przed budową stanu; naruszenie → `InvalidModelDraftError`                    |
| AI-7 | `limited` propaguje się z migawki; `no_match`/`no_data` mają stałe polskie komunikaty i puste źródła                                                                                                        | `noMatch(snapshot)` → `AI_NO_MATCH_MESSAGE`; `noData()` → `AI_NO_DATA_MESSAGE` (`messages.ts:15-17`) |
| AI-8 | Brak persystencji i brak logowania treści; agregat jest czysty (żadnych wywołań `supabase`/`fetch`/`console`)                                                                                               | Moduł czysty; statyczne guardraile `guardrails.test.ts:9-20,443-476`                                 |

**Uwaga o granicy egzekwowania:** agregat egzekwuje **strukturalne** ugruntowanie (każde twierdzenie ma ważne cytowanie z migawki, brak cytowań spoza migawki, brak cichego pomijania). Nie zweryfikuje semantycznie, czy tekst twierdzenia wiernie opisuje zacytowany rekord — to nadal ograniczenie modelu językowego. Plan uczciwie je odnotowuje; ewentualne pełne domknięcie (np. renderowanie twierdzeń z pól rekordu zamiast tekstu modelu) jest opcjonalnym rozszerzeniem Fazy 4, nie warunkiem I-11 w zakresie „odpowiedź opiera się na danych”.

### 4.3 Sygnatury i pseudokod agregatu

```ts
// src/lib/ai/grounded-answer.ts (czysty moduł domenowy)

export type AiEntityType = "service" | "vehicle" | "client";

export interface Citation {
  readonly type: AiEntityType;
  readonly id: string; // UUID małymi literami (normalizacja w parserze)
}

export interface ModelClaimDraft {
  readonly text: string;
  readonly citations: ReadonlyArray<Citation>;
}

export interface ModelAnswerDraft {
  readonly claims: ReadonlyArray<ModelClaimDraft>;
}

export interface AccountSnapshot {
  readonly clients: ReadonlyArray<ClientContextRow>;
  readonly vehicles: ReadonlyArray<VehicleContextRow>;
  readonly services: ReadonlyArray<ServiceContextRow>;
  readonly limited: boolean;
}

export type GroundingErrorCode = "invalid_model_draft" | "unbacked_claim" | "ungrounded_citation";

export class GroundingError extends Error {
  constructor(readonly code: GroundingErrorCode) {
    super(code);
  }
}
export class InvalidModelDraftError extends GroundingError {
  constructor(readonly reason: "shape" | "answer_limit" | "claim_limit") {
    super("invalid_model_draft");
  }
}
export class UnbackedClaimError extends GroundingError {
  constructor(readonly claimIndex: number) {
    super("unbacked_claim");
  }
}
export class UngroundedCitationError extends GroundingError {
  constructor(readonly citation: Citation) {
    super("ungrounded_citation");
  }
}

export class GroundedAnswer {
  private constructor(
    private readonly state: "grounded" | "no_match" | "no_data",
    private readonly claims: ReadonlyArray<{ text: string; sources: ReadonlyArray<AnswerSource> }>,
    private readonly sources: ReadonlyArray<AnswerSource>,
    private readonly limited: boolean,
  ) {}

  // Jedyne wejście dla odpowiedzi modelu. Fail-fast: rzuca GroundingError.
  static fromDraft(draft: ModelAnswerDraft, snapshot: AccountSnapshot): GroundedAnswer {
    // 1. Walidacja kształtu i limitów (AI-6):
    //    - draft musi być obiektem z tablicą claims
    //    - każde claim.text po trim: 1..N znaków, bez znaków kontrolnych
    //    - suma długości claim.text <= AI_ANSWER_MAX_LENGTH
    //    - łączna liczba cytowań <= AI_CITATIONS_MAX
    //    -> w przeciwnym razie throw InvalidModelDraftError(...)
    //
    // 2. Jawny stan braku dopasowania (AI-7):
    //    - claims.length === 0 -> return GroundedAnswer.noMatch(snapshot)
    //    (model nie twierdzi nic; nie wolno zwrócić jego tekstu)
    //
    // 3. Indeks źródeł z migawki (AI-3, AI-4):
    //    index = new SourceIndex(snapshot)
    //    dla każdego claim (indeks i):
    //      if (claim.citations.length === 0) throw new UnbackedClaimError(i)
    //      resolved = []
    //      dla każdego citation w claim.citations:
    //        source = index.resolve(citation)  // null, gdy brak rekordu / zły typ / brak rodzica
    //        if (source === null) throw new UngroundedCitationError(citation)
    //        resolved.push(source)
    //      dedupe resolved po (source.type, source.id)
    //      collect sources globalnie (dedupe w kolejności pierwszego wystąpienia)
    //
    // 4. return new GroundedAnswer("grounded", claimsZrodlami, sources, snapshot.limited)
  }

  static noMatch(snapshot: AccountSnapshot): GroundedAnswer {
    return new GroundedAnswer("no_match", [], [], snapshot.limited);
  }

  static noData(limited = false): GroundedAnswer {
    return new GroundedAnswer("no_data", [], [], limited);
  }

  // Mapowanie na DTO brzegowe (jedno miejsce decydujące o treści odpowiedzi):
  toResult(): AiAskResult {
    if (this.state === "no_data") {
      return { answer: AI_NO_DATA_MESSAGE, sources: [], limited: this.limited };
    }
    if (this.state === "no_match") {
      return { answer: AI_NO_MATCH_MESSAGE, sources: [], limited: this.limited };
    }
    return {
      answer: this.claims.map((claim) => claim.text).join(" "),
      sources: [...this.sources],
      limited: this.limited,
    };
  }
}

// Wewnętrzny indeks źródeł — nie eksportowany poza moduł
class SourceIndex {
  constructor(private readonly snapshot: AccountSnapshot) {}

  resolve(citation: Citation): AnswerSource | null {
    // client: clientsById.get(id) -> clientSource(row) albo null
    // vehicle: vehiclesById.get(id) -> client = clientsById.get(row.client_id);
    //          brak auta lub klienta -> null; inaczej vehicleSource(row, client)
    // service: servicesById.get(id) -> vehicle = vehiclesById.get(row.vehicle_id);
    //          brak usługi lub auta -> null; inaczej serviceSource(row, vehicle)
    // (reguły zgodne z dzisiejszym resolveSource, grounding.ts:154-221)
  }
}
```

**Dodatkowo — adapter zgodności (Faza 1, do usunięcia w Fazie 2):**

```ts
// Dziś model zwraca { answer: string, citations: Citation[] } (gemini.ts:15, types.ts:3-6).
// W Fazie 1 normalizujemy ten kształt do jednego claima:
function legacyDraftToClaims(draft: { answer: string; citations: Citation[] }): ModelAnswerDraft {
  if (draft.citations.length === 0) {
    // Model jawnie zgłasza brak dopasowania (prompt: citations: [] gdy brak informacji, gemini.ts:14).
    return { claims: [] };
  }

  return { claims: [{ text: draft.answer, citations: draft.citations }] };
}
```

W Fazie 1 naprawia to najważniejszą lukę: **żadne cytowanie nie jest już po cichu pomijane** (draft z jakimkolwiek cytowaniem spoza migawki → `UngroundedCitationError`), a pusta lista cytowań → jawny `no_match`. W Fazie 2 kontrakt modelu przechodzi na `{ claims: [{ text, citations }] }`, więc `UnbackedClaimError` zamyka także lukę „narracja bez przypisanego źródła”.

### 4.4 Repozytorium i pojedyncza transakcja migawki

**Interfejs (serwerowy):**

```ts
// src/lib/ai/account-snapshot-repository.ts
export interface AccountSnapshotRepository {
  loadForQuestion(input: { question: string; signal: AbortSignal }): Promise<AccountSnapshot>; // rzuca AccountDataLoadError (mapowany na 500/504)
}
```

**Implementacja `SupabaseAccountSnapshotRepository`:**

- Wywołuje `supabase.rpc("ai_account_snapshot", { p_terms: extractSearchTerms(question) })` (albo `p_patterns` z już escapowanymi wzorcami) zwracające `jsonb` z kluczami `clients`, `vehicles`, `services`, `limited`.
- **DLACZEGO transakcja / jedna instrukcja:** wszystkie trzy tabele są czytane w **jednym zapytaniu SQL** (`with ... select jsonb_build_object(...)`), więc Postgres widzi je w jednym snapshotcie transakcyjnym; nie ma sytuacji, w której usługa wskazuje auto, którego nie było w migawce, bo między kolejnymi zapytaniami ktoś usunął auto (`account-data.ts:492-549` dziś robi osobne żądania). To eliminuje potrzebę „kompensacyjnych” sprawdzeń kompletności rodziców w `serializeAccountData` (`grounding.ts:291-328`) i w `resolveSource` (`:160-171,184-195`) — pozostaje jedna definicja kompletności w repozytorium/agregacie.
- **RLS pozostaje granicą własności:** funkcja jest `security invoker` (domyślna) i `stable`, wywoływana przez uwierzytelnionego użytkownika; polityki RLS z migracji (`...clients_and_vehicles.sql:16-31,61-76`; `...services_history.sql:25-40`) działają bez zmian. Nie dodajemy żadnych uprawnień ponad `execute` dla roli `authenticated` (i `revoke` z `public`/`anon`).
- **Prefiltr i limit kontekstu:** `extractSearchTerms` zostaje w TypeScript (`grounding.ts:223-243`), a funkcja SQL aplikuje te same warunki `ILIKE` (z escapowaniem `%`/`_` jak `escapeLikePattern`, `records.ts:346-348`) i zwraca `limited: true`, gdy zbiór przekracza `AI_CONTEXT_MAX_CHARS` / limity skanu (`config.ts:21-25`). Logika limitu kontekstu przenosi się w jedno miejsce (SQL + walidacja w repozytorium), zamiast być liczona i w serializerze (`grounding.ts:264-345`), i w skanerze (`account-data.ts:327`).
- **Brak `save()`:** agregat jest efemeryczny, bo pytania i odpowiedzi nie mogą być persystowane (I-13, `AGENTS.md:15`). Gdyby w przyszłości wymagano zapisu, repozytorium doda `save(aggregate)` w tej samej transakcji; teraz jawnie tego nie ma.
- **Migracja i typy:** nowa migracja `supabase/migrations/YYYYMMDDHHmmss_ai_account_snapshot.sql`; `npm run db:types` regeneruje `src/lib/database.types.ts` (nie ręcznie, `AGENTS.md:11`); testy pgTAP izolacji/RLS (`AGENTS.md:12`, `test-plan.md:162-166`); produkcja — migracja ręczna po zielonym CI (`AGENTS.md:52`). To zmiana względem historycznego „S-04 adds no database migrations” (`AGENTS.md:15`) — dotyczy S-04, nie tego refaktoru; wymaga świadomej zgody w Fazie 0. Jeśli migracja zostanie odrzucona, repozytorium może pozostać adapterem na obecnym loaderze, ale wtedy atomowość migawki jest osłabiona (i tak trzeba ją opisać jako znane ograniczenie).

**Pseudokod funkcji SQL:**

```sql
create or replace function public.ai_account_snapshot(p_terms text[])
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with visible_clients as (
    select id, full_name, phone, created_at from public.clients
  ),
  visible_vehicles as (
    select id, client_id, make, model, registration_number, created_at from public.vehicles
  ),
  visible_services as (
    select id, vehicle_id, service_date, description, created_at from public.services
  ),
  -- gdy zbiór nie mieści się w AI_CONTEXT_MAX_CHARS: filtruj po p_terms (ILIKE na *_sort)
  -- i dołącz brakujących rodziców, zachowując kompletność usługa -> auto -> klient
  snapshot as (
    select jsonb_build_object(
      'clients', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at, c.id) from visible_clients c), '[]'::jsonb),
      'vehicles', coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at, v.id) from visible_vehicles v), '[]'::jsonb),
      'services', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at, s.id) from visible_services s), '[]'::jsonb)
    ) as data
  )
  select data from snapshot;
$$;

revoke all on function public.ai_account_snapshot(text[]) from public;
grant execute on function public.ai_account_snapshot(text[]) to authenticated;
```

(Powyższy szkic pokazuje strukturę jednej instrukcji/transakcji i `security invoker`; pełna implementacja z prefiltrzem, limitami i `limited` powstaje w Fazie 3 po testach pgTAP. `limited` może być osobnym kluczem lub wyliczany w repozytorium na podstawie rozmiaru `data` — wtedy też w jednym miejscu.)

### 4.5 Cienka trasa i usługa aplikacyjna

**Usługa aplikacyjna `AskHistoryService.ask`:**

```ts
// src/lib/ai/search.ts (serwerowy)
async function askHistory(input: {
  snapshotRepo: AccountSnapshotRepository;
  generate: (req: GenerateRequest) => Promise<ProviderResult<ModelAnswerDraft>>;
  question: string;
  config: GroundedSearchConfig;
  now?: () => number;
  signal: AbortSignal;
}): Promise<GroundedAnswer> {
  const snapshot = await input.snapshotRepo.loadForQuestion({ question: input.question, signal: input.signal });

  if (snapshot.clients.length === 0 && snapshot.vehicles.length === 0 && snapshot.services.length === 0) {
    // Jak dziś search.ts:54-60: pusty wycinek przy limited=true to no-match, nie brak danych.
    return snapshot.limited ? GroundedAnswer.noMatch(snapshot) : GroundedAnswer.noData(false);
  }

  const contextText = serializeSnapshotContext(snapshot); // tylko z migawki; cap 60k już w repozytorium
  const draft = await input.generate({
    question: input.question,
    contextText,
    limited: snapshot.limited,
    timeoutMs: /* pozostały budżet, jak dziś search.ts:65-79 */,
  });
  // Błąd providera jest zwracany jako ProviderResult (timeout/rate_limited/unavailable/invalid_response),
  // a nie jako wyjątek domenowy; mapowanie w trasie jak dziś.

  return GroundedAnswer.fromDraft(draft.value, snapshot); // rzuca GroundingError (fail-fast)
}
```

**Trasa `POST /api/ai/ask` po refaktorze:**

```ts
export const POST: APIRoute = async (context) => {
  // 1. auth + parse wejścia (bez zmian): 401, 400 (ask.ts:38-64)
  // 2. brak konfiguracji Supabase -> 503 (ask.ts:69-72)
  // 3. jedna operacja: withOperation(logger, { name: "ai.search", budgetMs: AI_OPERATION_BUDGET_MS }, () => askHistory(...))
  // 4. mapowanie wyniku:
  //    ok + GroundedAnswer -> 200 answer.toResult()
  //    GroundingError:
  //      - InvalidModelDraftError -> 502 { error: AI_ANSWER_FAILED_MESSAGE }, log errorCode: "invalid_response"
  //      - UnbackedClaimError / UngroundedCitationError -> 502 { error: AI_ANSWER_FAILED_MESSAGE },
  //        log errorCode: "ungrounded_answer" (nowy bezpieczny kod; tylko metadane, zero treści)
  //    provider timeout / rate_limited / unavailable / invalid_response -> jak dziś (ask.ts:114-137)
  //    data_failed -> 500; deadline/data timeout -> 504; internal -> 500 (jak dziś)
});
```

**Mapowanie błędów domenowych:**

| Sytuacja                                              | Wyjątek / stan            | HTTP | Treść                                                         | Log (wyłącznie bezpieczne pola)                                                 |
| ----------------------------------------------------- | ------------------------- | ---- | ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Model zwrócił zły kształt / przekroczył limity draftu | `InvalidModelDraftError`  | 502  | `{ "error": AI_ANSWER_FAILED_MESSAGE }`                       | `operation: "ai.search"`, `provider: "gemini"`, `errorCode: "invalid_response"` |
| Twierdzenie bez cytowania                             | `UnbackedClaimError`      | 502  | `{ "error": AI_ANSWER_FAILED_MESSAGE }`                       | `provider: "gemini"`, `errorCode: "ungrounded_answer"`                          |
| Cytowanie spoza migawki / zły typ / brak rodzica      | `UngroundedCitationError` | 502  | `{ "error": AI_ANSWER_FAILED_MESSAGE }`                       | `provider: "gemini"`, `errorCode: "ungrounded_answer"`                          |
| Brak twierdzeń/cytatowań (draft `claims: []`)         | stan `no_match`           | 200  | `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited }`       | `operation.completed` (jak dziś)                                                |
| Puste konto bez `limited`                             | stan `no_data`            | 200  | `{ answer: AI_NO_DATA_MESSAGE, sources: [], limited: false }` | `operation.completed`, brak wywołania providera                                 |
| Puste okno danych przy `limited: true`                | stan `no_match`           | 200  | `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true }` | `operation.completed`, brak wywołania providera                                 |
| Brak konfiguracji Supabase                            | brak klienta              | 503  | `{ "error": AI_DATA_FAILED_MESSAGE }`                         | `ai.unavailable` (jak dziś)                                                     |

**Dlaczego 502, a nie 200 z `AI_NO_MATCH_MESSAGE`:** `UngroundedCitationError`/`UnbackedClaimError` oznaczają, że model złamał kontrakt ugruntowania — to awaria wyszukiwania, nie „brak pasujących danych”. Guardrail „żadna operacja nie kończy się cichym błędem” (`prd.md:44`) i przycisk „Spróbuj ponownie” (`AskPanel.tsx:648-661,751-765`) sprawiają, że 502 z polskim komunikatem jest uczciwe. Alternatywa (200 no-match) zostaje odrzucona jako myląca, chyba że właściciel produktu świadomie zdecyduje inaczej w Fazie 0.

**Egzekucja przeniesiona z klienta na serwer?** Dla I-11 klient nigdy nie był strażnikiem (patrz §3.2 pkt 5); po refaktorze `AskPanel` pozostaje cienkim rendererem (`AskPanel.tsx:768-788`), a `parseAskResponse` (`validation.ts:118-160`) pozostaje tylko walidacją kształtu odpowiedzi HTTP. Żadna reguła nie przenosi się z klienta na serwer, bo nie było jej na kliencie — całe egzekwowanie ugruntowania jest po stronie serwera, w agregacie.

---

## KROK 5 — Before/after, plan faz, testy, nazwy

### 5.1 Before/after dla każdego dzisiejszego miejsca reguły

| Miejsce dziś                                                                                      | Before                                                                                                                     | After                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/ai/gemini.ts:7-16` (`SYSTEM_PROMPT`)                                                     | Prompt deklaruje ugruntowanie i prosi o globalną listę cytowań `{answer, citations}`; jedyny „strażnik” narracji           | Prompt prosi o `{ claims: [{ text, citations }] }` (Faza 2); nadal instruuje, ale nie jest już jedynym strażnikiem — waliduje agregat                                                       |
| `src/lib/ai/gemini.ts:186-192`                                                                    | `parseModelAnswer(text)` → `null` → `invalid_response`                                                                     | Parser kształtu wydzielony/współdzielony z agregatem; błąd kształtu → `InvalidModelDraftError` (lub `invalid_response`)                                                                     |
| `src/lib/ai/grounding.ts:134-152` (`parseCitation`)                                               | Waliduje kształt cytowania; nie sprawdza istnienia rekordu                                                                 | Normalizacja cytowania zostaje; sprawdzenie istnienia przenosi się do `GroundedAnswer.fromDraft` (`SourceIndex.resolve`)                                                                    |
| `src/lib/ai/grounding.ts:154-221` (`resolveSource`)                                               | Zwraca `null` przy braku rekordu/rodzica; wywołujący pomija `null`                                                         | Logika budowy źródła w `SourceIndex` (wewnątrz agregatu); brak rekordu → `UngroundedCitationError` (fail-fast)                                                                              |
| `src/lib/ai/grounding.ts:264-345` (`serializeAccountData`)                                        | Limit 60 000 znaków + kompletność rodziców w pamięci; zwraca `included` i `limited`                                        | Limit i kompletność w jednej migawce z repozytorium (Faza 3) lub w walidacji migawki; serializacja kontekstu tylko z migawki bez kompensacyjnych filtrów                                    |
| `src/lib/ai/grounding.ts:347-399` (`parseModelAnswer`)                                            | Waliduje `answer` i globalne `citations`; akceptuje `citations: []` z tekstem                                              | Parser draftu `claims` w agregacie; limity i kształt → `InvalidModelDraftError`; pusty draft → jawny `no_match`                                                                             |
| `src/lib/ai/grounding.ts:401-445` (`resolveGroundedAnswer`)                                       | Dedupe cytowań, **ciche pomijanie** nieprawidłowych (`:433-437`), zwrot narracji modelu bez zmian przy ≥ 1 źródle (`:444`) | Zastąpione przez `GroundedAnswer.fromDraft` / `toResult`; brak pomijania, brak zwrotu nieugruntowanej narracji                                                                              |
| `src/lib/ai/search.ts:44-95` (`runGroundedSearch`)                                                | Ładuje dane, serializuje, woła model, woła resolver; sam decyduje o `no_data`/`no_match`                                   | Cienka usługa `AskHistoryService`: repozytorium migawki → provider → `GroundedAnswer.fromDraft`; stany i błędy domenowe zwracane jawnie                                                     |
| `src/lib/ai/account-data.ts:476-550` (i `:84-474`)                                                | Wiele niezależnych zapytań PostgREST i skanów; `limited` liczony przez `serializeAccountData`                              | `SupabaseAccountSnapshotRepository.loadForQuestion` — jedno wywołanie RPC / jedna transakcja (Faza 3); logika prefiltrów przeniesiona do funkcji SQL lub jawnie udokumentowane ograniczenie |
| `src/pages/api/ai/ask.ts:74-138`                                                                  | `withOperation` zwraca `GroundedSearchResult`/błędy providera; mapowanie HTTP                                              | Bez zmian dla kontraktu HTTP; dochodzi mapowanie `GroundingError` → 502 z bezpiecznym `errorCode` (mapowanie w jednym miejscu)                                                              |
| `src/lib/ai/ask-panel-state.ts:48-64`; `src/lib/ai/validation.ts:118-160`                         | Walidacja kształtu odpowiedzi po stronie klienta; render surowej odpowiedzi                                                | Bez zmian kontraktu odpowiedzi; walidacja kształtu pozostaje, nie jest strażnikiem ugruntowania                                                                                             |
| `src/components/ai/AskPanel.tsx:602-629,768-788`                                                  | Renderuje `answer.answer` i `sources` bez wiedzy o cytowaniach                                                             | `toResult()` zawsze zwraca albo ugruntowaną odpowiedź, albo stały komunikat no-match/no-data; opcjonalnie źródła per claim w Fazie 4                                                        |
| `src/lib/ai/grounding.test.ts:379-418`                                                            | Testy utrwalają „drops citations…” i „keeps valid sources and drops invalid ones”                                          | Testy odwrócone: złe cytowanie → `UngroundedCitationError` (dla całego draftu); dodane przypadki legal/illegal (patrz §5.3)                                                                 |
| `src/lib/ai-ask-route.integration.test.ts:519-534`                                                | Test utrwala zwrot wymyślonej narracji z ważnym źródłem (200)                                                              | Test zmieniony: wymyślone cytowanie/narracja bez pokrycia → 502 `AI_ANSWER_FAILED_MESSAGE`; brak treści modelu w odpowiedzi i logach                                                        |
| `src/lib/ai/search.test.ts:151-169`                                                               | „empty citations” i „unknown citations” → 200 no-match                                                                     | „empty citations” → 200 no-match; „unknown citations” → błąd domenowy → 502 (lub stan wybrany w Fazie 0)                                                                                    |
| `src/lib/ai/guardrails.test.ts:9-20,443-476`                                                      | Zakazuje `console` i mutacji DB w runtime AI, zakazuje SDK providerów                                                      | Dodatkowo: nowy moduł domenowy nie importuje `supabase`/`env`/`fetch`; `grounded-answer.ts` na liście dozwolonych/`FORBIDDEN_MODULES` zgodnie z decyzją; brak zapisu odpowiedzi             |
| `README.md:19,33,269,285`; `AGENTS.md:15,25,41`; `test-plan.md:173`; `context/domain/glossary.md` | Dokumentacja opisuje ograniczenie „narracja nieweryfikowana semantycznie”                                                  | Opis nowego kontraktu: agregat `GroundedAnswer`, błędy domenowe, fail-fast, brak cichego filtrowania, per-claim citations; wpisy w glosariuszu                                              |

### 5.2 Plan faz refaktoru

Projekt ma dyscyplinę testów: Vitest (`npm test`, `src/**/*.test.ts`, `AGENTS.md:12,25`), testy integracyjne tras ze stubowanym `fetch` (`src/lib/ai-ask-route.integration.test.ts`), pgTAP (`npm run db:test`, `AGENTS.md:31`), statyczne guardraile (`guardrails.test.ts`, `logging-static.test.ts`), build + `check:bundle` (`AGENTS.md:26-27`), HTTP integration (`AGENTS.md:29`), E2E Playwright (`AGENTS.md:30`). Dlatego **Fazy 1–3 idą test-first** (RED → GREEN → refactor); Faza 4 to dokumentacja i ręczna ocena.

| Faza                                                                              | Zakres                                                                                                                                                                                                                                                                                                                                                                                                                 | Test-first?                                                                                                                                                                                      | Bramka wyjścia                                                                                                                                                                                  |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Faza 0 — decyzje kontraktowe**                                                  | Potwierdzić ostrą interpretację I-11 (per-claim), mapping `GroundingError → 502` + `errorCode: "ungrounded_answer"`, zgodę na migrację RPC `ai_account_snapshot` (albo jawnie zaakceptować brak atomowości); zaktualizować notatkę decyzyjną w folderze zmiany                                                                                                                                                         | nie (decyzje)                                                                                                                                                                                    | Zapisane decyzje + potwierdzenie zakresu; brak kodu                                                                                                                                             |
| **Faza 1 — agregat `GroundedAnswer` + fail-fast na cytowaniach (adapter legacy)** | Nowy czysty moduł `src/lib/ai/grounded-answer.ts` (typy, błędy, `fromDraft`, `noMatch`, `noData`, `toResult`, `SourceIndex`); podłączenie `resolveGroundedAnswer`/`search.ts` do agregatu z adapterem `{answer, citations}` → 1 claim; aktualizacja testów utrwalających pomijanie                                                                                                                                     | **tak** — najpierw `src/lib/ai/grounded-answer.test.ts` (RED), potem implementacja, potem aktualizacja `grounding.test.ts:379-418`, `search.test.ts`, `ai-ask-route.integration.test.ts:260-310` | `npm test` zielony; `ai-ask-route.integration.test.ts` pokazuje 502 dla cytowania spoza migawki i 200 no-match dla pustych cytowań                                                              |
| **Faza 2 — kontrakt per-claim end-to-end**                                        | Zmiana `SYSTEM_PROMPT` i `generateGroundedAnswer` na `{ claims: [{ text, citations }] }`; parser draftu w agregacie; usunięcie adaptera legacy; mapowanie `UnbackedClaimError`/`InvalidModelDraftError` w `ask.ts`; testy promptu (`gemini.test.ts`), parsera, integracji trasy z fałszywym Gemini (claims z/bez cytowań, mieszanka ważnych i nieważnych)                                                              | **tak** — najpierw testy `gemini.test.ts`, `grounding.test.ts`, `ai-ask-route.integration.test.ts`, potem implementacja                                                                          | Wszystkie testy zielone; `ai-ask-route.integration.test.ts:519-534` zastąpiony testem odrzucenia nieugruntowanej odpowiedzi; logi tylko `operation`/`provider`/`errorCode` (test `log-capture`) |
| **Faza 3 — atomowa migawka konta (repozytorium)**                                 | Migracja z funkcją `public.ai_account_snapshot` (`security invoker`, `stable`, RLS, `limited`), `npm run db:types`; `SupabaseAccountSnapshotRepository`; `AskHistoryService` korzysta z repozytorium; usunięcie kompensacyjnych filtrów tam, gdzie pokrywa je migawka; test pgTAP `supabase/tests/database/ai_account_snapshot_test.sql` (izolacja dwóch kont, anon, prefiltr, limit, kompletność rodziców, `limited`) | **tak** — najpierw pgTAP (RED na braku funkcji/niezgodności), potem migracja; aktualizacja `account-data.test.ts`/`search.test.ts` i stubów RPC                                                  | `npm run db:reset && npm run db:test` PASS; `npm run db:types` bez różnic; `npm test` zielony; migracja produkcyjna opisana jako ręczna (`AGENTS.md:52`)                                        |
| **Faza 4 — UI, dokumentacja, ręczna ocena**                                       | `AskPanel` bez zmian kontraktu (opcjonalnie prezentacja źródeł per claim); aktualizacja `README.md:19,33,262-269,285,321-328`, `AGENTS.md:15,25,41`, `test-plan.md:173`, `context/domain/glossary.md`; nowe markery serwerowych modułów w `scripts/check-bundle.mjs` i `guardrails.test.ts`; ręczna eval AI (`README.md:321-328`)                                                                                      | nie (dokumentacja + ręczna ocena); statyczne guardraile tak                                                                                                                                      | `npm run verify`, `npm run build`, `npm run check:bundle`, `npm run smoke`, `npm run test:http`, `npm run test:e2e`; ręczna ocena ≥ dotychczasowy poziom (3/3)                                  |

**Kolejność i zależności:** Faza 1 może wejść niezależnie od Fazy 2 (fix bezpieczeństwa: koniec cichego pomijania cytowań). Faza 2 zależy od Fazy 1 (agregat + `GroundedClaim`). Faza 3 jest niezależna od Fazy 2 (można równolegle po Fazie 1), ale dotyka migracji i typów — wymaga decyzji z Fazy 0. Faza 4 domyka kontrakty i dokumentację po 1–3.

### 5.3 Przypadki testowe dla niezmiennika (legalne i nielegalne)

Testy jednostkowe agregatu (`src/lib/ai/grounded-answer.test.ts`), trasy z stubem `fetch` (`ai-ask-route.integration.test.ts`), pgTAP (migawka RLS) i statyczne guardraile.

**Legalne operacje / przejścia:**

1. Draft z jednym claimem i ważnym cytowaniem usługi (usługa + jej auto w migawce) → `GroundedAnswer.toResult()` = `{ answer: claim.text, sources: [serviceSource], limited }`; `SourceCard` usługi ma `href: /vehicles/<vehicleId>`.
2. Draft z ważnym cytowaniem auta (klient w migawce) → źródło `vehicle` z `ownerName` z migawki.
3. Draft z ważnym cytowaniem klienta → źródło `client` z `fullName` i `phone`.
4. Draft z wieloma claimami i mieszanymi typami cytowań → źródła zunifikowane, zdeduplikowane, w kolejności pierwszego wystąpienia; każde twierdzenie ma własne źródła.
5. Claim z wieloma cytowaniami (np. dwie usługi) → wszystkie ważne, źródła zdeduplikowane.
6. Duplikaty cytowań w claimie / across claims → dedupe po `(type, id)`.
7. Cytowanie z `id` wersalikami → normalizacja do małych liter (`grounding.ts:151`), trafia w migawkę.
8. `claims: []` (lub `citations: []` w adapterze legacy) → stan `no_match`: `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited }`, 200; brak treści modelu w odpowiedzi.
9. Puste konto (`limited: false`) → `GroundedAnswer.noData(false)`: `{ answer: AI_NO_DATA_MESSAGE, sources: [], limited: false }`, 200, provider nie wołany; puste okno przy `limited: true` → `GroundedAnswer.noMatch(snapshot)`: `{ answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true }` (zgodnie z `search.ts:54-60` i `search.test.ts:91-101`).
10. `limited: true` z migawki → propaguje się do wyniku (zarówno `grounded`, jak i `no_match`).
11. Migawka zawierająca tylko wiersze konta (test integracyjny z dwoma kontami / pgTAP) → cytowanie cudzego rekordu nie istnieje w migawce i nie może dać źródła.
12. Odpowiedź zachowuje DTO `{ answer, sources, limited }` i nagłówek `Cache-Control: no-store` (`ask.ts:18-25`).
13. Brak odpowiedzi modelu / błąd providera `timeout|rate_limited|unavailable|invalid_response` → dotychczasowe mapowanie (`ask.ts:114-137`), bez zmiany.
14. Migawka RPC: konto A widzi tylko swoje wiersze; anon nie widzi nic; `limited` ustawione przy przekroczeniu limitu; prefiltr zwraca dopasowane wiersze wraz z rodzicami (pgTAP).

**Nielegalne operacje (fail-fast; oczekiwany nazwany błąd domenowy i mapowanie HTTP):**

1. Cytowanie z `id`, którego nie ma w migawce → `UngroundedCitationError(citation)` → 502 `AI_ANSWER_FAILED_MESSAGE`; odpowiedź nie zawiera treści modelu ani źródeł; log tylko `operation`/`provider`/`errorCode`.
2. Cytowanie z poprawnym UUID istniejącego rekordu, ale złym `type` (np. id usługi jako `vehicle`) → `UngroundedCitationError`.
3. Cytowanie usługi, której auto nie istnieje w migawce (niekompletny łańcuch rodziców) → `UngroundedCitationError`.
4. Cytowanie auta, którego klient nie istnieje w migawce → `UngroundedCitationError`.
5. Mieszanka: 1 ważne cytowanie + 1 nieprawidłowe w tym samym claimie (lub w różnych claimach) → `UngroundedCitationError` dla całego draftu (all-or-nothing; brak częściowych źródeł) — **odwraca dzisiejszy test `grounding.test.ts:394-418`**.
6. Claim z pustą listą cytowań (przy niepustej liście claims) → `UnbackedClaimError(claimIndex)` → 502.
7. Niepusty tekst claima poza granicami (pusty po trim, za długi, suma > `AI_ANSWER_MAX_LENGTH`) → `InvalidModelDraftError("answer_limit")` → 502.
8. Zbyt wiele cytowań (> `AI_CITATIONS_MAX`) lub twierdzeń (> ustalony limit) → `InvalidModelDraftError("claim_limit")` → 502.
9. Zły kształt draftu (brak `claims`, `claims` nie-tablica, `citations` nie-tablica, cytowanie z nadmiarowymi kluczami, `type` spoza słownika, `id` nie-UUID) → `InvalidModelDraftError("shape")` → 502.
10. Cytowanie rekordu istniejącego w innym koncie (poprawny UUID innego konta) → nie ma go w migawce (RLS) → `UngroundedCitationError`; brak wycieku danych konta B w odpowiedzi i logach (test dwukontowy).
11. Wymyślona narracja z ważnym cytowaniem w kontrakcie per-claim: twierdzenie bez własnego cytowania → `UnbackedClaimError`; (jeśli twierdzenie ma ważne cytowanie, ale semantycznie nie zgadza się z treścią rekordu — nadal wymaga ręcznej oceny; patrz Ryzyka).
12. Logowanie błędu ugruntowania: brak pytań, odpowiedzi, kontekstu, opisów usług, nazwisk, telefonów, numerów rejestracyjnych i surowych odpowiedzi providera w logach (asercje `log-capture`, `AGENTS.md:13-14`).
13. Statyczny guardrail: nowy moduł domenowy nie wykonuje `insert/update/delete/upsert`, nie używa `console`, nie importuje `supabase`/`env` (`guardrails.test.ts`).
14. Zachowanie kontraktu „brak persystencji”: po żądaniu `/api/ai/ask` nie powstają żadne nowe wiersze w tabelach (I-13).

### 5.4 Nowe nazwy „load-bearing” do zarejestrowania

Projekt nie prowadzi osobnego rejestru kontraktów poza `context/domain/glossary.md` (glosariusz terminów z kolumnami „Nazwa w kodzie” i „Jak tego NIE nazywać”) oraz regułami w `AGENTS.md` i statycznymi guardrailami. Po przyjęciu planu należy zarejestrować:

**W `context/domain/glossary.md` (nowe wiersze + zakazane nazwy):**

| Termin (PL)                 | Co znaczy                                                                                                                   | Nazwa w kodzie                                                                              | Jak tego NIE nazywać                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **Migawka konta**           | Niezmienny zbiór wierszy klientów/aut/usług konta pobrany przez RLS w jednym żądaniu/transakcji; podstawa ugruntowania      | `AccountSnapshot`, `AccountSnapshotRepository`, `SupabaseAccountSnapshotRepository`         | `dump`, `cache`, `context` (kontekst to zserializowany tekst migawki), `accountData` bez `Snapshot` |
| **Ugruntowana odpowiedź**   | Odpowiedź AI istniejąca tylko jako `GroundedAnswer` (grounded/no_match/no_data); jedyne wyjście dla użytkownika             | `GroundedAnswer`, `GroundedAnswer.fromDraft`, `GroundedAnswer.toResult`                     | `answer object`, `AI response` (to DTO HTTP), `result` bez kwalifikatora                            |
| **Twierdzenie**             | Pojedyncza wypowiedź odpowiedzi z listą cytowań; nie istnieje bez ≥ 1 ważnego cytowania                                     | `GroundedClaim` / `ModelClaimDraft`                                                         | `sentence`, `paragraph`, `claim` bez kontekstu                                                      |
| **Cytowanie**               | Para `{type, id}` wskazująca rekord w migawce                                                                               | `Citation` (transport: `AiCitation`)                                                        | `źródło` / `source` (źródło to karta DB `AnswerSource`/`AiSource`)                                  |
| **Źródło / karta źródła**   | Karta zbudowana z rekordu migawki, nie z tekstu modelu                                                                      | `AnswerSource` (DTO: `AiSource`)                                                            | `citation`, `reference`                                                                             |
| **Naruszenie ugruntowania** | Deterministyczny błąd domenowy (cytowanie spoza migawki, twierdzenie bez cytowania, zły draft) → fail-fast, mapowany na 502 | `GroundingError`, `UngroundedCitationError`, `UnbackedClaimError`, `InvalidModelDraftError` | `validation error` (to błąd wejścia), `no-match` (to legalny stan)                                  |
| **Brak dopasowania**        | Legalny stan `no_match` z komunikatem `AI_NO_MATCH_MESSAGE` i pustymi źródłami                                              | `GroundedAnswer.noMatch`, `AI_NO_MATCH_MESSAGE`                                             | `error`, `fallback`, `empty answer`                                                                 |

**W `AGENTS.md` (nowe reguły kontraktu po wdrożeniu):**

- Odpowiedź AI wolno zbudować wyłącznie przez `GroundedAnswer.fromDraft(draft, snapshot)`; żadna trasa, orkiestracja ani parser nie mogą składać `answer`/`sources` samodzielnie.
- Każde cytowanie spoza migawki oraz każde twierdzenie bez cytowania rzuca nazwany błąd domenowy mapowany na 502 z bezpiecznym `errorCode` (`invalid_response`/`ungrounded_answer`); zakaz cichego filtrowania cytowań.
- Migawka konta pochodzi z jednej transakcji/instrukcji SQL przez RLS (`ai_account_snapshot`, `security invoker`); brak zapisu pytań/odpowiedzi.
- Nowy moduł domenowy `grounded-answer.ts` jest czysty i serwerowy; dodany do `FORBIDDEN_MODULES` w `guardrails.test.ts` (i markerów `scripts/check-bundle.mjs`, jeśli importowany tylko po stronie serwera).

**W guardrailach / bundlu:**

- `src/lib/ai/guardrails.test.ts:9-17` — dopisać nowe moduły serwerowe (lub świadomie zostawić `grounded-answer.ts` jako czysty moduł dozwolony po stronie klienta tylko przez `import type`; `AskPanel` i tak nie potrzebuje go runtime'owo).
- `scripts/check-bundle.mjs` — marker `/lib/ai/account-snapshot-repository` (i ewentualnie `/lib/ai/grounded-answer`), jeśli moduły są serwerowe (`AGENTS.md:27`).

---

## Ryzyka, otwarte decyzje i ograniczenia planu

1. **Decyzja produktowa (Faza 0):** czy guardrail „AI nie zmyśla usług” ma być egzekwowany strukturalnie (per-claim, jak w tym planie), czy wystarcza walidacja źródeł + ręczna ocena (wtedy zostaje tylko Faza 1 — fail-fast na złych cytowaniach i dopisanie kontraktu w PRD). To pytanie z `01-domain-distillation.md` §5; plan zakłada ostrzejszą interpretację.
2. **Semantyczna wierność twierdzenia:** agregat gwarantuje, że twierdzenie ma ważne cytowanie z migawki, ale nie dowodzi, że tekst modelu wiernie opisuje zacytowany rekord. To residualne ryzyko modelu językowego; łagodzone ręczną oceną (`README.md:321-328`) i ewentualną przyszłą zmianą kontraktu (twierdzenia renderowane z pól rekordu).
3. **Mapowanie błędu ugruntowania na HTTP:** rekomendacja 502 + `AI_ANSWER_FAILED_MESSAGE` i nowy bezpieczny kod `ungrounded_answer` w logu (metadane); alternatywa 200 `AI_NO_MATCH_MESSAGE` odrzucona jako ukrywająca awarię. Wymaga świadomej decyzji i wpisu w `AGENTS.md`.
4. **Migracja DB:** atomowa migawka wymaga nowej funkcji SQL i migracji; to odejście od historycznego „S-04 adds no database migrations” (`AGENTS.md:15`), ale nie łamie bieżących reguł (nowa zmiana, nie S-04). Konsekwencje: `npm run db:types` (typ `rpc`), pgTAP, ręczna migracja produkcyjna (`AGENTS.md:52`). Jeśli migracja zostanie odrzucona — repozytorium zostaje adapterem na obecnym loaderze, a brak atomowości migawki trzeba opisać jako znane ograniczenie.
5. **Koszt i czas odpowiedzi:** kontrakt per-claim i więcej tokenów wyjściowych może zwiększać czas; `maxOutputTokens: 1024` (`gemini.ts:89`) i wspólny deadline 27 s (`config.ts:31`, `search.ts:37-41,65-69`) wymagają dostrojenia limitów (limit twierdzeń/cytatowań) w Fazie 2, z zachowaniem < 30 s (`prd.md:101`, I-17).
6. **PII i logowanie:** każdy nowy błąd domenowy i log musi pozostać na poziomie metadanych; zabrania się logowania pytań, odpowiedzi, kontekstu, cytowań z treścią, opisów usług, nazwisk, telefonów i numerów rejestracyjnych (`AGENTS.md:13-14`). `errorCode` i `provider` to jedyne dopuszczalne pola poza `operation`/`durationMs`.
7. **Brak nowych zależności:** agregat i repozytorium używają wbudowanych `fetch`/`FormData`/`AbortController` i istniejącego `@supabase/supabase-js` (już obecnego); guardrail `guardrails.test.ts:472-476` pilnuje braku SDK providerów (`AGENTS.md:15`).
8. **Kompatybilność wstecz:** DTO HTTP `{ answer, sources, limited }` i `Cache-Control: no-store` pozostają bez zmian (`ask.ts:18-25`, `validation.ts:118-160`, `AskPanel.tsx:768-788`); zmienia się tylko wewnętrzny kontrakt draftu modelu (Faza 2). `AskPanel` i E2E nie wymagają zmian w Fazie 1.

---

## Podsumowanie

Wybranym niezmiennikiem jest I-11 — ugruntowanie odpowiedzi AI w rekordach konta pobranych przez RLS w tym samym żądaniu — bo jest jedyną regułą Business Logic PRD i guardrailem produktu, a dziś jest egzekwowana tylko dla granicy źródeł: nieprawidłowe cytowania są po cichu pomijane (`grounding.ts:433-437`), a narracja modelu wraca bez zmian przy co najmniej jednym ważnym źródle (`grounding.ts:440-444`, test `ai-ask-route.integration.test.ts:519-534`). Diagnoza pokazuje rozsmarowanie reguły po wielu warstwach i brak atomowej migawki danych (`account-data.ts:492-549`). Plan wprowadza agregat `GroundedAnswer` z fabryką `fromDraft`, nazwanymi błędami domenowymi (`UngroundedCitationError`, `UnbackedClaimError`, `InvalidModelDraftError`) i fail-fast zamiast cichego filtrowania, kontrakt twierdzeń z cytowaniami per claim oraz repozytorium `AccountSnapshotRepository` ładujące migawkę w jednej instrukcji SQL/transakcji przez RLS. Trasa `/api/ai/ask` staje się cienkim mapowaniem stanów i błędów domenowych na HTTP, a testy (Vitest, integracja trasy ze stubem Gemini, pgTAP dla migawki, statyczne guardraile) idą test-first w Fazach 1–3. Plan respektuje ograniczenia: brak persystencji odpowiedzi, brak PII w logach, brak nowych SDK i zachowanie dotychczasowego kontraktu HTTP. Do rozstrzygnięcia w Fazie 0 pozostają: ostra vs łagodna interpretacja guardrailu, mapping błędu ugruntowania na 502 i zgoda na migrację RPC.
