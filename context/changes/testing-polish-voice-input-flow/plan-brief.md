# Polish Voice-Input Flow & Acceptance Loop — Plan Brief

> Full plan: `context/changes/testing-polish-voice-input-flow/plan.md`
> Research: `context/changes/testing-polish-voice-input-flow/research.md`

## What & Why

Phase 3 test-planu ma udowodnić w przeglądarce, że polskie pytanie głosowe działa jak wymaga ryzyko #7: auto-stop po ciszy (VAD), limit 60 s, zwolnienie mikrofonu, transkrypt w polu bez auto-wysyłki i polski alert z ponowieniem po błędzie STT. Jednocześnie trzeba zamknąć ręczną checklistę ≥9/10 zapisanym wynikiem, bez duplicate'owania istniejących testów i bez live providerów w testach.

## Starting Point

Playwright 1.66 jest skonfigurowany (auth setup `tests/e2e/auth.setup.ts`, jeden projekt Chromium, `webServer` build+preview). Istnieją `tests/e2e/seed.spec.ts` (happy path z ręcznym stopem, transkrypt w polu, `askRequests === 0`) oraz `tests/e2e/voice-transcription-error-retry.spec.ts` (502 → alert → retry → transkrypt), ale brak testów VAD, limitu 60 s, zwolnienia mikrofonu, payloadu, ścieżek wsparcia/odmowy mikrofonu i zapisanego artefaktu ręcznej oceny. Playwright nie jest wpięty w CI; test-plan przypisuje wpięcie bramek do Phase 4.

## Desired End State

Istnieje wspólny helper E2E i wzmocnione istniejące specy, nowe deterministyczne specy pokrywają VAD/auto-stop (z warunkami negatywnymi), limit 60 s i ścieżki wsparcia mikrofonu, a `manual-stt-evaluation.md` w folderze zmiany zawiera 10 zdań, tabelę wyników i potwierdzony przez człowieka wynik ≥9/10. Cały lokalny `npx playwright test` oraz istniejące bramki przechodzą bez zmian produkcji i CI.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Zakres Phase 3 | Testy Playwright + ręczny artefakt; bez skryptu npm, CI, cookbooka i §4 (Phase 4) | Zgodne z podziałem faz w `test-plan.md:73` i ogranicza zmianę do ryzyka #7. | Plan |
| Strategia VAD/60 s | Instrumentacja `AudioContext`/`AnalyserNode` przez `addInitScript` + `page.clock` | Daje deterministyczne scenariusze bez zmian w `AskPanel` i bez realnego czekania 60 s. | Plan |
| Warunki VAD | Pozytywny auto-stop + cisza od startu, stały ton, hint tylko przy aktywnym VAD | Warunkowość VAD jest istotą ryzyka #7; dodatkowe kody HTTP są już pokryte w unitach. | Plan |
| Ścieżki wsparcia | Brak wsparcia nagrywania, odmowa `getUserMedia`, fallback bez `AudioContext` | Kwestionuje „VAD działa w każdej przeglądarce” i pokrywa udokumentowane gałęzie `AskPanel`. | Research + Plan |
| Organizacja testów | Wspólny helper w `tests/e2e/support/` + wzmocnienie istniejących speców | Usuwa duplikację i domyka słabe asercje retry/payloadu/auto-send. | Plan |
| Ręczna checklista ≥9/10 | `context/changes/testing-polish-voice-input-flow/manual-stt-evaluation.md` | Zgodne z precedensem `manual-ai-evaluation.md` z Phase 2 i archiwizowane ze zmianą. | Plan |
| Zwolnienie mikrofonu | Asercje po stopie ręcznym, VAD i limicie 60 s; wyjście ze strony tylko ręcznie | Aplikacja to MPA bez `ClientRouter`, więc unmount React nie jest osiągalny w Playwright. | Research + Plan |
| Provider i jakość | Stub endpointu STT w testach; ≥9/10 wyłącznie w ręcznej ocenie | Mock nie dowodzi jakości rozpoznawania, a live Groq jest wykluczony z CI. | Research |
| Druga przeglądarka | Poza Playwright — sprawdzana ręcznie | Konfiguracja ma tylko projekt Chromium; wymóg drugiej przeglądarki jest w `README.md:317`. | Research |

## Scope

