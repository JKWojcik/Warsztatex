# Polish Voice-Input Flow & Acceptance Loop — Phase 3 Implementation Plan

## Overview

Domknąć ryzyko #7 z `context/foundation/test-plan.md` w warstwie przeglądarkowej: dodać testy Playwright dla auto-stopu po ciszy (VAD), limitu 60 s, zwolnienia mikrofonu i ścieżek wsparcia mikrofonu, wzmocnić istniejące testy retry/payloadu/braku auto-wysyłki oraz zamknąć ręczną checklistę ≥9/10 zapisanym artefaktem w folderze zmiany. Testy pozostają w pełni deterministyczne dzięki stubowaniu endpointu STT i instrumentacji Web Audio/`page.clock`; nie używają live providerów ani snapshotów UI.

## Current State Analysis

- Playwright 1.66 jest skonfigurowany (`playwright.config.ts:13-42`): projekt `setup` loguje się istniejącym kontem (`tests/e2e/auth.setup.ts:5-29`), projekt `chromium` używa `playwright/.auth/user.json`, `webServer` uruchamia `npm run build && npm run preview -- --port 4321`. Jest tylko jeden projekt przeglądarki.
- Istniejące specy:
  - `tests/e2e/seed.spec.ts:5-38` — fake media, stub `POST /api/ai/transcribe` i `/api/ai/ask`, ręczny stop, transkrypt w polu, `askRequests === 0`.
  - `tests/e2e/voice-transcription-error-retry.spec.ts:9-68` — 502 → polski alert, zachowane pytanie, „Spróbuj ponownie”, retry → transkrypt, bez auto-wysyłki.
  - Oba powielają fake-media flags, stuby i czekanie na hydrację `astro-island[ssr]`; nie ma wspólnego helpera. Handlery route nie badają treści żądań, a `askRequests === 0` jest sprawdzane natychmiast.
- Braki względem ryzyka #7 (`research.md:79-89`): brak testów VAD/auto-stopu i jego negatywnych warunków (cisza od startu, stały ton, hint tylko przy aktywnym VAD), limitu 60 s, zwolnienia mikrofonu/tracków, ścieżek braku wsparcia i odmowy `getUserMedia`, fallbacku bez `AudioContext`, zwolnienia mikrofonu po stopach oraz mocniejszej asercji payloadu/retry.
- `AskPanel` czyta wyłącznie globalne API: `globalThis.MediaRecorder`, `navigator.mediaDevices.getUserMedia`, `globalThis.AudioContext`; VAD używa `AnalyserNode.getFloatTimeDomainData`, progu RMS 0.02, interwału 100 ms i okna 1800 ms; timer limitu to `setInterval(1000)` (`src/components/ai/AskPanel.tsx:50-82,279-339,380-397,462-581`). Testowy `AudioContext` musi więc udostępniać `state`, `resume()`, `close()`, `createMediaStreamSource(stream)` i `createAnalyser()` ze zmiennym `fftSize` oraz `getFloatTimeDomainData(samples)`.
- Playwright 1.66 udostępnia `page.clock` (`Clock.install` mockuje `Date`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `performance`; dostępne `runFor`, `fastForward`, `pauseAt`, `resume`). Instalowany przed nawigacją steruje interwałem VAD, timerem 60 s i `performance.now()`.
- Po wyzwoleniu limitu 60 s mogą jednocześnie istnieć dwa elementy `role="status"` („Rozpoznaję mowę…” i `AI_RECORDING_LIMIT_MESSAGE`), ponieważ ich warunki renderu są niezależne (`src/components/ai/AskPanel.tsx:738-750`).
- Aplikacja nie używa `ClientRouter`/`ViewTransitions` (brak w `src/`), więc zwykłe przejście na inną stronę jest pełnym ładowaniem dokumentu i nie wywołuje cleanupu efektu React. Automatycznie osiągalne ścieżki zwolnienia mikrofonu to stop ręczny, auto-stop VAD, limit 60 s i błędy startu/recordera; sprawdzenie po wyjściu ze strony pozostaje w ręcznej checkliście.
- Ręczna checklista ≥9/10 istnieje w `README.md:312-319` (10 polskich zdań, próg ≥9/10, auto-stop 60 s, zwolnienie mikrofonu, druga przeglądarka) i nie ma zapisanego wyniku dla STT. Precedensem jest `context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:1-20`.
- `context/foundation/test-plan.md:73` przypisuje wpięcie CI/cookbook do Phase 4; Phase 3 nie dodaje skryptu npm, kroku CI ani zmian w `test-plan.md`.

