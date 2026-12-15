---
project: Warsztatex
version: 1
status: draft
created: 2026-12-12
updated: 2026-12-15
prd_version: 3
main_goal: quality
top_blocker: time
milestone_id: first-usable-service-history-loop
milestone_seq: 1
milestone_status: open
---

# Roadmap: Warsztatex

> Derived from `context/foundation/prd.md` (v3) + auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Milestone

**M-01: Pierwsza użyteczna pętla historii usług** — Status: open

- **Intent:** Dowiezienie pełnej głównej pętli MVP — konto, klient i auto, usługa z datą, pytanie tekstem lub głosem i odpowiedź oparta wyłącznie na zapisanych usługach — tak, by produkt udowodnił hipotezę wyszukiwania AI na realnych notatkach warsztatu.
- **Source materials:** `context/foundation/prd.md` (v3)
- **Done when:** wszystkie F-NN i S-NN poniżej mają status `done`.
- **Scope anchors:** FR-001–FR-011, US-01 (PRD v3).

## Vision recap

Historia wykonanych usług nie jest zapisana w jednym miejscu — żyje w pamięci właściciela warsztatu, w zeszytach i na fakturach. Odnalezienie informacji jest czasochłonne, a czasem niemożliwe lub nieprecyzyjne. Wyszukiwanie oparte na AI odwraca ten rachunek: wystarczy wprowadzać surowe notatki o wykonanych usługach, a odnalezienie właściwej informacji staje się szybkie i tanie.

## North star

**S-04: Właściciel zadaje pytanie o historię tekstem lub głosem i otrzymuje odpowiedź wskazującą właściwe zapisane usługi** — To najmniejszy pełny przepływ, który pozwala zmierzyć jakość odpowiedzi AI i polskiego rozpoznawania mowy, czyli dwa filary kryteriów sukcesu wybrane jako priorytet tego kamienia milowego.

> Gwiazda przewodnia oznacza tutaj najmniejszy przepływ od początku do końca, którego poprawne działanie udowadnia główną hipotezę produktu — że AI potrafi szybko i wiernie odnaleźć właściwe wpisy w zapisanej historii pojazdu. Jest umieszczony tak wcześnie, jak pozwalają zależności, bo cała reszta ma sens tylko wtedy, gdy to działa.

## At a glance

| ID    | Change ID                       | Outcome (user can …)                                                                                          | Prerequisites | PRD refs                                                              | Status   |
| ----- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------- | -------- |
| F-01  | owner-scoped-data-baseline      | (foundation) Mechanizm zmian struktury danych i wzorzec izolacji per konto są gotowe, więc każdy kolejny zbiór danych jest domyślnie ograniczony do właściciela. | —             | Access Control (izolacja danych per konto)                            | done     |
| F-02  | observability-baseline          | (foundation) Operacje serwerowe emitują ustrukturyzowane błędy i czasy wykonania, a wyszukiwanie AI ma mierzalny czas odpowiedzi i widoczne porażki. | —             | NFR (odpowiedź ≤ 10 s); warunek ochronny: brak cichych błędów         | done     |
| S-01  | owner-account-access            | właściciel trafia na ekran startowy aplikacji, zakłada konto lub loguje się; zalogowany trafia od razu do panelu | —             | FR-001, FR-002; NFR (interfejs po polsku); Access Control (stan zalogowania) | done |
| S-02  | client-and-vehicle-records      | właściciel dodaje klienta i przypisane do niego auto oraz widzi ich listę                                     | S-01, F-01    | FR-003, FR-004, FR-006                                                | done     |
| S-03  | service-history-entry           | właściciel zapisuje wykonaną usługę z datą dla wybranego auta i widzi listę usług tego auta                    | S-02          | FR-005, FR-006                                                        | done |
| S-04  | grounded-service-history-search | właściciel zadaje pytanie o historię tekstem lub głosem i dostaje odpowiedź wskazującą właściwe zapisane usługi | S-03, F-02    | FR-009, FR-010, FR-011, US-01; NFR (odpowiedzi AI w języku pytania); Success Criteria (Secondary: źródła odpowiedzi) | proposed |
| S-05  | record-correction               | właściciel poprawia zapisane dane klientów, aut i usług                                                       | S-02, S-03    | FR-007                                                                | proposed |
| S-06  | record-removal                  | właściciel usuwa zapisane dane klientów, aut i usług, z jawnym potwierdzeniem                                | S-02, S-03    | FR-008                                                                | proposed |
| S-07  | vehicle-history-timeline        | właściciel widzi historię auta jako czytelną oś czasu, nie tylko surową listę wpisów                          | S-03          | FR-006; Success Criteria (Secondary: oś czasu)                        | proposed |

