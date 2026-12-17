<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Polish Voice-Input Flow & Acceptance Loop — Phase 3 Implementation Plan

- **Plan**: context/changes/testing-polish-voice-input-flow/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-18
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Findings

### F1 — Fixed 1500 ms delay can race with transcription success in 60 s limit test

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/e2e/voice-recording-limit.spec.ts:24-26,33-37,66-70
- **Detail**: The route handler awaits a real `delay(1500)` so `AI_RECORDING_LIMIT_MESSAGE` and "Rozpoznaję mowę…" can be asserted before the stubbed transcription succeeds. `expect(transcribingStatus).toBeVisible()` depends on UI rendering inside that 1500 ms wall-time window; on a slow or loaded runner the stub can resolve first, `transcribeSucceededTransition` clears `statusMessage`, and the test flakes. It also adds 1.5 s to every run.
- **Fix**: Replace the 1500 ms `delay()` with a test-controlled deferred promise: the route handler awaits a gate promise, the test asserts both statuses while it is pending, then resolves the gate and waits for the transcript.
- **Decision**: FIXED — deferred promise gate applied in tests/e2e/voice-recording-limit.spec.ts; spec passes

### F2 — AudioContext cleanup spy is never asserted

- **Severity**: 🔎 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/e2e/support/voice.ts:98-103,289-317; tests/e2e/voice-vad-autostop.spec.ts:85-91
- **Detail**: The helper records `audioContext.created`, `closed`, `resumed` and terminal `state`, and the fake context updates them in `close()`, but no VAD/limit/fallback spec asserts the audio context was closed after stopping. The suite guards microphone track release (`track.stop()`, `readyState`) but would not catch a regression that leaves the Web Audio context open.
- **Fix**: Assert `audioContext.created > 0`, `audioContext.closed === audioContext.created` and `audioContext.state === "closed"` after manual/VAD/limit stops in the relevant specs.
- **Decision**: FIXED — AudioContext close assertions added to tests/e2e/voice-vad-autostop.spec.ts (auto-stop and manual-stop helper); VAD spec and full E2E suite pass
