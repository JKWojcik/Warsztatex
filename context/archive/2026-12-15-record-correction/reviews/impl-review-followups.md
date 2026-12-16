<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Follow-up — combobox klienta i `x` w search barach

- **Plan**: context/changes/record-correction/plan.md
- **Scope**: Follow-up changes after commit `c06e0b9` (uncommitted)
- **Reviewed phases**: none (follow-up after phase 5)
- **Date**: 2026-12-16
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 6 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | WARNING |

## Findings

### W1 — Drugi klik w comboboxie dopisuje tekst do etykiety właściciela

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/records/ClientPicker.tsx:200-209,247-249
- **Detail**: Po wyborze klienta fokus zostaje w polu (`onMouseDown preventDefault`), więc drugi klik nie wywołuje `onFocus` i nie czyści etykiety; wpisanie tekstu dokleja go do „Imię — telefon”. Wymaganie „po kliknięciu można wpisywać” działa tylko za pierwszym razem.
- **Fix**: Po `selectClient` przenieść fokus poza input (`inputRef.current?.blur()`) i/lub czyścić pole także w `onClick`, gdy `open === false`.
- **Decision**: FIXED — dodano `inputRef.blur()` po wyborze, `selectedRef` w `onBlur`/`Escape` i czyszczenie w `onClick`; ponowny klik otwiera wyszukiwanie bez doklejania. Zweryfikowane.

### W2 — Szybki Enter/klik może wybrać wynik sprzed aktualnej frazy

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/records/ClientPicker.tsx:56-123,142-158
- **Detail**: `options` pozostają z poprzedniej frazy do czasu zakończenia debounce i fetch; `loading` ustawiane jest dopiero w timeoutcie. Enter lub klik w tym oknie może wybrać klienta niepasującego do wpisanego tekstu (a zmiana właściciela przenosi historię usług).
- **Fix**: Przy zmianie query natychmiast czyścić `options` i ustawiać `loading`, a po odpowiedzi ignorować wynik, jeśli `controller.signal.aborted` (lub zapisywać `loadedQuery` i blokować wybór dla innej frazy).
- **Decision**: FIXED — opcje są czyszczone przy zmianie frazy, `loading` blokuje Enter, odpowiedzi po `abort` są ignorowane, a highlight ustawia się na wybranego klienta.

### W3 — Wygasła sesja w wyszukiwaniu klientów pokazuje pustą listę

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/records/ClientPicker.tsx:76-94
- **Detail**: Middleware dla anonimowego `/api/clients/search` odpowiada 302 na `/auth/signin`; `fetch` idzie za przekierowaniem, dostaje 200 HTML, `response.json()` zwraca `null`, a `response.ok` jest `true` — lista staje się pusta bez komunikatu o sesji. `LiveSearch` obsługuje `response.redirected`, komponent nie.
- **Fix**: Sprawdzać `response.redirected` (np. `window.location.assign("/auth/signin")`) oraz `Content-Type: application/json`; ewentualnie dodać timeout.
- **Decision**: FIXED — obsłużono `response.redirected` (przekierowanie do `/auth/signin`) i wymóg `Content-Type: application/json`.

### W4 — Licznik `aria-live` live search zawsze raportuje 0

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: src/components/records/LiveSearch.astro:96-101
- **Detail**: `recordsTarget.replaceChildren(...next.childNodes)` przenosi węzły z `next` do żywego DOM, więc `next.querySelectorAll("tbody tr").length` liczy już puste drzewo. Komunikat zawsze brzmi „Zaktualizowano wyniki: 0.”, mimo że tabela ma wiersze; README nadal twierdzi, że liczba jest ogłaszana. Usterka starsza niż diff, ale plik jest w zakresie zmian.
- **Fix**: Policzyć przed `replaceChildren` albo po podmianie użyć `recordsTarget.querySelectorAll("tbody tr").length`.
- **Decision**: FIXED — liczba wierszy jest liczona przed `replaceChildren`; aria-live pokazuje teraz 1/2 zamiast 0.

### W5 — Pasek aut na stronie klienta nadal ma zawsze widoczny „Wyczyść”

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/clients/[id].astro:277,298-300
- **Detail**: Czwarty search bar (lista aut klienta) nie dostał ikony `x` i nadal pokazuje stały link „Wyczyść”, więc zachowanie jest niespójne z listami klientów, aut i historią usług.
- **Fix**: Zastosować ten sam wrapper + `x` (`data-live-search-clear`, ukryty przy pustej frazie) i usunąć stały link; docelowo wydzielić wspólny komponent `SearchClear`.
- **Decision**: FIXED — pasek aut na stronie klienta używa `SearchClear`, stary link „Wyczyść” usunięty.

