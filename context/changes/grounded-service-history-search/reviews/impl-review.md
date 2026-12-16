<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Ugruntowana wyszukiwarka historii usług (S-04)

- **Plan**: context/changes/grounded-service-history-search/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5
- **Date**: 2026-12-16
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 7 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Findings

### F1 — Brak ponowienia transkrypcji po błędzie dostawcy Groq

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: src/components/ai/AskPanel.tsx:264-337, 637-646; README.md:266, 316
- **Detail**: `transcribeRecording` przy błędzie (429/502/504/sieć/400) wyłącznie ustawia `error` i wraca do `idle`; nie zapisuje nagrania ani `retryQuestion`. Przycisk „Spróbuj ponownie” renderuje się tylko dla `retryQuestion !== null`, który ustawia wyłącznie `askQuestion`. README obiecuje zachowanie pytania i „Spróbuj ponownie” także dla nieprawidłowego `GROQ_API_KEY`, a kryterium 5.9 planu obejmuje błędy Groq.
- **Fix**: Przechowuj ostatni `Blob` nagrania w refie (czyszczony po sukcesie lub nowym nagraniu) i dla błędów przejściowych (429/502/504/sieć) pokaż „Spróbuj ponownie” ponawiające wysyłkę tego nagrania; dla błędów walidacji 400/413 pozostaw komunikat bez retry.
  - Strength: Spełnia kryterium 5.9/README i ratuje nagranie bez ponownego mówienia; wzorzec stanu retry już istnieje dla pytań.
  - Tradeoff: Trzeba trzymać w pamięci do 5 MB Blob do sukcesu/nowego nagrania i rozróżnić błędy retryowalne od walidacyjnych.
  - Confidence: HIGH — stan i przycisk retry już istnieją w komponencie.
  - Blind spot: Nie ustalono, czy po zmianie walidacji (413) przycisk retry ma być ukryty czy nadal widoczny.
- **Decision**: FIXED — zapamiętanie Blob nagrania i retry transkrypcji dla błędów przejściowych (429/5xx/sieć); brak retry dla błędów walidacji 400/413

### F2 — Deadline 10 s nie jest egzekwowany na zapytaniach Supabase; rozbieżny timeout Gemini

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/ai/search.ts:35-66; src/lib/ai/account-data.ts:268-450; src/lib/ai/config.ts:26-28; README.md:266
- **Detail**: `startedAt` jest mierzony przed `loadAccountData`, ale loader wykonuje sekwencyjne skany stron i zapytania prefiltra/relacji bez `AbortSignal` ani timeoutu; `remainingMs` jest liczony dopiero po loaderze, więc wolne zapytanie DB może przekroczyć NFR ≤ 10 s. Gemini dostaje `timeoutMs: remainingMs` (do ~9,5 s), mimo że `AI_LLM_TIMEOUT_MS = 8_000` jest tylko fallbackiem, a README deklaruje timeouty 8 s.
- **Fix**: Dołącz `AbortSignal` z pozostałym budżetem do zapytań PostgREST (`.abortSignal(...)`) i sprawdzaj deadline przed kolejnymi etapami loadera; ustaw timeout Gemini na `Math.min(remainingMs, AI_LLM_TIMEOUT_MS)` i zaktualizuj README (Gemini ≤ 8 s, STT 8 s, wspólny deadline 9,5 s).
  - Strength: Realnie egzekwuje limit 10 s również na etapie bazy i usuwa rozbieżność dokumentacji/stałych.
  - Tradeoff: Trzeba wątkowy AbortController przez loader i stuby testowe; skrócenie timeoutu Gemini do 8 s może obniżyć skuteczność bardzo długich pytań.
  - Confidence: MED — `abortSignal` jest standardem supabase-js, ale wymaga sprawdzenia w wersji użytej w repo.
  - Blind spot: Nie zmierzono realnego czasu skanu 2000 wierszy w produkcji.
- **Decision**: FIXED — AbortSignal z deadline 9,5 s w loaderze Supabase, timeout Gemini ograniczony do min(pozostały czas, 8 s), testy loader/search i doprecyzowanie README

### F3 — Domyślny model Gemini i powiązane zapisy w planie są nieaktualne

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/ai/config.ts:30; .env.example:5; context/changes/grounded-service-history-search/plan.md:100, 239, 552
- **Detail**: Plan wskazuje `gemini-2.5-flash`, a implementacja (słusznie, bo API zwraca 404 dla nowych kont) używa `gemini-3.5-flash-lite`; README/AGENTS opisują powód, ale plan pozostał nieaktualny.
- **Fix**: Zaktualizować trzy odniesienia w planie na `gemini-3.5-flash-lite` i dopisać powód (404 dla nowych kont), aby plan był spójny z README i kodem.
- **Decision**: FIXED — plan.md zaktualizowany w trzech miejscach (config default, .env.example, Performance Considerations) z powodem 404 dla nowych kont

