// risk: test-plan.md #7 — Polish voice-input flow: the 60 s limit auto-stops recording, shows the Polish limit message and transcribes
// facet: 60 s recording limit (auto-stop, limit message, transcription, no auto-send, mic release)
// seed: tests/e2e/seed.spec.ts
import { test, expect, type Page } from "@playwright/test";
import { AI_AUDIO_MAX_SECONDS } from "../../src/lib/ai/config";
import {
  AI_RECORDING_LIMIT_MESSAGE,
  VOICE_LABELS,
  advanceVoiceClock,
  fakeMediaLaunchOptions,
  installVoiceClock,
  installVoiceSpies,
  readVoiceSpies,
  stubVoiceRoutes,
  waitForAskPanelHydration,
  type VoiceRoutesHandle,
} from "./support/voice";

const TRANSCRIBING_MESSAGE = "Rozpoznaję mowę…";
const TIMER_TICK_MS = 1000;
const BELOW_LIMIT_MS = (AI_AUDIO_MAX_SECONDS - 1) * TIMER_TICK_MS;
const PAST_LIMIT_MS = TIMER_TICK_MS + 500;

test.use(fakeMediaLaunchOptions);

interface LimitPanelHandle {
  routes: VoiceRoutesHandle;
  releaseTranscribe: () => void;
}

async function openLimitPanel(page: Page, transcript: string): Promise<LimitPanelHandle> {
  // Stub the STT endpoint (external provider boundary) so the test stays deterministic.
  const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: transcript } } });
  // Hold the transcribe response until the test releases the gate, so the limit and transcribing
  // statuses are observable before transcribeSucceededTransition clears the status message.
  let releaseTranscribe!: () => void;
  const transcribeGate = new Promise<void>((resolve) => {
    releaseTranscribe = resolve;
  });
  // Registered after the stub so Playwright runs it first and falls back to the stub afterwards.
  await page.route("**/api/ai/transcribe", async (route) => {
    await transcribeGate;
    await route.fallback();
  });
  await installVoiceSpies(page, { mode: "no-audio-context" });
  await installVoiceClock(page);

  await page.goto("/");
  await waitForAskPanelHydration(page);
  // Pause at a time slightly ahead of the fake clock after hydration so only advanceVoiceClock moves time.
  const pausedAt = await page.evaluate(() => Date.now() + 1_000);
  await page.clock.pauseAt(pausedAt);

  return { routes, releaseTranscribe };
}

test.describe("Risk #7 — Polish voice-input flow", () => {
  test("recording auto-stops at the 60 s limit and transcribes without auto-sending", async ({ page }) => {
    const transcript = `Limit 60 s: wymiana oleju ${Date.now()}`;
    const { routes, releaseTranscribe } = await openLimitPanel(page, transcript);

    await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);

    // One second below the limit the recording is still running and nothing is sent.
    await advanceVoiceClock(page, BELOW_LIMIT_MS);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeVisible();
    await expect(page.getByText(AI_RECORDING_LIMIT_MESSAGE, { exact: true })).toBeHidden();
    expect(routes.transcribeCalls).toBe(0);
    expect(routes.askCalls).toBe(0);

    // Crossing the 60 s tick auto-stops the recording and starts transcription with the limit message.
    await advanceVoiceClock(page, PAST_LIMIT_MS);
    const limitMessage = page.getByText(AI_RECORDING_LIMIT_MESSAGE, { exact: true });
    const transcribingStatus = page.getByText(TRANSCRIBING_MESSAGE, { exact: true });
    await expect(limitMessage).toBeVisible();
    await expect(transcribingStatus).toBeVisible();
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeHidden();

    releaseTranscribe();

    const questionField = page.getByRole("textbox", { name: VOICE_LABELS.questionField });
    await expect(questionField).toHaveValue(transcript);
    await expect(page.getByRole("button", { name: VOICE_LABELS.recordButton })).toBeEnabled();
    await expect(page.getByRole("heading", { name: VOICE_LABELS.answerHeading })).toBeHidden();
    expect(routes.transcribeCalls).toBe(1);
    expect(routes.askCalls).toBe(0);

    const spies = await readVoiceSpies(page);
    expect(spies.getUserMediaCalls).toBe(1);
    expect(spies.tracks.length).toBeGreaterThan(0);
    for (const track of spies.tracks) {
      expect(track.stopCalls).toBeGreaterThan(0);
      expect(track.readyState).toBe("ended");
    }
  });
});