**In scope:** helper E2E, wzmocnienie `seed.spec.ts` i `voice-transcription-error-retry.spec.ts`, nowe specy VAD/60 s/wsparcia mikrofonu, artefakt ręcznej oceny ≥9/10, pełna lokalna weryfikacja.

**Out of scope:** skrypt npm i CI (`ci.yml`), cookbook §6.3 i `test-plan.md` §4, zmiany w `AskPanel`/`src/lib/ai/*`, dodatkowe kody HTTP w przeglądarce, projekty Firefox/WebKit, live providerzy, snapshoty UI, serwerowy limit 60 s, `Retry-After`, automatyczny test wyjścia ze strony.

## Architecture / Approach

Testy pozostają na warstwie przeglądarki: `page.route` stubuje `**/api/ai/transcribe` i `**/api/ai/ask`, Chromium używa fake media device, a `addInitScript` instaluje sterowany `AudioContext`/`AnalyserNode` i spy na `getUserMedia`/`track.stop`. `page.clock` steruje interwałem VAD 100 ms, timerem 60 s i `performance.now()`. Istniejące testy manualnego stopu i retry dostają tryb bez `AudioContext`, aby wyeliminować przypadkowy VAD od fake device.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Wspólny helper E2E i wzmocnienie istniejących speców | `tests/e2e/support/voice.ts` + payload, identyczny Blob retry, okno braku auto-send, mic release po manual stopie | Zmiana istniejących speców musi zachować dotychczasowe scenariusze |
| 2. VAD i auto-stop po ciszy | Pozytywny auto-stop po 1,8 s ciszy, negatywne warunki (cisza od startu, stały ton), hint, mic release | Fake `AudioContext`/`page.clock` muszą wiernie odwzorować odczyt próbek i timing |
| 3. Limit 60 s i ścieżki wsparcia mikrofonu | 60 s auto-stop z komunikatem i transkrypcją; unsupported, denied, fallback bez `AudioContext` | Dwa `role="status"` po limicie i asynchroniczny `onstop` po `runFor` |
| 4. Ręczny artefakt ≥9/10 i domknięcie | `manual-stt-evaluation.md` + pełny przebieg E2E, lint, test, check | Ręczny wynik wymaga człowieka z realnym kluczem Groq i drugą przeglądarką |

**Prerequisites:** lokalny Supabase i konto E2E (`E2E_USERNAME`/`E2E_PASSWORD` w `.env`), zainstalowane przeglądarki Playwright (Chromium), env dla build/preview (`GEMINI_API_KEY`/`GROQ_API_KEY` mogą być placeholderami w testach), a do fazy 4 realne klucze Groq/Gemini i mikrofon.

**Estimated effort:** ~1–2 sesje robocze; główny koszt to stabilny mock Web Audio/`page.clock` i ręczne 10 nagrań w fazie 4.

## Open Risks & Assumptions

- `page.clock` i prawdziwy `MediaRecorder` działają na dwóch zegarach: timer VAD/60 s jest wirtualny, a zdarzenia `dataavailable`/`onstop` realne — testy muszą czekać na stan UI przez `expect`, nie zakładać natychmiastowych liczników.
- Kształt fake `AudioContext` musi dokładnie odpowiadać wywołaniom w `AskPanel.tsx:304-321` (`fftSize`, `getFloatTimeDomainData`, `state === "running"`), inaczej testy VAD mogą być fałszywie zielone lub czerwone.
- Pełne wyjście ze strony nie wywołuje cleanupu React w tej MPA; jeśli pojawi się `ClientRouter`, trzeba rozważyć automatyczny test unmountu.
- Ręczny przebieg ≥9/10 zależy od jakości Groq, mikrofonu i przeglądarki użytkownika; wynik musi zostać uzupełniony przez człowieka, nie przez agenta.

## Success Criteria (Summary)

- Nowe i wzmocnione testy Playwright przechodzą lokalnie i dowodzą VAD/60 s/mic release/alertu z ponowieniem/braku auto-wysyłki bez live providerów.
- `manual-stt-evaluation.md` zawiera pełny wynik 10 polskich nagrań z oceną ≥9/10 i potwierdzeniem zachowania UI.
- Brak zmian w kodzie produkcji, CI i cookbooku; istniejące bramki (`lint`, `test`, `astro check`) pozostają zielone.