## Desired End State

- `tests/e2e/support/voice.ts` zapewnia wspólny setup (fake media, stuby endpointów z rejestracją żądań, hydracja, specy dla `getUserMedia`/tracków/`AudioContext` i `page.clock`).
- Istniejące specy są wzmocnione i korzystają z helpera: weryfikują multipart `audio` z niepustym plikiem, ponowne wysłanie tego samego audio przy retry bez nowego `getUserMedia`, brak opóźnionego `/api/ai/ask` po sukcesie transkrypcji oraz zwolnienie ścieżki mikrofonu po stopie.
- Nowe specy pokrywają: VAD/auto-stop po ciszy (plus cisza od startu, stały ton, hint), limit 60 s, brak wsparcia nagrywania, odmowę `getUserMedia`, fallback bez `AudioContext` oraz zwolnienie mikrofonu po stopach.
- `context/changes/testing-polish-voice-input-flow/manual-stt-evaluation.md` zawiera procedurę, 10 zdań z README i tabelę wyniku; ręczny przebieg z realnym Groq daje ≥9/10 i jest zapisany z datą i przeglądarkami.
- Cały lokalny zestaw `npx playwright test` oraz istniejące bramki (`npm run lint`, `npm test`, `npx astro check`) przechodzą bez zmian w kodzie produkcji i bez zmian w CI.

## What We're NOT Doing

- Nie dodajemy skryptu `test:e2e`, kroku CI, instalacji przeglądarek w CI, sekretów E2E ani zmian w `.github/workflows/ci.yml` (należą do Phase 4).
- Nie wypełniamy cookbooka §6.3 ani nie poprawiamy wiersza `context/foundation/test-plan.md:97`; dokumentacja bramek jest w Phase 4.
- Nie zmieniamy `src/components/ai/AskPanel.tsx`, `src/lib/ai/*` ani innych plików produkcji — bez haków testowych i bez wydzielania logiki VAD.
- Nie testujemy w przeglądarce dodatkowych kodów HTTP STT (429/504/400-too-long/413) poza istniejącym scenariuszem 502; ich mapowanie jest pokryte w unitach/route.
- Nie dodajemy projektu Firefox/WebKit ani nie uruchamiamy testów w drugiej przeglądarce w Playwright; drugą przeglądarkę weryfikuje ręczna checklista.
- Nie używamy live Groq/Gemini w testach, nie asertujemy dokładnej transkrypcji z providera i nie dodajemy snapshotów UI.
- Nie wprowadzamy serwerowego limitu 60 s, obsługi `Retry-After`, retry w tle ani nowego mechanizmu anulowania.
- Nie testujemy automatycznie zwolnienia mikrofonu po pełnym wyjściu ze strony (MPA bez `ClientRouter`; brak osiągalnego unmountu React) — ten punkt pozostaje w ręcznym artefakcie.

## Implementation Approach

Testy działają wyłącznie na warstwie przeglądarki i stubowanej granicy sieciowej:

1. Wspólny helper `tests/e2e/support/voice.ts` dostarcza launch options fake media, czekanie na hydrację `AskPanel`, stuby `**/api/ai/transcribe` i `**/api/ai/ask` z licznikami i przechwytywaniem surowych żądań, skrypty `addInitScript` do obserwacji `getUserMedia`/tracków oraz sterowanego `AudioContext`/`AnalyserNode`, a także wrappery `page.clock`.
2. Testy manualnego stopu i błędu STT instalują tryb bez `AudioContext`, aby fake-device audio i ewentualny VAD nie zakłócały scenariuszy.
3. Testy VAD instalują fałszywy `AudioContext` w stanie `running`, którego `AnalyserNode.getFloatTimeDomainData` wypełnia próbki poziomem sterowanym z testu (0 = cisza, ≥ 0.02 = mowa); `page.clock` steruje tickami 100 ms i `performance.now()`.
4. Test limitu 60 s instaluje `page.clock` i tryb bez `AudioContext`, aby odizolować timer 1000 ms; `runFor` przesuwa czas przez próg 60 s.
5. Wszystkie scenariusze asertują zachowanie widoczne w UI i liczniki żądań, bez dokładnej transkrypcji z providera (transkrypt pochodzi ze stubu).

