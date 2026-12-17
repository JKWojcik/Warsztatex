// risk: test-plan.md #7 — Polish voice-input flow: VAD auto-stop after silence and its negative conditions
// facet: VAD auto-stop (speech → silence), silence from start, constant tone, silence hint, mic release
// seed: tests/e2e/seed.spec.ts
import { test, expect, type Page } from "@playwright/test";
import { AI_AUDIO_SILENCE_MS, AI_AUDIO_SILENCE_THRESHOLD, AI_AUDIO_VAD_INTERVAL_MS } from "../../src/lib/ai/config";
import {
  AI_RECORDING_SILENCE_HINT,
  VOICE_LABELS,
  advanceVoiceClock,
  fakeMediaLaunchOptions,
  installVoiceClock,
  installVoiceSpies,
  readVoiceSpies,
  setVoiceAudioLevel,
  stubVoiceRoutes,
  waitForAskPanelHydration,
  type VoiceRoutesHandle,
  type VoiceSpiesSnapshot,
} from "./support/voice";

const SPEECH_LEVEL = AI_AUDIO_SILENCE_THRESHOLD + 0.2;
const SILENCE_LEVEL = 0;
const SILENCE_WINDOW_BELOW_MS = AI_AUDIO_SILENCE_MS - AI_AUDIO_VAD_INTERVAL_MS;
const SILENCE_FROM_START_ADVANCE_MS = 2500;
const CONSTANT_TONE_ADVANCE_MS = 3000;

test.use(fakeMediaLaunchOptions);

async function openVoicePanel(page: Page, transcript: string): Promise<VoiceRoutesHandle> {
  // Stub the STT endpoint (external provider boundary) so the test stays deterministic.
  const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: transcript } } });
  await installVoiceSpies(page, { mode: "vad-running" });
  await installVoiceClock(page);

  await page.goto("/");
  await waitForAskPanelHydration(page);
  // Pause at a time slightly ahead of the fake clock after hydration so only advanceVoiceClock moves time.
  const pausedAt = await page.evaluate(() => Date.now() + 1_000);
  await page.clock.pauseAt(pausedAt);

  return routes;
}

async function startRecording(page: Page): Promise<void> {
  await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();
  await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
  await expect(page.getByText(AI_RECORDING_SILENCE_HINT, { exact: true })).toBeVisible();
}

async function stopRecordingManually(page: Page, routes: VoiceRoutesHandle, transcript: string): Promise<void> {
  await page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton }).click();
  await expect(page.getByRole("textbox", { name: VOICE_LABELS.questionField })).toHaveValue(transcript);
  await expect(page.getByRole("button", { name: VOICE_LABELS.recordButton })).toBeEnabled();
  await expect(page.getByRole("heading", { name: VOICE_LABELS.answerHeading })).toBeHidden();
  expect(routes.transcribeCalls).toBe(1);
  expect(routes.askCalls).toBe(0);
  expectAudioContextClosed(await readVoiceSpies(page));
}

function expectAudioContextClosed(spies: VoiceSpiesSnapshot): void {
  expect(spies.audioContext.created).toBeGreaterThan(0);
  expect(spies.audioContext.closed).toBe(spies.audioContext.created);
  expect(spies.audioContext.state).toBe("closed");
}

test.describe("Risk #7 — Polish voice-input flow", () => {
  test("speech followed by silence auto-stops and transcribes", async ({ page }) => {
    const transcript = `Auto-stop po ciszy: wymiana oleju ${Date.now()}`;
    const routes = await openVoicePanel(page, transcript);

    await setVoiceAudioLevel(page, SPEECH_LEVEL);
    await startRecording(page);

    // Detect speech on at least one VAD tick, then switch to silence.
    await advanceVoiceClock(page, AI_AUDIO_VAD_INTERVAL_MS);
    await setVoiceAudioLevel(page, SILENCE_LEVEL);

    // Below the 1.8 s silence window the recording is still running and nothing is sent.
    await advanceVoiceClock(page, SILENCE_WINDOW_BELOW_MS);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeVisible();
    expect(routes.transcribeCalls).toBe(0);

    // Crossing the 1.8 s silence window auto-stops without clicking and transcribes.
    await advanceVoiceClock(page, AI_AUDIO_VAD_INTERVAL_MS * 2);
    const questionField = page.getByRole("textbox", { name: VOICE_LABELS.questionField });
    await expect(questionField).toHaveValue(transcript);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeHidden();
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
    expectAudioContextClosed(spies);
  });

  test("silence from the start does not auto-stop", async ({ page }) => {
    const transcript = `Cisza od startu: filtr powietrza ${Date.now()}`;
    const routes = await openVoicePanel(page, transcript);

    await setVoiceAudioLevel(page, SILENCE_LEVEL);
    await startRecording(page);

    await advanceVoiceClock(page, SILENCE_FROM_START_ADVANCE_MS);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeVisible();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
    expect(routes.transcribeCalls).toBe(0);

    await stopRecordingManually(page, routes, transcript);
  });

  test("constant tone does not auto-stop", async ({ page }) => {
    const transcript = `Stały ton: klocki hamulcowe ${Date.now()}`;
    const routes = await openVoicePanel(page, transcript);

    await setVoiceAudioLevel(page, SPEECH_LEVEL);
    await startRecording(page);

    await advanceVoiceClock(page, CONSTANT_TONE_ADVANCE_MS);
    await expect(page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton })).toBeVisible();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
    expect(routes.transcribeCalls).toBe(0);

    await stopRecordingManually(page, routes, transcript);
  });
});