## Baseline

What's already in place in the codebase as of `2026-12-12` (auto-researched + user-confirmed).
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** present — Astro 7 + React 19, routing plikowy, komponenty shadcn-style (`src/pages/index.astro`, `src/components/ui/button.tsx`).
- **Backend / API:** partial — Astro SSR + adapter Cloudflare; tylko trasy auth (`src/pages/api/auth/signin.ts`), brak logiki domenowej.
- **Data:** partial — klient Supabase skonfigurowany (`src/lib/supabase.ts`), brak struktury tabel, migracji i zapytań; izolacja danych absent.
- **Auth:** present — Supabase Auth, sesje cookie, middleware chroni `/dashboard` (`src/middleware.ts:18`).
- **Deploy / infra:** present — Cloudflare Workers (`wrangler.jsonc`), GitHub Actions CI + smoke + deploy (`.github/workflows/ci.yml`).
- **Observability:** absent — brak logowania i śledzenia błędów w kodzie; tylko platformowa observability Workera (`wrangler.jsonc:12`).

## Foundations

### F-01: Izolacja danych per konto i mechanizm zmian struktury

- **Outcome:** (foundation) Mechanizm zmian struktury danych i wzorzec izolacji per konto są gotowe, więc każdy kolejny zbiór danych jest domyślnie ograniczony do właściciela.
- **Change ID:** owner-scoped-data-baseline
- **PRD refs:** Access Control (izolacja danych per konto)
- **Unlocks:** S-02 (bezpośrednio), S-03 (przez S-02); ścieżka weryfikacji izolacji danych między kontami
- **Prerequisites:** —
- **Parallel with:** F-02, S-01
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Izolacja danych to warunek ochronny PRD; gdyby wzorzec powstał dopiero w pierwszym wycinku, kolejne zbiory danych mogłyby go ominąć.
- **Status:** done

### F-02: Minimalna instrumentacja błędów i czasu

- **Outcome:** (foundation) Operacje serwerowe emitują ustrukturyzowane błędy i czasy wykonania, a wyszukiwanie AI ma mierzalny czas odpowiedzi i widoczne porażki.
- **Change ID:** observability-baseline
- **PRD refs:** NFR (odpowiedź ≤ 10 s); warunek ochronny: brak cichych błędów
- **Unlocks:** S-04 (nazwana ścieżka weryfikacji NFR ≤ 10 s i widoczności błędów)
- **Prerequisites:** —
- **Parallel with:** F-01, S-01
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Bez pomiaru czasu i widoczności błędów nie da się zweryfikować NFR ≤ 10 s ani warunku ochronnego o braku cichych błędów; przy celu jakościowym nie odkładamy tego za wycinki widoczne dla użytkownika.
- **Status:** done

## Slices

### S-01: Konto właściciela i ekran startowy aplikacji

- **Outcome:** Właściciel trafia na ekran startowy aplikacji, zakłada konto lub loguje się; zalogowany trafia od razu do panelu.
- **Change ID:** owner-account-access
- **PRD refs:** FR-001, FR-002; NFR (interfejs po polsku); Access Control (stan zalogowania)
- **Prerequisites:** —
- **Parallel with:** F-01, F-02
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Auth jest już obecne według stanu wyjściowego; plan potwierdza pełną pętlę rejestracji i logowania, przełożenie istniejących ekranów na polski (`lang="pl"`), zastąpienie template'u ekranem startowym aplikacji (bez treści marketingowych) oraz naprawę obecnych błędów: hero pokazuje logowanie/rejestrację także zalogowanym, a ekrany auth nie przekierowują zalogowanych do panelu.
- **Status:** done