## Critical Implementation Details

- **Kolejność `page.clock`:** `page.clock.install()` musi nastąpić przed `page.goto("/")`; fikcyjne interwały działają tylko dla timerów zaplanowanych po instalacji. W testach z `page.clock` nie używaj `page.waitForTimeout` do liczenia czasu wirtualnego; przesuwanie rób przez `runFor`, a asercje niech czekają realnie (`expect` auto-wait).
- **Kształt fake `AudioContext`:** `AskPanel` wywołuje `createMediaStreamSource(stream)`, `createAnalyser()`, ustawia `analyser.fftSize = 2048`, tworzy `Float32Array(analyser.fftSize)` i czyta próbki przez `analyser.getFloatTimeDomainData(samples)`; fake musi respektować zmianę `fftSize` i wypełniać całą tablicę poziomem z kontrolki testu, a `state` musi być `"running"` (lub przechodzić do niego po `resume()`).
- **Asercje po `runFor`:** `MediaRecorder.stop()` i `onstop` oraz aktualizacje Reacta są asynchroniczne poza samym tickiem timera; po `runFor` czekaj na stan UI przez `expect` (np. pojawienie się transkryptu/komunikatu), zamiast natychmiast czytać liczniki.
- **Dwa `role="status"` po limicie 60 s:** po auto-stopie wybieraj komunikat po tekście (lub `getByRole("status", { name: ... })` z dokładnym tekstem), nie po samym `getByRole("status")`.
- **Spy na ścieżki:** wrapper `getUserMedia` ma zwracać oryginalny strumień z fake device i opakowywać `track.stop` (zliczając wywołania i zapisując referencje), a fake `AudioContext.close()` ma być policzony; nie należy zastępować strumienia pustym obiektem, bo `MediaRecorder` w Chromium wymaga prawdziwego `MediaStream`.
- **Multipart w stubie:** `route.request().postDataBuffer()` zwraca `Buffer | null`; porównuj surowe bajty (długość > 0, identyczność pierwszego i drugiego żądania przy retry) i sprawdzaj w bajtach obecność `name="audio"` oraz `filename="recording.webm"`, bez zakładania konkretnego boundary.

## Phase 1: Wspólny helper E2E i wzmocnienie istniejących speców

### Overview

Wprowadza wspólny helper testowy i wzmacnia dwa istniejące specy, domykając luki payloadu/retry/auto-send/mic-release bez zmiany scenariuszy użytkownika.

### Changes Required:

#### 1. Wspólny helper głosowy E2E

**File**: `tests/e2e/support/voice.ts` (nowy)

**Intent**: Usunąć duplikację setupu z istniejących speców i udostępnić sterowalne instrumentation dla nowych testów, bez hooków w kodzie produkcji.