### W6 — Filtr dat bez tekstu nie ma resetu, a stan błędnego filtra nie ma „Wyczyść filtr”

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/records/LiveSearch.astro:29-44, src/pages/vehicles/[id].astro:391-414,449-451
- **Detail**: `x` pojawia się tylko dla tekstu i czyści wyłącznie `q`; filtr złożony tylko z dat nie ma widocznego resetu. Przy odwróconym/błędnym zakresie (`filterBlocked`) nie ma linku „Wyczyść filtr”, bo stary zawsze widoczny „Wyczyść” został usunięty.
- **Fix**: W `filterBlocked` pokazać link resetujący `q`+`from`+`to`; ewentualnie pokazywać `x` także przy aktywnych datach.
- **Decision**: FIXED — dodano dynamiczny reset dat (`data-live-search-reset`) oraz link „Wyczyść filtr” w `filterBlocked`.

### O1 — A11y listy comboboxa: brak przewijania aktywnej opcji i role statusów w listboxie

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/records/ClientPicker.tsx:133-182,228-261
- **Detail**: Lista ma `max-h-60`; przy strzałkach aktywna opcja może wyjść poza widok (brak `scrollIntoView`). Komunikaty „Szukam…”, „Brak klientów…”, „Pokazano pierwsze 20…” są `<li>` wewnątrz `role="listbox"` bez roli.
- **Fix**: Dodać `scrollIntoView({ block: "nearest" })` dla `aria-activedescendant` i oznaczyć komunikaty `role="presentation"`/przenieść poza listbox.
- **Decision**: FIXED — `scrollIntoView({ block: "nearest" })` dla aktywnej opcji i `role="presentation"` dla statusów listboxa.

### O2 — Brak fallbacku no-JS dla zmiany właściciela; plan/AGENTS nie opisują wyjątku

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: src/pages/vehicles/[id]/edit.astro:243-253, src/components/records/ClientPicker.tsx:227
- **Detail**: Bez JS nie da się zmienić klienta (widoczny jest tylko SSR-owany hidden `client_id` z bieżącym właścicielem); stara strona miała `<select required>`. Plan (`plan.md:42,204`) nadal zabrania wysp React i wymaga `<select>`, a `AGENTS.md` nie zna wyjątku dla tego comboboxa i JSON-owego GET API.
- **Fix**: Odnotować wyjątek w planie/AGENTS oraz w README (brak zmiany właściciela bez JS); opcjonalnie `<noscript>` z selectem.
- **Decision**: FIXED — wyjątek opisany w planie (Follow-up Addendum), AGENTS.md i README (brak zmiany właściciela bez JS).

### O3 — Nowe interakcje nie mają testów automatycznych; asercja `.or()` jest samo-referencyjna

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: src/lib/client-search-route.test.ts:155, scripts/smoke.mjs:650-668
- **Detail**: Brak testu komponentu React/`x`; smoke sprawdza API i preselekcję, ale nie widoczność/kliknięcie `x`. Asercja `.or()` porównuje z `clientSearchFilter("Anna")` (ta sama funkcja), więc nie pilnuje formatu; brak testu gałęzi 503 (`createClient === null`).
- **Fix**: Dodać literalną asercję filtra i test 503; opcjonalnie test DOM/browser dla `x` i comboboxa.
- **Decision**: FIXED — literalna asercja filtra i test 503; interakcje UI pozostają pokryte smoke/manualnie (test DOM opcjonalny, nie dodany).

### O4 — Drobna niespójność dokumentacji i polerowanie

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: README.md:226, src/components/records/ClientPicker.tsx:191-199
- **Detail**: README podaje „401 bez sesji”, a realny przepływ to 302 do `/auth/signin` (401 to fallback trasy); `x` ma skopiowany markup w trzech miejscach (po W5 będzie w czterech); pole comboboxa nie ma `maxLength={100}` jak listy.
- **Fix**: Opisać 302/401 zgodnie z rzeczywistością, dodać `maxLength` i docelowo wspólny `SearchClear`.
- **Decision**: FIXED — README 401/302, wspólny `SearchClear` w czterech paskach i `maxLength={100}` w comboboxie.