### S-02: Klient i przypisane auto

- **Outcome:** Właściciel dodaje klienta i przypisane do niego auto oraz widzi ich listę.
- **Change ID:** client-and-vehicle-records
- **PRD refs:** FR-003, FR-004, FR-006
- **Prerequisites:** S-01, F-01
- **Parallel with:** F-02
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Pierwsze trwałe encje ustalają wzorzec danych i izolacji, którego później użyją usługi.
- **Status:** done

### S-03: Zapis usługi i lista usług auta

- **Outcome:** Właściciel zapisuje wykonaną usługę z datą dla wybranego auta i widzi listę usług tego auta.
- **Change ID:** service-history-entry
- **PRD refs:** FR-005, FR-006
- **Prerequisites:** S-02
- **Parallel with:** F-02
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Usługi są korpusem, na którym pracuje AI; data i powiązanie z autem muszą być poprawne, zanim dojdzie wyszukiwanie.
- **Status:** done

### S-04: Pytanie tekstem lub głosem i odpowiedź z zapisanej historii

- **Outcome:** Właściciel zadaje pytanie o historię tekstem lub głosem i otrzymuje odpowiedź wskazującą właściwe zapisane usługi, opartą wyłącznie na jego danych.
- **Change ID:** grounded-service-history-search
- **PRD refs:** FR-009, FR-010, FR-011, US-01; NFR (odpowiedzi AI w języku pytania); Success Criteria (Secondary: źródła odpowiedzi)
- **Prerequisites:** S-03, F-02
- **Parallel with:** S-05, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Gwiazda przewodnia; jakość zależy od dwóch nowych integracji — modelu AI i polskiego rozpoznawania mowy — a odpowiedź musi mieścić się w 10 s i nie zmyślać usług.
- **Status:** proposed

### S-05: Poprawianie zapisanych danych

- **Outcome:** Właściciel poprawia zapisane dane klientów, aut i usług.
- **Change ID:** record-correction
- **PRD refs:** FR-007
- **Prerequisites:** S-02, S-03
- **Parallel with:** S-04, S-06, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Edycja dotyczy trzech powiązanych encji i warunku ochronnego o nieutracie wpisów; następuje po zapisie i AI, ale przed uznaniem danych za stabilne.
- **Status:** proposed

### S-06: Usuwanie zapisanych danych

- **Outcome:** Właściciel usuwa zapisane dane klientów, aut i usług, z jawnym potwierdzeniem.
- **Change ID:** record-removal
- **PRD refs:** FR-008
- **Prerequisites:** S-02, S-03
- **Parallel with:** S-04, S-05, S-07
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Usuwanie wymaga obsługi powiązań klient → auto → usługi i świadomego potwierdzenia, inaczej łatwo naruszyć warunek ochronny o trwałości danych.
- **Status:** proposed

### S-07: Oś czasu historii auta

- **Outcome:** Właściciel widzi historię auta jako czytelną oś czasu, nie tylko surową listę wpisów.
- **Change ID:** vehicle-history-timeline
- **PRD refs:** FR-006; Success Criteria (Secondary: oś czasu)
- **Prerequisites:** S-03
- **Parallel with:** S-04, S-05, S-06
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Kryterium drugorzędne; nie powinno wyprzedzać gwiazdy przewodniej, ale wzmacnia codzienną użyteczność.
- **Status:** proposed

## Backlog Handoff

