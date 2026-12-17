---
change_id: testing-polish-voice-input-flow
title: Polish voice-input flow and acceptance loop
status: archived
created: 2026-12-17
updated: 2026-12-17
archived_at: 2026-12-17T23:55:02Z
---

## Notes

Otwórz folder zmiany dla rollout Phase 3 z context/foundation/test-plan.md: "Polish voice-input flow & acceptance loop".
Ryzyka: #7.
Typy testów: browser automation (Playwright), manual smoke.
Intencja odpowiedzi na ryzyko:
- #7: udowodnij, że polskie pytanie głosowe trafia do pola tekstowego bez automatycznego wysłania, cisza zatrzymuje nagrywanie (VAD), działa limit 60 s i zwolnienie mikrofonu, ≥9/10 ręcznych prób daje użyteczną transkrypcję, a błąd daje polski alert z zachowanym pytaniem i ponowieniem. Zakwestionuj „parametr języka polskiego gwarantuje ≥9/10", „mock Groq dowodzi jakości transkrypcji", „VAD działa w każdej przeglądarce", „transkrypcja może wysłać się sama". Unikaj live Groq w CI, asercji dokładnej transkrypcji, testu tylko walidacji bez interfejsu/VAD i snapshotu interfejsu zamiast zachowania.
Uwzględnij istniejące wejście: Playwright jest już skonfigurowany (playwright.config.ts, tests/e2e/auth.setup.ts, seed.spec.ts), a tests/e2e/voice-transcription-error-retry.spec.ts pokrywa awarię STT + retry; happy-path pokrywa seed.spec.ts; context/foundation/test-stack.md opisuje stos. Research ma zweryfikować te testy i wskazać brakujące aspekty (VAD/auto-stop, limit 60 s, zwolnienie mikrofonu, ręczna checklista ≥9/10), zamiast duplikować istniejące. Nie dodawaj live providerów w CI ani snapshotów UI.
Po utworzeniu folderu zasugeruj następne naturalne polecenie w procesie research → plan → implement.