**Contract**:
- Eksportuje `fakeMediaLaunchOptions` (`launchOptions.args` z `--use-fake-ui-for-media-stream` i `--use-fake-device-for-media-stream`) oraz stałe etykiet UI/komunikatów potrzebne testom (komunikaty z `src/lib/ai/messages.ts` przez import względny; etykiety „Nagraj głosem”, „Zatrzymaj nagrywanie”, „Słucham…”, „Pytanie”, „Zapytaj”, „Odpowiedź”, „Spróbuj ponownie”).
- `waitForAskPanelHydration(page)` czeka na `data-ask-panel` i brak `astro-island[ssr]`.
- `stubVoiceRoutes(page, options)` rejestruje `page.route` dla `**/api/ai/transcribe` i `**/api/ai/ask`, pozwala zdefiniować odpowiedzi per wywołanie (np. 502, 200 `{ text }`), zlicza wywołania i przechwytuje `postDataBuffer()` + nagłówki; zwraca uchwyt z licznikami i przechwyconymi żądaniami.
- `installVoiceSpies(page, options)` przez `addInitScript`:
  - tryb `"vad-running"` instaluje fake `globalThis.AudioContext` z kontrolowanym poziomem próbek (np. `window.__voiceTest.setAudioLevel(0..1)`), `state: "running"`, `resume()`/`close()` i analizatorem zgodnym z `AskPanel.tsx:304-321`;
  - tryb `"no-audio-context"` usuwa/undefiniuje `globalThis.AudioContext` (fallback VAD);
  - opcjonalnie `getUserMedia` odrzuca z podanym `DOMException.name` (np. `NotAllowedError`) lub `MediaRecorder.isTypeSupported` zwraca `false`;
  - zawsze opakowuje `navigator.mediaDevices.getUserMedia` (gdy używane): zapisuje liczbę wywołań, zwraca oryginalny strumień i opakowuje `track.stop`, udostępniając testowi liczby wywołań/stan ścieżek.
- Eksportuje pomocnika do odczytu stanu spyów (`readVoiceSpies(page)`) i `advanceVoiceClock(page, ms)`/`installVoiceClock(page)` opartych na `page.clock`, aby testy nie powielały bezpośrednich wywołań.
- Plik nie może pasować do wzorców testów Playwright (bez sufiksów `.spec.ts`, `.test.ts`, `.setup.ts`) i musi przechodzić `eslint` (strict typechecked, bez `any`).

#### 2. Wzmocnienie happy-path E2E

**File**: `tests/e2e/seed.spec.ts` (modyfikacja)

**Intent**: Zachować istniejący scenariusz happy path, ale zmienić setup na wspólny helper, odizolować VAD i sprawdzić payload żądania, brak opóźnionej auto-wysyłki oraz zwolnienie mikrofonu po ręcznym stopie.

**Contract**:
- Wspólny `test.use` z `fakeMediaLaunchOptions`; `installVoiceSpies` w trybie `"no-audio-context"`, aby manualny stop był deterministyczny.
- Przechwycone żądanie `POST /api/ai/transcribe`: multipart z polem `audio`, nazwa pliku `recording.webm`, niepuste ciało, nagłówek `Accept: application/json`; odpowiedź stubu 200 `{ text }`.
- Po pojawieniu się transkryptu w polu: `Zapytaj` aktywne, „Odpowiedź” ukryta, `askRequests === 0` po krótkim realnym oknie obserwacji (około 500 ms), liczba wywołań `getUserMedia` bez zmian.
- Po ręcznym stopie: wszystkie uzyskane ścieżki mają wywołane `track.stop()`; przycisk wrócił do „Nagraj głosem”.

#### 3. Wzmocnienie retry E2E

**File**: `tests/e2e/voice-transcription-error-retry.spec.ts` (modyfikacja)

**Intent**: Zachować scenariusz 502 → alert → retry → transkrypt i udowodnić, że retry wysyła ten sam zapisany `Blob` bez nowego nagrania oraz nie wywołuje `/api/ai/ask`.

**Contract**:
- Setup przez wspólny helper, tryb `"no-audio-context"`.
- Pierwsze i drugie żądanie `/api/ai/transcribe` mają identyczne, niepuste bajty audio (`postDataBuffer()` równe); `getUserMedia` wywołane dokładnie raz; po kliknięciu retry nie pojawia się „Słucham…” ani nie zmienia się liczba wywołań `getUserMedia`.
- Zachowane dotychczasowe asercje: alert z `AI_TRANSCRIBE_FAILED_MESSAGE`, pytanie użytkownika bez zmian, widoczny „Spróbuj ponownie”, po retry transkrypt w polu, alert/retry ukryte, `transcribeCalls === 2`, `askRequests === 0` po oknie obserwacji.

### Success Criteria:

#### Automated Verification:

