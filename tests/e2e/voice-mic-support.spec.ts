// risk: test-plan.md #7 — Polish voice-input flow: microphone support and fallback paths
// facet: unsupported recorder, denied microphone, missing AudioContext fallback
// seed: tests/e2e/seed.spec.ts
import { test, expect, type Page } from "@playwright/test";
import {
  AI_MIC_DENIED_MESSAGE,
  AI_MIC_UNSUPPORTED_MESSAGE,
  AI_RECORDING_SILENCE_HINT,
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

const UNUSED_TRANSCRIPT = "Nagranie nie powinno zostać wysłane.";

test.use(fakeMediaLaunchOptions);

async function openFallbackPanel(page: Page, transcript: string): Promise<VoiceRoutesHandle> {
  // Stub the STT endpoint (external provider boundary) so the test stays deterministic.
  const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: transcript } } });
  await installVoiceSpies(page, { mode: "no-audio-context" });
  await installVoiceClock(page);

  await page.goto("/");
  await waitForAskPanelHydration(page);
  // Pause at a time slightly ahead of the fake clock after hydration so only advanceVoiceClock moves time.
  const pausedAt = await page.evaluate(() => Date.now() + 1_000);
  await page.clock.pauseAt(pausedAt);

  return routes;
}

test.describe("Risk #7 — Polish voice-input flow", () => {
  test("unsupported recorder disables the record button", async ({ page }) => {
    const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: UNUSED_TRANSCRIPT } } });
    await installVoiceSpies(page, { mode: "no-audio-context", mediaRecorderUnsupported: true });

    await page.goto("/");
    await waitForAskPanelHydration(page);

    await expect(page.getByRole("button", { name: VOICE_LABELS.recordButton })).toBeDisabled();
    await expect(page.getByText(AI_MIC_UNSUPPORTED_MESSAGE, { exact: true })).toBeVisible();
    expect(routes.transcribeCalls).toBe(0);
    expect(routes.askCalls).toBe(0);
    const spies = await readVoiceSpies(page);
    expect(spies.mediaRecorderIsTypeSupportedCalls).toBeGreaterThan(0);
  });

  test("denied microphone shows a Polish alert and returns to idle", async ({ page }) => {
    const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: UNUSED_TRANSCRIPT } } });
    await installVoiceSpies(page, { mode: "no-audio-context", getUserMediaErrorName: "NotAllowedError" });

    await page.goto("/");
    await waitForAskPanelHydration(page);

    await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();

    await expect(page.getByRole("alert")).toHaveText(AI_MIC_DENIED_MESSAGE);
    await expect(page.getByText(VOICE_LABELS.listeningStatus, { exact: true })).toBeHidden();
    await expect(page.getByRole("button", { name: VOICE_LABELS.recordButton })).toBeEnabled();
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeHidden();
    expect(routes.transcribeCalls).toBe(0);
    expect(routes.askCalls).toBe(0);
    const spies = await readVoiceSpies(page);
    expect(spies.getUserMediaCalls).toBe(1);
  });

  test("missing AudioContext falls back to manual stop and limit", async ({ page }) => {
    const transcript = `Fallback bez AudioContext: wymiana oleju ${Date.now()}`;
    const routes = await openFallbackPanel(page, transcript);

    await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
    await expect(page.getByText(AI_RECORDING_SILENCE_HINT, { exact: true })).toBeHidden();

    // Without AudioContext the VAD never starts: no hint and no auto-stop after the silence window.
    await advanceVoiceClock(page, 3_000);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeVisible();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
    await expect(page.getByText(AI_RECORDING_SILENCE_HINT, { exact: true })).toBeHidden();
    expect(routes.transcribeCalls).toBe(0);

    await page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton }).click();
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
