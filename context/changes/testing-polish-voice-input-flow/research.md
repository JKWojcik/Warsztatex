---
date: 2026-12-17T22:21:44+01:00
researcher: Jakub Wójcik
git_commit: 0fea3dde2385f76328390a100763cc81c036fd38
branch: master
repository: Warsztatex
topic: "Polish voice-input flow & acceptance loop — weryfikacja istniejących testów i braki dla ryzyka #7 (Phase 3)"
tags: [research, codebase, voice-input, vad, playwright, stt, risk-7, test-plan]
status: complete
last_updated: 2026-12-17
last_updated_by: Jakub Wójcik
---

# Research: Polish voice-input flow & acceptance loop (ryzyko #7)

**Date**: 2026-12-17T22:21:44+01:00
**Researcher**: Jakub Wójcik
**Git Commit**: 0fea3dde2385f76328390a100763cc81c036fd38
**Branch**: master
**Repository**: Warsztatex

## Research Question

Weryfikacja istniejącego wejścia dla rollout Phase 3 z `context/foundation/test-plan.md` („Polish voice-input flow & acceptance loop”, ryzyko #7, testy: browser automation (Playwright) + manual smoke): ustalić, co faktycznie pokrywają obecne testy Playwright i testy jednostkowe/route, oraz wskazać brakujące aspekty (VAD/auto-stop, limit 60 s, zwolnienie mikrofonu, ręczna checklista ≥9/10), zamiast duplikować istniejące. Zakwestionować założenia: „parametr języka polskiego gwarantuje ≥9/10”, „mock Groq dowodzi jakości transkrypcji”, „VAD działa w każdej przeglądarce”, „transkrypcja może wysłać się sama”. Nie dodawać live providerów w CI ani snapshotów UI (`context/changes/testing-polish-voice-input-flow/change.md:12-17`).

## Summary

- **Istniejące E2E pokrywają happy path i awarię STT + retry, ale nie VAD/60 s/mikrofon.** `tests/e2e/seed.spec.ts:11-38` (fake media, stub `POST /api/ai/transcribe`, ręczne zatrzymanie, transkrypt w polu, `askRequests === 0`) oraz `tests/e2e/voice-transcription-error-retry.spec.ts:16-68` (502 → polski alert, zachowane pytanie, „Spróbuj ponownie”, druga próba → transkrypt, bez auto-wysyłki) nie dotykają auto-stopu po ciszy, limitu 60 s, zwolnienia mikrofonu ani ścieżek braku/odmowy mikrofonu.
- **Testy jednostkowe/route pokrywają kontrakty pomocników i serwera, nie zachowanie przeglądarki.** Pomocniki RMS/MIME/czasu (`src/lib/ai/client.test.ts:10-69`), komunikat (`src/lib/ai/validation.test.ts:92-102`), czysty stan `AskPanel` (`src/lib/ai/ask-panel-state.test.ts:215-415`), walidację i mapowanie statusów trasy transcribe oraz parametr `language: "pl"` żądania do Groq (`src/lib/ai/groq.test.ts:91-121`, `src/lib/ai-transcribe-route.integration.test.ts:183-211`) — żaden z nich nie uruchamia `MediaRecorder`, `getUserMedia`, `AudioContext` ani timerów komponentu.
- **Zachowanie VAD w kodzie jest warunkowe.** Auto-stop po ciszy następuje dopiero po wykryciu próbki ≥ `AI_AUDIO_SILENCE_THRESHOLD` (0.02) i 1800 ms bez takiej próbki, sprawdzane co 100 ms (`src/lib/ai/config.ts:5-9`, `src/components/ai/AskPanel.tsx:315-333`). Cisza od początku ani stały głośny sygnał nie wyzwalają VAD w badanym kodzie; bez `AudioContext` (lub gdy kontekst nie osiągnie `running`) zostają ręczne zatrzymanie i limit 60 s, a podpowiedź o auto-stopie znika (`src/components/ai/AskPanel.tsx:279-339,734-736`).
- **Limit 60 s i zwolnienie mikrofonu są zaimplementowane, ale bez testu.** Timer działa na tickach `setInterval(1000)` i przy 60. ticku ustawia komunikat `AI_RECORDING_LIMIT_MESSAGE`, przechodzi do transkrypcji i zatrzymuje recorder (`src/components/ai/AskPanel.tsx:251-253,380-397`); `releaseStream`/cleanup zatrzymują ścieżki i czyszczą timery (`src/components/ai/AskPanel.tsx:206-240,341-378,538-580`). W przeszukanym zestawie testów `src/**/*.test.ts` i `tests/e2e/**` brak testu dla tych ścieżek.
- **Brak auto-wysyłki jest prawdziwy w kodzie i sprawdzony w E2E, ale asercja nie łapie opóźnionej wysyłki.** Transkrypt trafia tylko do pola przez `transcribeSucceededTransition` (`src/lib/ai/ask-panel-state.ts:177-186`), a `/api/ai/ask` wywołuje wyłącznie submit formularza (`src/components/ai/AskPanel.tsx:583-646`); E2E sprawdza `askRequests` natychmiast po asercjach (`tests/e2e/seed.spec.ts:35-36`, `tests/e2e/voice-transcription-error-retry.spec.ts:64-66`), bez oczekiwania na opóźnione żądania.
- **Playwright nie jest wpięty w CI ani w skrypty npm.** `.github/workflows/ci.yml:10-36` (`ci`), `:38-75` (`smoke`), `:77-156` (`deploy`) nie zawierają kroku Playwright; `package.json:5-20` nie ma skryptu e2e; `test-plan.md:73` przypisuje wpięcie bramek do Phase 4, a `test-plan.md:122-123` wymaga bramki przeglądarkowej „after §3 Phase 3”. Wiersz `test-plan.md:97` („e2e / browser | none yet”) jest nieaktualny względem `playwright.config.ts` i `tests/e2e/`.
- **Ręczna checklista ≥9/10 istnieje tylko jako opis w README.** `README.md:312-319` zawiera 10 polskich zdań, próg ≥9/10, sprawdzenie auto-stopu 60 s, zwolnienia mikrofonu i drugiej przeglądarki; w przeszukanych źródłach (`README.md`, `context/foundation/`, `context/changes/`, `context/archive/`) nie znaleziono zapisanego wyniku oceny polskiego STT — jedyny znaleziony precedens to `context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:1-20`, dotyczący narracji AI, nie STT.

## Detailed Findings

### 1. Istniejące testy przeglądarkowe (Playwright) — co dokładnie asertują

- **Konfiguracja**: `@playwright/test` 1.66.0 (`package.json:46`), `testDir: ./tests/e2e`, projekty `setup` + `chromium` (tylko Chromium), `storageState: playwright/.auth/user.json`, `webServer` uruchamia `npm run build && npm run preview -- --port 4321` (`playwright.config.ts:13-42`). `.env` jest ładowany przez `process.loadEnvFile` w konfiguracji (`playwright.config.ts:4-6`).
- **Auth setup**: wymaga `E2E_USERNAME`/`E2E_PASSWORD` (`tests/e2e/auth.setup.ts:6-10`), loguje się istniejącym kontem przez `/auth/signin` i zapisuje stan sesji (`:12-28`).
- **`seed.spec.ts` (happy path)**:
  - `launchOptions.args` z `--use-fake-ui-for-media-stream` i `--use-fake-device-for-media-stream` (`tests/e2e/seed.spec.ts:5-9`).
  - Stub endpointu `**/api/ai/transcribe` zwraca `{ text: transcript }`; stub `**/api/ai/ask` zlicza żądania (`:16-22`).
  - Wejście na `/`, oczekiwanie na hydrację usunięciem `astro-island[ssr]` (`:24-26`), klik „Nagraj głosem”, status „Słucham…”, klik „Zatrzymaj nagrywanie” (`:28-30`).
  - Asercje: pole „Pytanie” ma dokładnie wartość zwróconego stubu (`:32-33`), „Zapytaj” aktywne (`:34`), „Odpowiedź” ukryta (`:35`), `askRequests === 0` (`:36`). Równość dokładna dotyczy transkryptu z mocka, nie jakości rozpoznawania Groq.
- **`voice-transcription-error-retry.spec.ts` (awaria STT + retry)**:
  - Pierwsze wywołanie `**/api/ai/transcribe` → 502 z polskim komunikatem `Nie udało się rozpoznać mowy. Spróbuj ponownie.`; drugie → 200 `{ text: TRANSCRIPT }` (`:23-34`).
  - Przed nagraniem pole jest wypełnione pytaniem użytkownika (`:45-46`); po nagraniu i ręcznym stopie sprawdzany jest `role="alert"` z komunikatem, zachowane pytanie i widoczny „Spróbuj ponownie” (`:49-57`).
  - Po kliknięciu retry: pole ma wartość transkryptu, alert i przycisk retry ukryte, brak sekcji „Odpowiedź”, `transcribeCalls === 2`, `askRequests === 0` (`:60-66`).
  - Handler stubu nie bada treści żądania; test nie odróżnia ponownego wysłania zachowanego `Blob` od ponownego nagrania poza liczbą wywołań i brakiem `/api/ai/ask`.
- **Współdzielone elementy**: oba specy powielają fake-media flags, stuby route, `goto("/")` i oczekiwanie hydracji (`tests/e2e/seed.spec.ts:5-26`, `tests/e2e/voice-transcription-error-retry.spec.ts:9-42`); katalog `tests/e2e/` zawiera trzy pliki (`auth.setup.ts`, `seed.spec.ts`, `voice-transcription-error-retry.spec.ts`) i nie ma w nim wspólnego fixture/helpera.

### 2. Testy jednostkowe i route — co pokrywają i czego nie sięgają

- **Pomocniki nagrywania**: wybór MIME w kolejności preferencji, nazwa pliku z MIME, formatowanie `mm:ss` (w tym 60 → `"01:00"`), arytmetyka RMS (`src/lib/ai/client.test.ts:10-69`). W przeszukanym zestawie `src/**/*.test.ts` i `tests/e2e/**` brak testu progu 0.02, interwału 100 ms, okna 1800 ms i samego `startSilenceDetection` (symbole te występują w `src/lib/ai/config.ts:7-9` i `src/components/ai/AskPanel.tsx:30-33,315-333,734-736`, a w testach nie mają odwołań).
- **Komunikaty**: dokładne polskie brzmienia wszystkich komunikatów AI/STT/nagrywania/mikrofonu, w tym `AI_RECORDING_LIMIT_MESSAGE`, `AI_MIC_UNSUPPORTED_MESSAGE`, `AI_MIC_DENIED_MESSAGE`, `AI_RECORDING_SILENCE_HINT` (`src/lib/ai/messages.ts:36-44`, `src/lib/ai/validation.test.ts:90-102`).
- **Walidacja audio**: MIME `audio/*` z listy, rozmiar ≤ 5 MB i > 5 MB → 413 (`src/lib/ai/validation.test.ts:235-275`), granice `Content-Length`/strumienia (`:277-308`).
- **Czysty stan `AskPanel`**: macierz `resolveTranscribeHttpResult` (400/413 bez zachowania audio; 429/500/503 z zachowaniem; błędne 200 z zachowaniem), `transcribeFailedTransition`, `transcribeValidationFailedTransition`, `transcribeSucceededTransition` (tekst tylko do pola, bez ask), wybór retry (audio przed pytaniem), widoczność retry i `canSubmitAsk` (`src/lib/ai/ask-panel-state.test.ts:215-470`). To logika czysta — nie dowodzi, że komponent faktycznie wywołuje walidację, fetch, focus ani cleanup.
- **Trasa `/api/ai/transcribe`**: 401, walidacja multipart/MIME/rozmiar (400/413), 200 `{ text }` z przyciętym tekstem, mapowanie `rate_limited` → 429, `timeout` → 504, `unavailable`/`invalid_response` → 502, wyjątek → 500, logi bez PII i `Cache-Control: no-store` (`src/lib/ai-transcribe-route.test.ts`, `src/lib/ai-transcribe-route.integration.test.ts:183-407`). Integracja ze stubowanym globalnym `fetch` asertuje wysłanie do Groq pól `model`, `language === "pl"`, `response_format === "json"` i pliku (`src/lib/ai-transcribe-route.integration.test.ts:196-203`).
- **Klient Groq**: URL, metoda, bearer, `language: "pl"`, `response_format: "json"`, nazwa/typ/treść pliku, przycięcie transkryptu oraz mapowanie błędów bez wycieku treści dostawcy (`src/lib/ai/groq.test.ts:91-214`).
- **Guardraile**: skanują `src/**/*.tsx` i pliki serwerowe pod importy serwerowe/`console`/PII (`src/lib/ai/guardrails.test.ts:223-263,310-318`, `src/lib/logging-static.test.ts:323-338`); `tests/e2e` nie jest objęte tymi skanami.
- **Smoke**: kroki AI sprawdzają ochronę i walidację `POST /api/ai/ask` i `POST /api/ai/transcribe` (brak nagrania → 400); w badanym skrypcie nie ma kroku interfejsu nagrywania (`scripts/smoke.mjs:218-227,351-374`, `README.md:308`).

### 3. Zachowanie przepływu głosu w kodzie (fakty do udowodnienia w przeglądarce)

- **Montaż i wykrywanie wsparcia**: `/` renderuje `AskPanel` z `client:load` tylko dla zalogowanego użytkownika (`src/pages/index.astro:54-80`). SSR zakłada wsparcie (`getServerRecorderSupport` zwraca `true`, `src/components/ai/AskPanel.tsx:84-86,147-151`), a po hydracji klient sprawdza `MediaRecorder`, `navigator.mediaDevices.getUserMedia` i wsparcie MIME (`:50-82`). Brak wsparcia wyłącza przycisk i pokazuje tekst `AI_MIC_UNSUPPORTED_MESSAGE` (`:713,737`); kliknięcie bez wsparcia ustawia ten sam komunikat jako `role="alert"` (`:467-479,751-755`). Odmowa/brak mikrofonu w `getUserMedia` (`NotAllowedError`/`NotFoundError`/`SecurityError`) → `AI_MIC_DENIED_MESSAGE`, inny błąd → `AI_TRANSCRIBE_FAILED_MESSAGE` (`:489-506`).
- **Nagrywanie i stan**: `startRecording` czyści błąd/status/retry, pobiera strumień `getUserMedia({ audio: true })`, tworzy `MediaRecorder` z wybranym MIME, zbiera chunki, a w `onstop` buduje `Blob`, zwalnia strumień i wywołuje transkrypcję (`src/components/ai/AskPanel.tsx:462-581`, `:532-547`). Fazy: `idle | recording | transcribing | asking` (`src/lib/ai/ask-panel-state.ts:6`), fazy poza `idle` są „busy” (`:20-22`). Przycisk nagrywania ma `aria-pressed`; w trakcie nagrywania pokazuje „Zatrzymaj nagrywanie”, status `Słucham…` (`role="status"`) i licznik `mm:ss`, a w trakcie transkrypcji „Rozpoznaję mowę…” (`role="status"`) i jest wyłączony (`AskPanel.tsx:703-742`).
- **VAD/auto-stop**: `startSilenceDetection` czyta wyłącznie `globalThis.AudioContext` (brak `webkitAudioContext`), tworzy kontekst, wznawia gdy `state === "suspended"`, wymaga `state === "running"`, podłącza `MediaStreamSource` do `AnalyserNode` (`fftSize = 2048`), ustawia `silenceDetectionActive` i startuje `setInterval(..., 100)` (`AskPanel.tsx:279-339`). W każdym ticku, gdy `phaseRef` to `"recording"` i analizator istnieje, liczy RMS (`computeAudioRms`, `src/lib/ai/client.ts:38-48`) i:
  - próbka ≥ `0.02` → `hasSpeechRef = true`, zapis `lastVoiceAtRef = performance.now()`;
  - brak próbki ≥ 0.02 oraz `hasSpeechRef` i `now - lastVoiceAtRef >= 1800` → `stopRecording(false)`.
  Wniosek z tych warunków: cisza od startu (brak wcześniejszej próbki ≥ 0.02) nie zatrzymuje nagrania; stały sygnał ≥ 0.02 odświeża `lastVoiceAtRef` i nie zatrzymuje; auto-stop następuje dopiero po ciągłej ciszy po wcześniejszym wykryciu mowy. Gdy `AudioContext` jest niedostępny, gdy kontekst nie osiągnie `running` lub gdy inicjalizacja rzuci wyjątek, VAD kończy się cicho: nagrywanie trwa z ręcznym stopem i limitem 60 s, a podpowiedź `AI_RECORDING_SILENCE_HINT` nie renderuje się (bo wymaga `silenceDetectionActive`, `AskPanel.tsx:284-302,334-336,734-736`).
- **Limit 60 s**: efekt uruchamia `setInterval(1000)` tylko w fazie `recording`, zwiększa `elapsedRef`, aktualizuje licznik i przy `elapsedRef >= 60` woła `stopRecording(true)` (`AskPanel.tsx:380-397`). `stopRecording(true)` ustawia `statusMessage = AI_RECORDING_LIMIT_MESSAGE` („Nagrywanie zatrzymane po 60 sekundach.”), przechodzi w `transcribing`, woła `recorder.stop()`; `onstop` wysyła nagranie do transkrypcji (`:242-277,538-547`). Limit jest oparty na liczbie ticków, nie na zegarze ściennym; nie ma sprawdzenia 59 s. Po wyzwoleniu limitu w fazie transkrypcji mogą współistnieć dwa elementy `role="status"` („Rozpoznaję mowę…” i komunikat limitu — niezależne warunki renderu w `:738-750`).
- **Zwolnienie mikrofonu i cleanup**: `releaseStream` wywołuje `track.stop()` dla wszystkich ścieżek i czyści ref (`:206-216`); wywoływane m.in. w `onstop`, `onerror`, przy nieaktywnym recorderze i błędach startu (`:257-259,266-274,538-580`). Cleanup efektu (unmount) ustawia `mountedRef = false`, zatrzymuje VAD, anuluje `askAbortRef`/`transcribeAbortRef`, zeruje handlery recordera, zatrzymuje aktywny recorder, zatrzymuje ścieżki strumienia i czyści chunki (`:341-378`). `stopSilenceDetection` czyści interwał, zeruje analizator, zamyka `AudioContext` (ignorując odrzucenie) i resetuje flagi (`:218-240`); brak jawnego `source.disconnect()`/`analyser.disconnect()` (sprzątanie oparte na `context.close()`).
- **Brak auto-wysyłki**: `transcribeSucceededTransition` ustawia pole pytania, fazę `idle`, czyszczenie błędu/statusu/retry — bez uruchamiania ask (`src/lib/ai/ask-panel-state.ts:177-186`), po czym komponent tylko fokusuje textarea (`AskPanel.tsx:447-448`). `fetch("/api/ai/ask")` jest w `askQuestion`, wołanym z `handleSubmit` formularza (`:583-646`).
- **Retry**: `retryAudio` jest zachowane dla 429, statusów ≥ 500, niepoprawnego 200 i błędu sieci; dla 400/413 i błędu walidacji lokalnej jest czyszczone (`src/lib/ai/ask-panel-state.ts:142-175`, `AskPanel.tsx:399-405,449-455`). Retry audio wysyła zapisany `Blob` ponownie (bez nagrywania) i czyści błąd/status startu (`AskPanel.tsx:648-657`). Edycja pola czyści oba retry (`ask-panel-state.ts:36-38`).
- **Żądanie z przeglądarki**: pole `audio` + nazwa z `audioFilenameForMimeType(blob.type)`, nagłówek `Accept: application/json` (`AskPanel.tsx:412-420`); E2E route-handlery nie sprawdzają body ani nagłówków.

### 4. Braki testowe względem ryzyka #7 (do pokrycia w planie, bez duplikowania istniejących)

1. **VAD/auto-stop po ciszy**: brak testu, który po wykryciu mowy i ciszy ≥ 1.8 s potwierdza automatyczne zatrzymanie nagrywania i przejście do transkrypcji bez klikania „Zatrzymaj nagrywanie”. Brak też testu warunków brzegowych: cisza od startu nie stopuje, stały ton nie stopuje, podpowiedź ciszy widoczna tylko przy aktywnym VAD.
2. **Limit 60 s**: brak testu auto-stopu po 60 s, komunikatu `AI_RECORDING_LIMIT_MESSAGE` i tego, że nagranie po limicie trafia do transkrypcji (wymaga sterowania czasem/timerami).
3. **Zwolnienie mikrofonu i cleanup**: brak asercji `track.stop()`/`ended` na ścieżkach: ręczny stop, auto-stop VAD, limit 60 s, błąd recordera, wyjście z `/`/unmount; brak asercji wyczyszczenia interwału i zamknięcia `AudioContext`.
4. **Siła asercji retry i braku auto-wysyłki**: retry E2E liczy wywołania, ale nie sprawdza, że ponownie wysłano ten sam `Blob` bez nowego `getUserMedia`/nagrania; `askRequests === 0` jest sprawdzane natychmiast, bez okresu obserwacji na opóźnione żądanie.
5. **Ścieżki wsparcia mikrofonu**: brak testu braku `MediaRecorder`/`getUserMedia`/MIME (przycisk wyłączony, komunikat) i odmowy `getUserMedia` (polski alert, brak zawieszonego stanu). Obecne E2E mają automatyczną zgodę (`--use-fake-ui-for-media-stream`).
6. **Payload żądania z komponentu**: brak weryfikacji w przeglądarce, że nagranie jest wysyłane jako multipart pole `audio` z niepustym `Blob` i nazwą z MIME (serwer jest pokryty osobnymi testami route/Groq).
7. **Inne kody STT w przeglądarce**: E2E pokrywa 502 → retry → 200; brak scenariuszy 429/504/400-too-long/413 w DOM (mapowanie statusów i czysty stan są pokryte w unitach).
8. **Ręczna checklista ≥9/10**: brak zapisanego artefaktu wyniku (10 zdań × ocena), brak cyklicznego mechanizmu odnotowania kolejnych przebiegów; checklista zawiera też wymóg drugiej przeglądarki (Chromium + inna), a konfiguracja Playwright ma tylko projekt `chromium` (`playwright.config.ts:25-32`, `README.md:317`).
9. **Cross-browser/VAD fallback**: brak testu ani konfiguracji innej przeglądarki; zachowanie `AudioContext` zależy od przeglądarki, a kod obsługuje tylko standardowe `globalThis.AudioContext` i cichy fallback do ręcznego stopu/60 s.

### 5. Zakwestionowane założenia (dowody z kodu i testów)

- **„Parametr języka polskiego gwarantuje ≥9/10”**: testy dowodzą wyłącznie wysłania `language: "pl"` do Groq (`src/lib/ai/groq.test.ts:114`, `src/lib/ai-transcribe-route.integration.test.ts:198`). Wymóg ≥9/10 jest kryterium produktowym (`context/foundation/prd.md:103`), a jego pomiar pozostaje w ręcznej checkliście (`README.md:317`, `context/foundation/test-plan.md:60,176`).
- **„Mock Groq dowodzi jakości transkrypcji”**: w E2E transkrypt jest stałym stringiem stubu (`tests/e2e/seed.spec.ts:12-18,32-33`); test potwierdza propagację do pola i brak auto-wysyłki, nie rozpoznawanie mowy.
- **„VAD działa w każdej przeglądarce”**: w badanym kodzie VAD działa tylko gdy `globalThis.AudioContext` istnieje, kontekst osiągnie `running` i próbki przekroczą próg; inaczej jest cichy fallback do ręcznego stopu/60 s (`AskPanel.tsx:279-339`). Konfiguracja E2E ma jeden projekt `chromium` (`playwright.config.ts:27-32`), a ręczna checklista wymaga drugiej przeglądarki (`README.md:317`). Wcześniejszy review odnotował brak testu na prawdziwym Safari (`context/archive/2026-12-16-grounded-service-history-search/reviews/impl-review-followup.md:44-46`).
- **„Transkrypcja może wysłać się sama”**: w kodzie nie ma ścieżki auto-submit po sukcesie transkrypcji (`src/lib/ai/ask-panel-state.ts:177-186`, `AskPanel.tsx:447-448,643-646`), a E2E sprawdza `askRequests === 0` (`seed.spec.ts:36`, `voice-transcription-error-retry.spec.ts:66`) — przy czym asercja jest natychmiastowa, więc plan powinien rozważyć mocniejsze potwierdzenie braku opóźnionego wysłania.

### 6. Ręczna pętla akceptacji ≥9/10 — stan obecny

- `README.md:312-319` definiuje ręczną ewaluację: realne `GEMINI_API_KEY`/`GROQ_API_KEY`, `npm run dev`, `/` po zalogowaniu; 10 konkretnych polskich pytań (`README.md:317`), kryterium ≥9/10 („treść pozwala użyć pytania”), transkrypt w polu bez auto-wysyłki, licznik/auto-stop 60 s, zwolnienie mikrofonu po wyjściu ze strony, działanie w Chromium i co najmniej jednej innej przeglądarce lub jasny komunikat o braku wsparcia.
- Brak w przeszukanych źródłach repozytorium artefaktu z wynikiem tej oceny dla STT. Jedyny znaleziony podobny artefakt to ręczna ocena narracji AI z Phase 2 (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/manual-ai-evaluation.md:1-20`, 3/3 odpowiedzi), dodana po uwadze review F1 (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/reviews/impl-review.md:24-32`).
- Historyczny plan S-04 miał w checkliście ten sam zestaw 10 pytań i kryterium ≥9/10 (`context/archive/2026-12-16-grounded-service-history-search/plan.md:632`) oraz odhaczone kroki 5.7/5.9 (`plan.md:729-731`); wpis jest ogólny i nie zawiera pojedynczych wyników ani daty przebiegu.

### 7. CI, skrypty i cookbook (stan i podział faz)

- `.github/workflows/ci.yml` ma joby `ci` (`:10-36`), `smoke` (`:38-75`) i `deploy` (`:77-156`); w żadnym nie ma `npx playwright test` ani instalacji przeglądarek. Job `smoke` buduje `.env`/`.dev.vars` i uruchamia `db:test`, smoke i `test:http` (`:46-73`), bez `E2E_USERNAME`/`E2E_PASSWORD`.
- `package.json:5-20` wymienia skrypty bez e2e; jedyna zależność Playwright to `devDependencies["@playwright/test"]` (`package.json:46`). `context/foundation/test-stack.md:7-17` dokumentuje ręczne komendy `npx playwright test` i konfigurację.
- `context/foundation/test-plan.md:73` umieszcza „Quality-gates wiring & cookbook” w Phase 4, a tabela bramek wymaga „browser voice-input flow” w CI on PR „required after §3 Phase 3” i ręcznej checklisty ≥9/10 „manual before release” (`test-plan.md:122-123`). §6.3 cookbook jest `TBD — see §3 Phase 3` (`test-plan.md:149`), a §4 wciąż mówi „e2e / browser | none yet” (`test-plan.md:97`) mimo istniejących `playwright.config.ts` i plików `tests/e2e/*.spec.ts`.

### 8. Możliwości narzędziowe istotne dla przyszłego planu

- Zainstalowane typy Playwright 1.66.0 eksportują `page.clock` (`Clock.install` mockuje `Date`, `setTimeout`, `setInterval`, `requestAnimationFrame` i `performance`; dostępne `runFor`, `fastForward`, `pauseAt`, `resume` — `node_modules/playwright-core/types/types.d.ts`, lokalne typy pakietu, nie śledzone w git). To potencjalny mechanizm sterowania timerem 60 s i `performance.now()` w VAD; zachowanie realnego `MediaRecorder`/fake device pod fake clock wymaga weryfikacji w implementacji.
- Obecne E2E opierają się na flagach Chrome `--use-fake-ui-for-media-stream` i `--use-fake-device-for-media-stream` (`tests/e2e/seed.spec.ts:5-9`); w kodzie nie ma hooków testowych ani abstrakcji zegara w `AskPanel`. Symulacja mowy/ciszy (np. plik audio dla fake capture albo instrumentacja `AudioContext`/`AnalyserNode` przez `addInitScript`) jest otwartym wyborem planu.
- Hydracja wyspy jest wykrywana przez brak `astro-island[ssr]` (`tests/e2e/seed.spec.ts:24-26`, `tests/e2e/voice-transcription-error-retry.spec.ts:40-42`); etykiety i komunikaty w specach są zaszyte literałami (np. `voice-transcription-error-retry.spec.ts:6-7,54-56`), mimo że istnieją w `src/lib/ai/messages.ts:26,42-44`.

## Code References

- `src/components/ai/AskPanel.tsx:206-240` — `releaseStream` i `stopSilenceDetection` (czyszczenie VAD, zamykanie `AudioContext`).
- `src/components/ai/AskPanel.tsx:242-277` — `stopRecording`: komunikat limitu 60 s, przejście w `transcribing`, `recorder.stop()`, obsługa błędów.
- `src/components/ai/AskPanel.tsx:279-339` — `startSilenceDetection`: `AudioContext`/`resume`/`state`, `AnalyserNode`, interwał 100 ms, próg 0.02, okno ciszy 1800 ms.
- `src/components/ai/AskPanel.tsx:341-378` — cleanup unmount: anulowanie fetchów, zatrzymanie recordera i ścieżek.
- `src/components/ai/AskPanel.tsx:380-397` — timer `setInterval(1000)` i auto-stop przy 60 s.
- `src/components/ai/AskPanel.tsx:399-460` — walidacja audio, `fetch("/api/ai/transcribe")` z FormData, obsługa błędów/redirectu/abortu.
- `src/components/ai/AskPanel.tsx:462-581` — `startRecording`, `getUserMedia`, mapowanie błędów mikrofonu, `MediaRecorder`, `onstop`/`onerror`, start VAD.
- `src/components/ai/AskPanel.tsx:583-661` — `askQuestion`, `handleSubmit`, `handleRetry` (audio przed pytaniem).
- `src/components/ai/AskPanel.tsx:666-790` — render: formularz, przyciski/statusy (`role="status"`), hint VAD, błędy (`role="alert"`), retry.
- `src/lib/ai/ask-panel-state.ts:142-190` — `resolveTranscribeHttpResult` (`preserveAudio`) i przejścia transkrypcji.
- `src/lib/ai/config.ts:5-9` — stałe `AI_AUDIO_MAX_SECONDS = 60`, `AI_AUDIO_SILENCE_MS = 1800`, `AI_AUDIO_SILENCE_THRESHOLD = 0.02`, `AI_AUDIO_VAD_INTERVAL_MS = 100`.
- `src/lib/ai/client.ts:13-48` — wybór MIME, nazwa pliku, format czasu, RMS.
- `src/lib/ai/messages.ts:22-44` — komunikaty audio/STT/mikrofonu/limitu/ciszy.
- `src/lib/ai/validation.ts:178-208` — walidacja MIME/rozmiaru nagrania i limitów body.
- `src/pages/api/ai/transcribe.ts:68-161` — trasa transcribe: auth, walidacja, timeout 25 s, mapowanie błędów, `{ text }`.
- `tests/e2e/seed.spec.ts:5-38` — happy path z fake mic i stubem transcribe/ask.
- `tests/e2e/voice-transcription-error-retry.spec.ts:9-68` — 502 + alert + retry + brak auto-wysyłki.
- `tests/e2e/auth.setup.ts:5-29` — logowanie `E2E_USERNAME`/`E2E_PASSWORD` i zapis `storageState`.
- `playwright.config.ts:13-42` — konfiguracja, projekt `chromium`, `webServer`.
- `src/lib/ai/ask-panel-state.test.ts:215-470` — testy czystego stanu transkrypcji/retry.
- `src/lib/ai/client.test.ts:10-69`, `src/lib/ai/validation.test.ts:76-275` — pomocniki, komunikaty, walidacja.
- `src/lib/ai/groq.test.ts:91-214`, `src/lib/ai-transcribe-route.integration.test.ts:183-407` — kontrakt Groq (`language: "pl"`) i trasy.
- `.github/workflows/ci.yml:10-75`, `package.json:5-20,46` — brak kroku/skryptu E2E.
- `README.md:308-319` — smoke vs ręczna checklista ≥9/10 i wymóg drugiej przeglądarki.
- `context/foundation/test-plan.md:60,72-73,97,122-123,149,175-176` — wymagania i status Phase 3/4.

## Architecture Insights

- **Podział stan czysty vs efekty przeglądarki**: Phase 2 wydzieliła przejścia `AskPanel` do `src/lib/ai/ask-panel-state.ts` (testowalne w Vitest bez DOM). Cała logika `MediaRecorder`/`AudioContext`/timerów/`getUserMedia` pozostała w komponencie (`AskPanel.tsx:206-581`), bez wstrzykiwania zależności i bez hooków testowych.
- **Granica stubowania w E2E**: oba specy stubują wyłącznie `POST /api/ai/transcribe` i `/api/ai/ask` przez `page.route`, dzięki czemu nie potrzebują live Groq ani Gemini; to wzorzec spójny z zasadą „bez live providerów w CI” (`test-plan.md:176`).
- **Warunki sukcesu zależą od czasu i mediów**: VAD używa `performance.now()` + `setInterval(100)`, limit używa `setInterval(1000)`, a `MediaRecorder` realnie nagrywa strumień z fake device; deterministyczny test wymaga kontroli czasu i/lub instrumentacji `AudioContext`/fake audio, co obecne specy nie robią.
- **Pułapka asercji UI**: po limicie 60 s renderują się jednocześnie dwa `role="status"` (`AskPanel.tsx:738-750`); selektory oparte na samym `role=status` mogą być niejednoznaczne.
- **Spójność komunikatów**: stałe komunikatów są w `src/lib/ai/messages.ts`, ale specy E2E powielają ich literały; import czystego modułu `@/lib/ai/messages` w specach jest możliwy na poziomie typu (moduł jest client-safe), ale obecnie nie jest używany.

## Historical Context (from prior changes)

- **S-04 (grounded service history search)** ustaliło przepływ: `MediaRecorder`, auto-stop po 1,8 s ciszy (VAD Web Audio API), limit 60 s, `AI_AUDIO_MAX_BYTES = 5 MB`, transkrypt w polu bez auto-wysyłki, VAD jako fallback ręczny/60 s gdy niedostępny (`context/archive/2026-12-16-grounded-service-history-search/plan.md:19,62,641`). Review doprecyzował, że 60 s jest limitem klienta, a serwer waliduje MIME/5 MB (`reviews/impl-review.md:62-70`), oraz wymusił `AudioContext.resume()`/sprawdzenie `state`, śledzenie `silenceDetectionActive` i przypisanie kontekstu przed błędami inicjalizacji (`reviews/impl-review-followup.md:34-56`). Follow-up odnotował, że Safari nie było testowane realnie (`:44-46`) — w aktualnym `AskPanel.tsx:292-302` poprawka `resume()`/`state` jest obecna.
- **Phase 2 (AI/STT guardrails)** świadomie odłożyła testy DOM/komponentowe `AskPanel`, przepływ głosu i VAD do Phase 3 (`context/archive/2026-12-17-testing-ai-stt-pii-guardrails/plan-brief.md:42`; `research.md:101-103,141`), zamiast tego dodając czysty stan `ask-panel-state` i route integration. Wymusiła też zapisany artefakt ręcznej oceny AI po uwadze review F1 (`reviews/impl-review.md:24-32`, `manual-ai-evaluation.md:1-20`) — precedens dla zamknięcia ręcznej checklisty STT.
- **Playwright setup** przyszedł po zamknięciu Phase 2: commity `6ccf0bf` („chore: set up Playwright E2E”) i `0fea3dd` („test: voice-input STT error retry e2e”, bieżący HEAD) po commicie `1ac9a7c` zamykającym Phase 2. `context/foundation/test-stack.md:7-17` opisuje ten stan; `test-plan.md:97` nie został zaktualizowany.

## Related Research

- `context/archive/2026-12-17-testing-ai-stt-pii-guardrails/research.md` — ustalenia Phase 2 dla błędów providerów, logów, braku auto-retry i ówczesnego braku testu zachowania pytania/ponowienia w `AskPanel`.
- `context/archive/2026-12-17-testing-cross-account-data-integrity/research.md` — Phase 1; brak powiązania z ryzykiem #7 poza ogólnym podziałem warstw testów.
- `context/archive/2026-12-16-grounded-service-history-search/plan.md` / `reviews/impl-review-followup.md` — decyzje i znane ograniczenia przepływu głosu.

## Open Questions

- **Zakres Phase 3 vs Phase 4**: `test-plan.md:73` przypisuje wpięcie nowych zestawów w CI i cookbook do Phase 4, ale `test-plan.md:122-123` umieszcza bramkę „browser voice-input flow” jako wymaganą po Phase 3. Plan musi zdecydować, czy Phase 3 tylko dodaje specy + ręczny artefakt (a CI/cookbook zostawia Phase 4), czy od razu dopina skrypt/CI.
- **Sposób deterministycznego testowania VAD i 60 s**: wybór między Playwright `page.clock` + instrumentacją `AudioContext`/`AnalyserNode` przez `addInitScript`, plikiem audio dla fake capture, czy wydzieleniem czystej logiki VAD do modułu testowalnego jednostkowo (bez zmiany zachowania). Wymaga weryfikacji, jak fake media zachowuje się pod fake clock.
- **Zakres ścieżek wsparcia**: czy Phase 3 ma objąć testy braku `MediaRecorder`/odmowy `getUserMedia`/fallbacku VAD, czy ograniczyć się do głównego przepływu i ręcznej drugiej przeglądarki; ryzyko #7 wymienia „VAD działa w każdej przeglądarce” jako must-challenge.
- **Artefakt ręcznej oceny ≥9/10**: format, lokalizacja (folder zmiany, np. `manual-stt-evaluation.md` na wzór `manual-ai-evaluation.md`), kto i kiedy wypełnia 10 zdań oraz czy kolejne przebiegi mają być dopisywane.
- **Aktualizacja dokumentacji**: czy w Phase 3 poprawić nieaktualny wiersz `test-plan.md:97` („e2e / browser | none yet”) oraz §6.3 (`test-plan.md:149`), czy pozostawić to Phase 4.
