<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Poprawianie zapisanych danych klientów, aut i usług (S-05)

- **Plan**: context/changes/record-correction/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-15
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 8 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Smoke nie sprawdza zaktualizowanej marki/modelu auta

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: scripts/smoke.mjs:669-673
- **Detail**: Kontrakt fazy 5 mówi „nowa rejestracja/marka na stronie auta”, a krok smoke po edycji auta asertuje tylko `updatedRegistrationNumber`. Regresja aktualizacji marki/modelu nie zostałaby wykryta przez smoke. Zachowanie działa (potwierdzone manualnie i w UI), to luka pokrycia testowego.
- **Fix**: Rozszerz krok „vehicle page shows the updated vehicle” o `bodyIncludes: updatedVehicleMake` i dodaj analogiczny krok dla `updatedVehicleModel`.
  - Strength: Domka literalny kontrakt fazy 5 i chroni dwa pola edytowane w formularzu; jedna-dwie linie w smoke.
  - Tradeoff: Brak istotnego — smoke ma już kroki dla rejestracji i komunikatów.
  - Confidence: HIGH — runner wspiera `bodyIncludes`, wzorzec użyty w sąsiednich krokach.
  - Blind spot: `bodyIncludes` przyjmuje jeden string, więc model wymaga osobnego kroku.
- **Decision**: FIXED — dodano kroki `vehicle page shows the updated make` i `vehicle page shows the updated model`; smoke PASS.

### F2 — Nieograniczony select klientów w edycji auta

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/vehicles/[id]/edit.astro:51
- **Detail**: `select("id, full_name, phone").order("full_name_sort")` pobiera wszystkich klientów konta bez limitu przy każdym renderze. Plan (Performance Considerations) świadomie zaakceptował to dla MVP, tak samo jak `/vehicles/new`; przy dużych kontach wymaga wyszukiwania/comboboxa.
- **Fix**: Pozostaw jako zaakceptowane ograniczenie MVP; przy wzroście kont dodaj limit + wyszukiwanie klienta (spójnie z `/vehicles/new`).
- **Decision**: FIXED — zamiast serwerowego `q` dodano combobox z wyszukiwaniem na żywo (`GET /api/clients/search`, limit 20, RLS) i domyślnie zaznaczonym bieżącym właścicielem; smoke (preselekcja + API search) i README zaktualizowane.

### F3 — POST edycji auta pobiera listę klientów przed update

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Reliability
- **Location**: src/pages/vehicles/[id]/edit.astro:64-70
- **Detail**: Jeśli odczyt listy klientów zawiedzie, update nie jest w ogóle próbowany, formularz znika, a wpisane wartości przepadają; odpowiedź ma 200. Plan mówi „przy błędzie listy pokaż alert zamiast formularza”, więc to zachowanie zgodne z kontraktem, ale można je poprawić.
- **Fix**: Wykonaj update przed pobraniem listy klientów; listę pobieraj tylko do re-renderu błędu, a błąd odczytu kończ statusem 5xx.
- **Decision**: FIXED — POST aktualizuje rekord przed pobraniem klientów; lista służy tylko do re-renderu, a wybrany klient jest doładowywany do opcji.

### F4 — Błędy odczytu edycji kończą się statusem 200

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Observability
- **Location**: src/pages/clients/[id]/edit.astro:100-103, src/pages/vehicles/[id]/edit.astro:145-157, src/pages/services/[id]/edit.astro:113-116
- **Detail**: `loadFailed`/`vehicleFailed`/`clientsFailed` renderują baner z 200, więc middleware loguje `outcome:"ok"` i monitoring nie widzi awarii odczytu. To ten sam wzorzec co istniejące strony szczegółów.
- **Fix**: Ustaw 500/503 przy błędach odczytu rekordu/kontekstu, spójnie z błędem zapisu.
- **Decision**: FIXED — 503 dla błędów odczytu rekordu (klient, auto, usługa) i listy klientów; kontekst auta w edycji usługi pozostaje kosmetyczny (200 z ostrzeżeniem).