- Playwright tests pass: `npx playwright test tests/e2e/seed.spec.ts tests/e2e/voice-transcription-error-retry.spec.ts`
- Linting passes: `npm run lint`
- Type checking passes: `npx astro sync && npx astro check`

#### Manual Verification:

- Diff review confirms existing user-visible scenarios remain unchanged while new assertions cover multipart `audio` payload, identical retry audio with a single `getUserMedia`, observation window with zero `/api/ai/ask`, and stopped microphone track after manual stop.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase. Phase blocks use plain bullets — the corresponding `- [ ]` checkboxes for these items live in the `## Progress` section at the bottom of the plan.

---

## Phase 2: VAD i auto-stop po ciszy

### Overview

Dodaje deterministyczne testy VAD w przeglądarce: pozytywny auto-stop po 1,8 s ciszy po wykryciu mowy, negatywne warunki (cisza od startu, stały ton), widoczność podpowiedzi i zwolnienie mikrofonu.

### Changes Required:

#### 1. Spec VAD/auto-stop

**File**: `tests/e2e/voice-vad-autostop.spec.ts` (nowy)

**Intent**: Udowodnić, że auto-stop po ciszy działa na prawdziwym `AskPanel` z fake `AudioContext` i kontrolowanym czasem, oraz że nie wyzwalają go warunki, które nie zawierają wcześniej wykrytej mowy.

**Contract**:
- Wszystkie testy: `fakeMediaLaunchOptions`, `installVoiceSpies` w trybie `"vad-running"`, `installVoiceClock` przed `goto("/")`, stub transcribe 200 z unikalnym transkryptem, stub ask z licznikiem.
- Przypadek 1 „speech followed by silence auto-stops and transcribes”: ustaw poziom mowy ≥ 0.02, rozpocznij nagrywanie, sprawdź „Słucham…” i widoczność `AI_RECORDING_SILENCE_HINT`, przesuń czas o co najmniej jeden tick VAD (100 ms), ustaw ciszę (0), przesuń czas poniżej 1800 ms i sprawdź, że nagrywanie nadal trwa (przycisk „Zatrzymaj nagrywanie”, brak żądania transcribe), następnie przesuń czas ponad 1800 ms i sprawdź automatyczne zatrzymanie bez klikania, jeden request transcribe, transkrypt w polu, brak `/api/ai/ask`, ścieżka mikrofonu zatrzymana.
- Przypadek 2 „silence from the start does not auto-stop”: poziom 0 od startu, przesuń czas ponad 2500 ms, sprawdź, że nadal trwa nagrywanie i brak transcribe; zakończ ręcznym stopem, aby posprzątać.
- Przypadek 3 „constant tone does not auto-stop”: stały poziom mowy ≥ 0.02, przesuń czas ponad 3000 ms, sprawdź, że nadal trwa nagrywanie i brak transcribe; zakończ ręcznym stopem.
- Etykiety i komunikaty z helpera (bez kopiowania literałów z `AskPanel`).

### Success Criteria:

#### Automated Verification:

- New VAD spec passes: `npx playwright test tests/e2e/voice-vad-autostop.spec.ts`
- Full E2E suite passes without cross-test interference: `npx playwright test`
- Linting and type checking pass: `npx astro sync && npm run lint && npx astro check`

#### Manual Verification:

- Review confirms positive auto-stop requires speech then 1.8 s silence, triggers transcription without manual click, releases the microphone, and that silence-from-start and constant tone keep recording; hint visibility is asserted only with active VAD.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Limit 60 s i ścieżki wsparcia mikrofonu

### Overview

Dodaje testy auto-stopu 60 s z komunikatem i transkrypcją oraz ścieżek wsparcia: brak nagrywania, odmowa `getUserMedia` i fallback bez `AudioContext`.

### Changes Required:

#### 1. Spec limitu 60 s

**File**: `tests/e2e/voice-recording-limit.spec.ts` (nowy)

**Intent**: Udowodnić, że timer klienta zatrzymuje nagrywanie po 60 s, pokazuje polski komunikat limitu i przekazuje nagranie do transkrypcji, bez auto-wysyłki i ze zwolnieniem mikrofonu.

