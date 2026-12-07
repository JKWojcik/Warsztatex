---
project: Warsztatex
context_type: greenfield
created: 2026-12-07
updated: 2026-12-07
product_type: web-app
target_scale:
  users: medium
timeline_budget:
  mvp_weeks: 4
  hard_deadline: 2027-01-10
  after_hours_only: false
checkpoint:
  current_phase: 8
  phases_completed: [1, 2, 3, 4, 5, 6, 7]
  gray_areas_resolved:
    - topic: pain category
      decision: "dane uwięzione poza systemem + brakująca możliwość + narzut koordynacyjny + paraliż decyzyjny; odnalezienie informacji czasochłonne, czasem niemożliwe lub nieprecyzyjne, w skrajnych przypadkach wpływa na jakość usług"
    - topic: moment bólu
      decision: "brak jednego momentu — ból rozkłada się na codzienną pracę warsztatu"
    - topic: insight
      decision: "wyszukiwanie AI zmienia rachunek kosztów: tanie odnajdywanie sprawia, że opłaca się wprowadzać surowe notatki"
    - topic: primary persona scope
      decision: "właściciel warsztatu; każde konto = osobny właściciel i warsztat, konta widzą wyłącznie własne dane"
    - topic: auth strategy
      decision: "e-mail + hasło"
    - topic: role model
      decision: "płaski — jedno konto = jeden właściciel, bez ról"
    - topic: sign-up model
      decision: "samodzielna rejestracja nowego konta warsztatu"
    - topic: MVP flow
      decision: "pełna pętla: konto → klient + auto → usługa z datą → pytanie do AI (tekst lub głos) → odpowiedź z historii"
    - topic: scope commitment
      decision: "pełny zakres ze speech-to-text; 4 tygodnie pracy po godzinach świadomie zaakceptowane"
  frs_drafted: 11
  quality_check_status: accepted
---

# Shape notes — Warsztatex

## Seed idea

Source: `idea-notes.md` (verbatim)

> ## Warsztatex - MVP
>
> ### Główny problem
> Prowadząc warsztat samochodowy klienci często do nas wracają - niestety przy dużej liczbie klientów ciężko jest spamiętać każdego i każde auto. Z kolei klienci sami też nie wiedzą i nie pamiętają, kiedy co było robione. Celem tej aplikacji jest zbieranie danych o wykonanych usługach w danym pojeździe, a następnie możliwość szybkiego zweryfikowania historii wykonanych usług za pomocą AI.
>
> ### Najmniejszy zestaw funkcjonalności
> - Wprowadzenie danych auta, klienta oraz wykonanej usługi wraz z datą jej wykonania.
> - Przeglądanie, edycja i usuwanie danych
> - Prosty system kont użytkowników dla każdego właściciela warsztatu
> - Wyszukiwanie informacji za pomocą AI, które samo znajduje odpowiednie informacje w bazie
> - Możliwość promptowania AI za pomocą speech to text
>
> ### Co NIE wchodzi w zakres MVP
> - Własny model AI
> - Współdzielenie danych między użytkownikami
> - Aplikacje mobilne (na początek tylko web)
>
> ### Kryteria sukcesu
> - Informacje pozyskane z danych za pomocą AI nie zawierają błędów
> - Speech to text poprawnie obsługuje język polski

## Vision & Problem Statement

Historia wykonanych usług nie jest zapisana w jednym miejscu — żyje w pamięci właściciela warsztatu, w zeszytach i na fakturach. Przy dużej liczbie klientów warsztat nie jest w stanie spamiętać każdego klienta i każdego auta, a sami klienci nie pamiętają, kiedy co było robione. Odnalezienie informacji jest czasochłonne, a czasem niemożliwe lub nieprecyzyjne; w skrajnych przypadkach wpływa to na jakość usług. Ból rozkłada się na codzienną pracę warsztatu — nie jest przypisany do jednego momentu.

Do tej pory odnalezienie informacji w historii pojazdu było drogie — trzeba było przeszukiwać zeszyt lub faktury — więc samo wprowadzanie danych też się nie opłacało. Wyszukiwanie oparte na AI odwraca ten rachunek: wystarczy wprowadzać surowe notatki o wykonanych usługach, a odnalezienie właściwej informacji staje się szybkie i tanie.

## User & Persona

**Właściciel warsztatu samochodowego.** Prowadzi mały warsztat z dużą liczbą powracających klientów. To on przyjmuje klientów, odpowiada za jakość usług i dziś to on — albo zeszyt i faktury — jest jedynym „systemem” pamięci warsztatu. Ból odczuwa na co dzień: przy każdej powracającej wizycie brakuje mu szybkiego sposobu na odtworzenie, co i kiedy było robione w danym aucie. Jest jedynym użytkownikiem swojego konta; konto odpowiada jednemu warsztatowi i widzi wyłącznie własne dane.

## Access Control

- **Model:** płaski — jedno konto = jeden właściciel warsztatu. Brak ról i brak współdzielenia danych między kontami.
- **Logowanie:** e-mail + hasło.
- **Rejestracja:** samodzielna — właściciel warsztatu zakłada konto w aplikacji.
- **Izolacja danych:** konto widzi wyłącznie własne dane; brak dostępu między kontami.

## Success Criteria

### Primary

- Właściciel warsztatu przechodzi pełną pętlę: zakłada konto, dodaje klienta i auto, zapisuje wykonaną usługę z datą, zadaje pytanie do AI i otrzymuje odpowiedź wskazującą właściwe informacje z bazy, bez błędów.
- Speech-to-text poprawnie obsługuje język polski przy zadawaniu pytań do AI.

### Secondary