| Roadmap ID | Change ID                       | Suggested issue title                                     | Ready for `/10x-plan` | Notes                                                                 |
| ---------- | ------------------------------- | --------------------------------------------------------- | --------------------- | --------------------------------------------------------------------- |
| F-01       | owner-scoped-data-baseline      | Izolacja danych per konto i mechanizm zmian struktury     | yes                   | Uruchom `/10x-plan owner-scoped-data-baseline`; odblokowuje S-02.     |
| F-02       | observability-baseline          | Minimalna instrumentacja błędów i czasu                   | yes                   | Uruchom `/10x-plan observability-baseline`; domyka zależność S-04.    |
| S-01       | owner-account-access            | Polskie konto właściciela i ekran startowy aplikacji      | yes                   | Auth obecne; plan obejmuje tłumaczenie, `lang=pl`, ekran startowy bez treści marketingowych, ukrycie akcji auth dla zalogowanych i przekierowanie z ekranów auth do panelu. |
| S-02       | client-and-vehicle-records      | Klient i przypisane auto                                  | no                    | Czeka na S-01 i F-01.                                                 |
| S-03       | service-history-entry           | Zapis usługi i lista usług auta                           | no                    | Czeka na S-02.                                                        |
| S-04       | grounded-service-history-search | Pytanie tekstem lub głosem i odpowiedź z zapisanej historii | no                  | Gwiazda przewodnia; czeka na S-03 i F-02.                             |
| S-05       | record-correction               | Poprawianie zapisanych danych                             | no                    | Czeka na S-02 i S-03.                                                 |
| S-06       | record-removal                  | Usuwanie zapisanych danych                                | no                    | Czeka na S-02 i S-03.                                                 |
| S-07       | vehicle-history-timeline        | Oś czasu historii auta                                    | no                    | Czeka na S-03.                                                        |

## Open Roadmap Questions

Brak — PRD v1 nie zawiera otwartych pytań, a wywiad nie ujawnił decyzji przekrojowych.

## Parked

- **Własny model AI** — Dlaczego zaparkowane: PRD §Poza zakresem; produkt nie trenuje ani nie utrzymuje własnego modelu.
- **Współdzielenie danych między użytkownikami** — Dlaczego zaparkowane: PRD §Poza zakresem; konta pozostają izolowane.
- **Aplikacja mobilna** — Dlaczego zaparkowane: PRD §Poza zakresem; MVP jest wyłącznie webowy.
- **Rekomendacje i prognozy AI** — Dlaczego zaparkowane: PRD §Poza zakresem; AI tylko odnajduje zapisane wpisy.
- **Integracje, import i eksport** — Dlaczego zaparkowane: PRD §Poza zakresem; brak integracji z katalogami części i płatnościami, importu z zeszytu lub faktur i eksportu raportów.
- **Landing marketingowy** — Dlaczego poza zakresem: ekran startowy aplikacji jest funkcjonalnym wejściem dla osoby, która już chce korzystać z produktu; strona nie pełni funkcji marketingowej, a rozbudowany landing nie jest wymagany przez PRD.

## Milestone History

_Pusty — to pierwszy kamień milowy; wpisy pojawiają się przy zamykaniu kolejnych kamieni._

## Done

- **F-01: (foundation) Mechanizm zmian struktury danych i wzorzec izolacji per konto są gotowe, więc każdy kolejny zbiór danych jest domyślnie ograniczony do właściciela.** — Archived 2026-12-14 → `context/archive/2026-12-12-owner-scoped-data-baseline/`. Lesson: —.
- **F-02: (foundation) Operacje serwerowe emitują ustrukturyzowane błędy i czasy wykonania, a wyszukiwanie AI ma mierzalny czas odpowiedzi i widoczne porażki.** — Archived 2026-12-14 → `context/archive/2026-12-14-observability-baseline/`. Lesson: —.
- **S-01: Właściciel trafia na ekran startowy aplikacji, zakłada konto lub loguje się; zalogowany trafia od razu do panelu.** — Archived 2026-12-14 → `context/archive/2026-12-14-owner-account-access/`. Lesson: —.
- **S-02: Właściciel dodaje klienta i przypisane do niego auto oraz widzi ich listę.** — Archived 2026-12-15 → `context/archive/2026-12-15-client-and-vehicle-records/`. Lesson: —.
- **S-03: Właściciel zapisuje wykonaną usługę z datą dla wybranego auta i widzi listę usług tego auta.** — Archived 2026-12-15 → `context/archive/2026-12-15-service-history-entry/`. Lesson: —.