**Contract**:
- Setup: `fakeMediaLaunchOptions`, `installVoiceSpies` w trybie `"no-audio-context"` (izolacja od VAD), `installVoiceClock` przed `goto("/")`, stub transcribe 200 i ask z licznikiem.
- Kroki: start nagrywania → „Słucham…” widoczne → przesunięcie czasu o ~59 000 ms → nadal „Zatrzymaj nagrywanie” i brak żądania transcribe → przesunięcie ponad 60 000 ms → nagrywanie zatrzymane automatycznie, widoczny `AI_RECORDING_LIMIT_MESSAGE` (po tekście/accessible name, nie samym `role="status"`), „Rozpoznaję mowę…” widoczne, jeden request transcribe, transkrypt w polu, brak `/api/ai/ask`, ścieżka mikrofonu zatrzymana.
- Nie asertuj widocznego `01:00` licznika (stan przechodzi w transcribing w tym samym batchu aktualizacji); dopuszczalne jest sprawdzenie trwania nagrywania i wyniku auto-stopu.

#### 2. Spec ścieżek wsparcia mikrofonu

**File**: `tests/e2e/voice-mic-support.spec.ts` (nowy)

**Intent**: Pokryć udokumentowane gałęzie braku wsparcia, odmowy dostępu i cichego fallbacku VAD, kwestionując założenie „VAD działa w każdej przeglądarce”.

**Contract**:
- Przypadek „unsupported recorder disables the record button”: init script sprawia, że `MediaRecorder.isTypeSupported` zwraca `false` (lub brak wsparcia MIME); po hydracji przycisk „Nagraj głosem” jest wyłączony, a komunikat `AI_MIC_UNSUPPORTED_MESSAGE` widoczny.
- Przypadek „denied microphone shows a Polish alert and returns to idle”: `getUserMedia` odrzuca `NotAllowedError`; po kliknięciu nagrywania widoczny `role="alert"` z `AI_MIC_DENIED_MESSAGE`, brak „Słucham…”, przycisk wraca do „Nagraj głosem”, brak requestów transcribe/ask.
- Przypadek „missing AudioContext falls back to manual stop and limit”: tryb `"no-audio-context"` z `installVoiceClock`; po starcie „Słucham…” widoczne, `AI_RECORDING_SILENCE_HINT` ukryty; po przesunięciu czasu ponad 2500 ms nagrywanie nadal trwa (brak auto-stopu VAD); po ręcznym stopie jeden request transcribe, transkrypt w polu, brak `/api/ai/ask`, ścieżka mikrofonu zatrzymana.

### Success Criteria:

#### Automated Verification:

- New limit and support specs pass: `npx playwright test tests/e2e/voice-recording-limit.spec.ts tests/e2e/voice-mic-support.spec.ts`
- Full E2E suite passes without cross-test interference: `npx playwright test`
- Linting and type checking pass: `npx astro sync && npm run lint && npx astro check`

#### Manual Verification:

- Review confirms the 60 s test asserts the limit message, transcription, zero auto-send and microphone release; support tests cover unsupported recording button/message, denied `getUserMedia` alert, and missing-`AudioContext` fallback with no hint, no auto-stop and working manual stop.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 4: Ręczny artefakt ≥9/10 i domknięcie

### Overview

Tworzy artefakt ręcznej oceny polskiego STT w folderze zmiany i przeprowadza pełną lokalną weryfikację Phase 3 bez wpinania bramek do CI.

### Changes Required:

#### 1. Artefakt ręcznej oceny polskiego STT

**File**: `context/changes/testing-polish-voice-input-flow/manual-stt-evaluation.md` (nowy)

**Intent**: Zamknąć cykliczną ręczną checklistę ≥9/10 zapisanym wynikiem, na wzór `manual-ai-evaluation.md` z Phase 2, z jasnym rozdziałem między procedurą a wynikiem do uzupełnienia przez człowieka.