- Po odpowiedzi AI właściciel widzi, z których zapisanych usług pochodzi informacja.
- Historia auta jest pokazana jako czytelna oś czasu, nie tylko surowa lista wpisów.

### Guardrails

- Konto jednego warsztatu nigdy nie widzi danych innego warsztatu.
- AI nie zmyśla usług, których nie ma w bazie — odpowiedź zawsze opiera się na zapisanych danych.
- Każda zapisana usługa pozostaje w bazie; żaden wpis nie ginie przy edycji ani wyszukiwaniu.
- Żadna operacja użytkownika nie kończy się cichym błędem — użytkownik zawsze wie, czy zapis lub wyszukiwanie się udały.

## Timeline acknowledgment

Acknowledged on 2026-12-07: 4-week MVP requires sustained dedication; user accepted.

Work mode: mixed — part after-hours, part full-time.

## Functional Requirements

### Konto

- FR-001: Właściciel warsztatu can założyć konto (e-mail + hasło). Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.
- FR-002: Właściciel warsztatu can zalogować się do swojego konta. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.

### Klienci i pojazdy

- FR-003: Właściciel warsztatu can dodać klienta. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.
- FR-004: Właściciel warsztatu can dodać auto przypisane do klienta. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.

### Usługi

- FR-005: Właściciel warsztatu can zapisać wykonaną usługę wraz z datą wykonania dla wybranego auta. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.

### Przeglądanie i utrzymanie danych

- FR-006: Właściciel warsztatu can przeglądać zapisane dane klientów, aut i usług. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.
- FR-007: Właściciel warsztatu can edytować zapisane dane klientów, aut i usług. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.
- FR-008: Właściciel warsztatu can usuwać zapisane dane klientów, aut i usług. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.

### Wyszukiwanie AI

- FR-009: Właściciel warsztatu can zadać pytanie w języku naturalnym o historię usług. Priority: must-have
  > Socratic: Counter-argument considered: none surfaced. Resolution: stands as written.
- FR-010: Właściciel warsztatu can otrzymać odpowiedź wskazującą właściwe informacje z bazy. Priority: must-have
  > Socratic: Counter-argument considered: "AI może odpowiadać nieprecyzyjnie; ryzyko błędu większe niż przy ręcznym przeglądaniu." Resolution: kept as must-have; risk addressed by existing guardrails (AI nie zmyśla usług) and the Primary criterion (answers without errors).
- FR-011: Właściciel warsztatu can zadać pytanie do AI głosem (speech-to-text po polsku). Priority: must-have
  > Socratic: Counter-argument considered: "Speech-to-text dla polskiego to osobna integracja; jeśli działa słabo, psuje zaufanie do całej aplikacji." Resolution: kept as must-have; risk addressed by testing Polish recognition, and typing the question remains the fallback.

## User Stories

### US-01: Zapis usługi i odnalezienie jej przez AI

- **Given** zalogowany właściciel warsztatu z klientem, jego autem i co najmniej jedną zapisaną usługą w bazie
- **When** zadaje pytanie o historię tego auta — tekstem albo głosem
- **Then** otrzymuje odpowiedź wskazującą właściwe zapisane usługi

#### Acceptance Criteria

- Odpowiedź opiera się wyłącznie na danych zapisanych na koncie właściciela.
- Pytanie wypowiedziane po polsku jest poprawnie rozpoznane i traktowane jak pytanie tekstowe.
- Gdy w bazie nie ma pasujących danych, odpowiedź to komunikuje, zamiast zmyślać usługi.

## Business Logic

Na podstawie pytania w języku naturalnym aplikacja odnajduje i wskazuje właściwe zapisane usługi w historii pojazdu; odpowiedź opiera się wyłącznie na danych z bazy.

Wejściem jest pytanie użytkownika — wpisane tekstem albo wypowiedziane głosem — oraz zapisane wcześniej dane: klienci, ich auta i wykonane usługi z datami. Wyjściem jest odpowiedź wskazująca właściwe wpisy z historii pojazdu.

Użytkownik napotyka tę regułę w głównej pętli MVP: po zapisaniu co najmniej jednej usługi zadaje pytanie o historię auta i otrzymuje odpowiedź zamiast przeszukiwać listę ręcznie.

## Non-Functional Requirements

- Odpowiedź na pytanie o historię pojazdu pojawia się w ≤ 10 s dla typowego zapytania.
- Zapisana historia usług pozostaje dostępna bezterminowo, dopóki konto istnieje.
- Typowe polskie zdanie wypowiedziane zamiast wpisanego pytania jest rozpoznawane poprawnie w ≥ 9/10 prób.

## Non-Goals

- **Własny model AI** — poza zakresem MVP; produkt nie trenuje ani nie utrzymuje własnego modelu.
- **Współdzielenie danych między użytkownikami** — konta pozostają izolowane; każdy warsztat widzi tylko własne dane.
- **Aplikacja mobilna** — MVP jest wyłącznie webowy.
- **Rekomendacje / prognozy AI** — AI tylko odnajduje zapisane wpisy; nie prognozuje przyszłych napraw ani nie sugeruje kolejnych usług.
- **Integracje, import i eksport** — brak integracji z katalogami części i płatnościami, brak importu z zeszytu/faktur i eksportu raportów w MVP.

## Open Questions

None captured during shaping.

## Quality cross-check

- Access Control: present
- Business Logic: present — one-sentence retrieval rule
- Project artifacts: present
- Timeline-cost ack: present — 4-week MVP acknowledged on 2026-12-07
- Non-Goals: present — 5 entries
- Preserved behavior: n/a (greenfield)

No gaps found; quality_check_status: accepted.