### F4 — Limit 60 s nagrania jest tylko po stronie klienta

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/ai/config.ts:5; src/components/ai/AskPanel.tsx:245-262; src/pages/api/ai/transcribe.ts:79-93; src/lib/ai/validation.ts:184-196
- **Detail**: `AI_AUDIO_MAX_SECONDS` działa tylko w timerze klienta; serwer sprawdza MIME i 5 MB, a README opisuje limit „nagranie 60 s / 5 MB”. Bezpośrednie wywołanie API może wysłać do 5 MB nagrania dłuższego niż 60 s.
- **Fix**: Doprecyzować w README/AGENTS, że 60 s jest limitem klienta, a serwer waliduje 5 MB — albo dodać serwerową weryfikację czasu trwania, jeśli 60 s ma być gwarancją API.
- **Decision**: FIXED — README doprecyzowuje limit klienta 60 s (auto-stop) i serwerową walidację MIME/5 MB

### F5 — Wyjątki wewnętrzne maskowane jako błąd dostawcy

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/ai/ask.ts:27-33; src/pages/api/ai/transcribe.ts:52-58
- **Detail**: `searchSafely`/`transcribeSafely` łapią każdy wyjątek i zwracają błąd providera (`gemini`/`groq`, `unavailable`), więc błąd programistyczny lub wyjątek loadera nie trafi do `operation.failed` i jest mylnie logowany jako awaria dostawcy (choć PII nie wycieka).
- **Fix**: Dodać odrębny bezpieczny kod (np. `internal`/`data_failed`) w obu helperach i logować go z `provider`/`errorCode` zamiast klasyfikować jako `unavailable` dostawcy.
- **Decision**: FIXED — `searchSafely`/`transcribeSafely` zwracają `internal`, trasy logują `provider: "internal"`, `errorCode: "internal"` i zwracają 500; dodane testy bez wycieku PII

### F6 — Brak anulowania/odczytu body odpowiedzi providera przy non-2xx

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/ai/gemini.ts:162-165; src/lib/ai/groq.ts:70-73
- **Detail**: Przy `!response.ok` klienty zwracają `fail(...)` bez konsumpcji lub anulowania `response.body`, co może utrzymywać strumień/połączenie do czasu GC.
- **Fix**: Przed zwróceniem błędu wywołać `await response.body?.cancel()` w obu klientach.
- **Decision**: FIXED — `await response.body?.cancel()` dodane przed zwróceniem błędu non-2xx w Gemini i Groq

### F7 — Retry pytania wysyła nieaktualną treść po edycji pola

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/ai/AskPanel.tsx:501-530, 544-547, 576-578
- **Detail**: Po błędzie `askQuestion` zapisuje stare `questionValue` w `retryQuestion`; `onChange` nie czyści `retryQuestion`, więc „Spróbuj ponownie” wyśle starą treść mimo edycji pola.
- **Fix**: W `onChange` pola czyścić `retryQuestion` albo w `handleRetry` wysyłać bieżącą wartość pola, jeśli została zmieniona.
- **Decision**: FIXED — `onChange` pola pytania czyści `retryQuestion`, więc retry nie wyśle starej treści po edycji

### F8 — Parsowanie całego body przed sprawdzeniem rozmiaru

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/ai/ask.ts:42-51; src/pages/api/ai/transcribe.ts:65-83
- **Detail**: `request.json()` i `request.formData()` parsują całe ciało do pamięci przed walidacją limitu 500 znaków / 5 MB; uwierzytelniony użytkownik może wymusić dużą alokację przed odrzuceniem.
- **Fix**: Odrzucać żądania z `Content-Length` powyżej limitu (np. 6 MB dla transcribe, kilka KB dla ask) przed parsowaniem oraz rozważyć limit body w middleware.
- **Decision**: FIXED — dodany `exceedsContentLength` z limitami `AI_ASK_MAX_BODY_BYTES` (8 KB) i `AI_TRANSCRIBE_MAX_BODY_BYTES` (5 MB + 64 KB), wczesne odrzucenie 400/413 w trasach i testy pomocnika

### F9 — Wykrywanie wsparcia mikrofonu nie sprawdza getUserMedia

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/ai/AskPanel.tsx:29-52, 344-366
- **Detail**: `readRecorderEnvironment`/`getRecorderSupport` sprawdzają `MediaRecorder` i obecność `navigator.mediaDevices`, ale nie `typeof mediaDevices.getUserMedia === "function"`. W nietypowym środowisku przycisk pozostanie aktywny, a błąd będzie zaklasyfikowany jako ogólny błąd transkrypcji.
- **Fix**: Wymagać `typeof mediaDevices.getUserMedia === "function"` w `readRecorderEnvironment`, aby od razu pokazać `AI_MIC_UNSUPPORTED_MESSAGE`.
- **Decision**: FIXED — `readRecorderEnvironment` wymaga funkcji `getUserMedia`, więc brak wsparcia od razu wyłącza mikrofon z komunikatem

### F10 — AGENTS.md nieprecyzyjnie opisuje importy AskPanel

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: AGENTS.md:9
- **Detail**: AGENTS.md wymienia moduły importowane przez `AskPanel`, pomijając czysty `@/lib/records` (`formatServiceDate`); nie ma wycieku sekretów ani importu serwerowego.
- **Fix**: Dodać `@/lib/records` do wyliczanki lub uogólnić zdanie.
- **Decision**: FIXED — AGENTS.md wymienia teraz `@/lib/records` wśród czystych modułów importowanych przez AskPanel