**Contract**:
- Sekcje: data przebiegu (do uzupełnienia), commit, środowisko (lokalny `.env`/`.dev.vars` z prawdziwymi kluczami, `npm run dev`), przeglądarki (Chromium + co najmniej jedna inna lub jasny komunikat o braku wsparcia), dane testowe konta.
- Lista 10 polskich zdań dokładnie z `README.md:317` z miejscem na transkrypcję i ocenę „użyteczna: tak/nie” dla każdego zdania.
- Sekcja wyniku: liczba użytecznych prób, próg ≥9/10 (PASS/FAIL), miejsce na datę i podpis/notatkę; do czasu ręcznego przebiegu wynik pozostaje nieuzupełniony (nie wolno wpisywać fikcyjnego wyniku).
- Dodatkowe punkty kontrolne z `README.md:317-318`: transkrypcja w polu bez auto-wysyłki, licznik i auto-stop 60 s, zwolnienie mikrofonu po wyjściu ze strony, działanie w Chromium i drugiej przeglądarce lub komunikat o braku wsparcia, błąd z nieprawidłowym kluczem daje polski alert z zachowanym pytaniem i „Spróbuj ponownie”.
- Ograniczenie: testy Playwright dowodzą przepływu na stubie, nie jakości rozpoznawania Groq.

#### 2. Domknięcie weryfikacji

**File**: bez zmian produkcyjnych; uruchomienie pełnych bramek lokalnych.

**Intent**: Potwierdzić, że cały zestaw E2E i istniejące bramki przechodzą po dodaniu testów oraz że artefakt jest kompletny.

**Contract**: Pełny `npx playwright test`, `npx astro sync && npm run lint && npm test && npx astro check`; brak zmian w plikach produkcji, `src/lib/ai/*`, `playwright.config.ts` poza ewentualną potrzebą wynikającą z wcześniejszych faz (nie przewiduje się).

### Success Criteria:

#### Automated Verification:

- Manual evaluation artifact exists with 10 sentences from README, result table and scoring section: `context/changes/testing-polish-voice-input-flow/manual-stt-evaluation.md`
- Full E2E suite passes locally: `npx playwright test`
- Existing gates pass: `npx astro sync && npm run lint && npm test && npx astro check`

#### Manual Verification:

- Human completes 10 Polish recordings with real Groq key in Chromium and at least one other browser (or confirms the clear unsupported message), fills date/browser/per-sentence results in `manual-stt-evaluation.md`, records a score of at least 9/10, and confirms transcript lands in the field without auto-send, 60 s auto-stop/counter, and microphone release after leaving the page.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Testing Strategy

### Unit Tests:

- Brak nowych testów jednostkowych — logika czysta (`ask-panel-state`, `client`, `validation`) jest już pokryta w Vitest; Phase 3 celuje w zachowanie przeglądarki i integrację z Web Audio/`MediaRecorder`.

### Integration / Browser Tests:

- Wzmocnione `seed.spec.ts` i `voice-transcription-error-retry.spec.ts` (manualny stop, payload, retry tego samego Blob, brak opóźnionej auto-wysyłki, mic release).
- `voice-vad-autostop.spec.ts` (pozytywny i negatywne warunki VAD, hint, mic release).
- `voice-recording-limit.spec.ts` (limit 60 s, komunikat, transkrypcja, mic release).
- `voice-mic-support.spec.ts` (unsupported, denied, fallback bez `AudioContext`).

### Manual Testing Steps:

1. Uruchom lokalny Supabase, zbudowany preview i Playwright z `E2E_USERNAME`/`E2E_PASSWORD` w `.env`; uruchom `npx playwright test`.
2. Uruchom ręczną checklistę z `context/changes/testing-polish-voice-input-flow/manual-stt-evaluation.md` z realnymi kluczami i wypełnij wyniki 10 nagrań w Chromium oraz drugiej przeglądarce.
3. Potwierdź w UI: transkrypt w polu bez auto-wysyłki, licznik/auto-stop 60 s, zwolnienie mikrofonu po wyjściu ze strony, polski alert z ponowieniem po błędzie klucza.

## Performance Considerations

