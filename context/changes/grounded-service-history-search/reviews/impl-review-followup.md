<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Ugruntowana wyszukiwarka historii usług (S-04) — nowe zmiany po fazie 5

- **Plan**: context/changes/grounded-service-history-search/plan.md
- **Scope**: Phase 6 + niezacommitowane zmiany po planie (timeouty < 30 s, VAD auto-stop, usunięcie noty o przetwarzaniu danych)
- **Reviewed phases**: 6
- **Date**: 2026-12-16
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — retryAudio nie jest czyszczony przy edycji pola pytania (luka po F7 z poprzedniego review)

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/ai/AskPanel.tsx:150, 399-435, 655-659, 692-695
- **Detail**: Po błędzie transkrypcji `retryAudio` trzyma `Blob` nagrania i ma priorytet w `handleRetry`. `onChange` pola pytania czyści tylko `retryQuestion`, więc po ręcznym wpisaniu nowego pytania kliknięcie „Spróbuj ponownie” wyśle stary `Blob`, a sukces nadpisze wpisany tekst.
- **Fix**: W `onChange` pola pytania czyścić również `retryAudio`.
- **Decision**: FIXED — `onChange` czyści teraz zarówno `retryQuestion`, jak i `retryAudio`

### F2 — VAD: brak `AudioContext.resume()`/sprawdzenia stanu i podpowiedź o auto-stopie zawsze widoczna

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/ai/AskPanel.tsx:261-292, 739
- **Detail**: `AudioContext` jest tworzony po `await getUserMedia` i nigdy nie jest wywoływane `resume()` ani sprawdzany `state`. W przeglądarkach, które utrzymują nowy kontekst jako `suspended` (np. Safari), `AnalyserNode` zwraca zera, `hasSpeechRef` nigdy nie przechodzi w `true` i auto-stop po ciszy nie działa (cicho, bo manual stop i 60 s działają). Dodatkowo `AI_RECORDING_SILENCE_HINT` renderuje się zawsze w fazie nagrywania, także gdy `AudioContext` jest niedostępny i auto-stop nie działa.
- **Fix**: Wywołać `resume()` po utworzeniu kontekstu i sprawdzić `state`; śledzić stan aktywnego VAD i renderować podpowiedź o auto-stopie tylko, gdy VAD faktycznie działa.
  - Strength: Auto-stop działa również w przeglądarkach ze wstrzymanym kontekstem, a UI nie obiecuje funkcji, której nie ma.
  - Tradeoff: Trzeba dodać stan VAD do komponentu i obsłużyć cleanup przy zmianie/errorze.
  - Confidence: MED — zachowanie `suspended` po await jest znane w Safari, wymaga ręcznego testu przeglądarek.
  - Blind spot: Nie przetestowano na prawdziwym Safari; test w Chromium z syntetycznym strumieniem przeszedł.
- **Decision**: FIXED — `AudioContext` jest wznawiany (`resume()`) i sprawdzany (`state === "running"`), stan `silenceDetectionActive` steruje podpowiedzią o auto-stopie; przy braku VAD podpowiedź się nie pokazuje

### F3 — Możliwy wyciek AudioContext przy wyjątku inicjalizacji VAD

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/ai/AskPanel.tsx:262-269, 293-295
- **Detail**: Jeśli `createMediaStreamSource` lub `createAnalyser` rzuci wyjątek, `stopSilenceDetection()` w `catch` nie zamyka lokalnie utworzonego `AudioContext`, bo ref nie został jeszcze przypisany.
- **Fix**: Przypisać `audioContextRef.current = context` od razu po `new AudioContextCtor()` lub zamykać lokalny kontekst w `catch`.
- **Decision**: FIXED — `audioContextRef.current = context` ustawiane bezpośrednio po konstruktorze; wyjątek w inicjalizacji VAD zamyka kontekst w `stopSilenceDetection()` (w ramach poprawki F2)

### F4 — Timeout loadera Supabase logowany jako timeout dostawcy Gemini

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/ai/search.ts:44-47; src/pages/api/ai/ask.ts:108-114
- **Detail**: `loaded.timedOut` z `loadAccountData` jest mapowane na `{ kind: "provider", provider: "gemini", code: "timeout" }`, więc log `ai.search_timeout` wskazuje Gemini, mimo że zapytanie nie zostało wykonane. Ut rudnia diagnostykę i częściowo cofa sens F5.
- **Fix**: Rozdzielić źródło timeoutu (np. `kind: "timeout"; source: "data" | "provider"`) i logować faktyczne źródło przy zachowaniu 504 i `AI_TIMEOUT_MESSAGE`.
- **Decision**: FIXED — dodany `kind: "timeout"` ze `source: "data" | "deadline"`; trasa loguje `provider: "supabase"` dla timeoutu loadera i `provider: "internal"` dla wyczerpanego deadline, 504/`AI_TIMEOUT_MESSAGE` bez zmian; testy zaktualizowane

### F5 — exceedsContentLength opiera się tylko na nagłówku Content-Length

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/ai/validation.ts:198-208; src/pages/api/ai/ask.ts:42-44; src/pages/api/ai/transcribe.ts:73-75
- **Detail**: Brak `Content-Length` (chunked) lub wartość nieliczbowa omija wczesną kontrolę, po czym `request.json()`/`request.formData()` parsuje całe body. Brak też route-level testów wczesnych 400/413 (testy są tylko dla pomocnika).
- **Fix**: Dodać testy route-level dla wczesnego 400/413 i egzekwować limit bajtów podczas odczytu strumienia body (lub odrzucać brak/nieliczbowy `Content-Length` w JSON).
- **Decision**: FIXED — dodany `cloneRequestWithinLimit` (limit strumienia body także bez `Content-Length`), użyty w `/api/ai/ask` (400) i `/api/ai/transcribe` (413), plus testy jednostkowe i route-level

### F6 — Niespójności dokumentacji po Phase 6 / timeoutach / VAD

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/grounded-service-history-search/plan-brief.md:15,49,70; context/changes/grounded-service-history-search/plan.md:5,9,19,12,499,513,630; README.md:263
- **Detail**: `plan-brief.md` nadal opisuje `/ask` jako aktualną stronę, wspólny deadline 9,5 s/`budgetMs: 10_000` i deklaruje informację o przetwarzaniu w UI. `plan.md` ma w miejscach historycznych/aktywnych stare `budgetMs: 10_000` i „10 s”, a VAD nie jest w planie udokumentowany. `README.md` w wierszu `/api/ai/transcribe` nie wymienia statusu 500, choć trasa go zwraca.
- **Fix**: Zaktualizować plan-brief (adres `/`, timeouty < 30 s, brak noty w UI), pozostałe aktywne odniesienia w planie (w tym opis VAD) i dodać 500 do statusów `/api/ai/transcribe` w README.
- **Decision**: FIXED — zaktualizowane `plan-brief.md` (`/`, VAD, timeouty, brak noty w UI, faza 6), aktywne odniesienia `plan.md` (w tym VAD w Performance) oraz status 500 w wierszu `/api/ai/transcribe` w README