### F5 — Stopka „Wróć do auta” także na 404 w edycji usługi

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/pages/services/[id]/edit.astro:192,284-286
- **Detail**: Przy 404/błędzie odczytu `backHref` = `/vehicles`, ale etykieta pozostaje „Wróć do auta”; link dubluje się z „Wróć do listy aut” z gałęzi 404. Strony edycji klienta i auta pokazują stopkę tylko z formularzem.
- **Fix**: Renderuj stopkę tylko w gałęzi z formularzem albo użyj etykiety „Wróć do listy aut”, gdy brak `vehicleId`.
- **Decision**: FIXED — stopka „Wróć do auta” jest ukryta przy 404 i błędzie odczytu; na 404 pozostaje „Wróć do listy aut”. Zweryfikowane w przeglądarce.

### F6 — Brak tokenu CSRF na mutujących POST-ach

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/clients/[id]/edit.astro:151, src/pages/vehicles/[id]/edit.astro:209, src/pages/services/[id]/edit.astro:239
- **Detail**: Formularze edycji nie mają tokenu CSRF ani kontroli `Origin`/`Sec-Fetch-Site`. Ryzyko ogranicza `SameSite=Lax` (domyślne cookie `@supabase/ssr`), a wzorzec jest identyczny z istniejącymi formularzami `/api/*`. Poza zakresem S-05.
- **Fix**: Opcjonalnie dodaj kontrolę `Origin`/`Sec-Fetch-Site` dla metod mutujących w middleware w osobnym wycinku.
- **Decision**: FIXED — middleware odrzuca mutujące żądania cross-site (403) na podstawie `Origin` lub `Sec-Fetch-Site`; żądania bez tych nagłówków (smoke/CI) przechodzą. 5 nowych testów; curl: 403 dla evil Origin i cross-site, 302 dla same-origin.

### F7 — Lost update przy równoległych edycjach

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Data Safety
- **Location**: src/lib/record-updates.ts:19-24,42-52,70-75
- **Detail**: Brak `updated_at`/wersji — dwie karty nadpisują się „ostatni zapis wygrywa”. Decyzja świadoma w planie (jedno konto właściciela, brak blokad optymistycznych).
- **Fix**: Pozostaw jako zaakceptowane; w razie potrzeby dodaj wersjonowanie w osobnym wycinku.
- **Decision**: SKIPPED — świadoma decyzja: jedno konto właściciela, ostatni zapis wygrywa; wersjonowanie poza zakresem.

### F8 — Brak testów route-level dla stron edycji

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: src/lib/record-updates.test.ts (warstwa helperów); brak testów stron `.astro`
- **Detail**: Logika update jest pokryta unit testami, a pełny przepływ smoke; handlery POST stron edycji nie mają testów route-level, bo `.astro` nie jest importowalne w Vitest. Plan świadomie umieścił logikę w `record-updates.ts` i pokrył strony smoke.
- **Fix**: Pozostaw; opcjonalnie wydziel handler POST do testowalnej funkcji, jeśli w przyszłości dojdzie więcej logiki strony.
- **Decision**: FIXED — `src/lib/record-edit.ts` z `submitClientEdit`/`submitVehicleEdit`/`submitServiceEdit` i 13 testami; strony `.astro` delegują POST, zachowując statusy i komunikaty. Pełny zestaw: 269 testów.

### F9 — `errorCode` w `RecordUpdateResult` poza literalnym kontraktem planu

- **Severity**: OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/record-updates.ts:11-12
- **Detail**: Plan definiował `failed` jako `{ status, message }`; implementacja dodaje `errorCode?: string`, potrzebny do logowania wyłącznie kodów błędów bez PII. Adaptacja jest uzasadniona i opisana w commicie `096a067`, ale plan/brief nie zostały zaktualizowane.
- **Fix**: Zaakceptuj adaptację; opcjonalnie dopisz ją do planu w przyszłej aktualizacji.
- **Decision**: SKIPPED — adaptacja zaakceptowana; `errorCode` jest konieczne dla logów bez PII.