- Testy VAD i 60 s używają `page.clock` i nie czekają realnych 60 s; czas wykonania zależy od liczby ticków i stabilności auto-waitów Playwright. Nie dodawaj sztucznych długich `waitForTimeout` poza krótkim oknem obserwacji braku `/api/ai/ask` w testach manual-stop/retry.

## Migration Notes

- Brak zmian schematu, danych i produkcji; brak migracji. Nowe pliki to wyłącznie testy E2E, helper testowy i artefakt ręcznej oceny w folderze zmiany.
- Zmiany w istniejących specach są lokalne dla `tests/e2e`; nie wymagają zmian w `playwright.config.ts`. Wymagane lokalne środowisko pozostaje takie jak w `context/foundation/test-stack.md`.

## References

- Related research: `context/changes/testing-polish-voice-input-flow/research.md`
- Test plan: `context/foundation/test-plan.md:60,72-73,122-123,149,175-176`
- Test stack: `context/foundation/test-stack.md:7-17`
- Existing specs: `tests/e2e/seed.spec.ts:5-38`, `tests/e2e/voice-transcription-error-retry.spec.ts:9-68`
- Implementation: `src/components/ai/AskPanel.tsx:206-240,279-339,380-397,462-581,666-790`, `src/lib/ai/ask-panel-state.ts:142-190`, `src/lib/ai/config.ts:5-9`, `src/lib/ai/messages.ts:22-44`
- Manual checklist: `README.md:312-319`
- Precedent manual artifact: `context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:1-20`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Wspólny helper E2E i wzmocnienie istniejących speców

#### Automated

- [x] 1.1 Playwright tests pass for existing specs with shared helper: `npx playwright test tests/e2e/seed.spec.ts tests/e2e/voice-transcription-error-retry.spec.ts` — 32d6da5
- [x] 1.2 Linting passes: `npm run lint` — 32d6da5
- [x] 1.3 Type checking passes: `npx astro sync && npx astro check` — 32d6da5

#### Manual

- [x] 1.4 Diff review confirms existing scenarios remain unchanged and new assertions cover payload, identical retry audio, zero auto-send observation window and stopped microphone track — 32d6da5

### Phase 2: VAD i auto-stop po ciszy

#### Automated

- [x] 2.1 New VAD spec passes: `npx playwright test tests/e2e/voice-vad-autostop.spec.ts` — b3fd7b5
- [x] 2.2 Full E2E suite passes without cross-test interference: `npx playwright test` — b3fd7b5
- [x] 2.3 Linting and type checking pass: `npx astro sync && npm run lint && npx astro check` — b3fd7b5

#### Manual

- [x] 2.4 Review confirms positive auto-stop after speech then 1.8 s silence, negative cases stay recording, and hint visibility is asserted only with active VAD — b3fd7b5

### Phase 3: Limit 60 s i ścieżki wsparcia mikrofonu

#### Automated

- [x] 3.1 New limit and support specs pass: `npx playwright test tests/e2e/voice-recording-limit.spec.ts tests/e2e/voice-mic-support.spec.ts` — 9d0dce4
- [x] 3.2 Full E2E suite passes without cross-test interference: `npx playwright test` — 9d0dce4
- [x] 3.3 Linting and type checking pass: `npx astro sync && npm run lint && npx astro check` — 9d0dce4

#### Manual

- [x] 3.4 Review confirms 60 s limit message and transcription, unsupported button/message, denied microphone alert, and missing-AudioContext fallback — 9d0dce4

### Phase 4: Ręczny artefakt ≥9/10 i domknięcie

#### Automated

- [x] 4.1 Manual evaluation artifact exists with 10 sentences, result table and scoring section — 7f15370
- [x] 4.2 Full E2E suite passes locally: `npx playwright test` — 7f15370
- [x] 4.3 Existing gates pass: `npx astro sync && npm run lint && npm test && npx astro check` — 7f15370

#### Manual

- [x] 4.4 Human completes 10 recordings with real Groq key in Chromium and a second browser, fills the artifact with score ≥9/10 and confirms transcript without auto-send, 60 s auto-stop/counter and microphone release after leaving the page — 7f15370
