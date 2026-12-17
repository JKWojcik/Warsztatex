import { test, expect } from "@playwright/test";
import {
  VOICE_LABELS,
  fakeMediaLaunchOptions,
  installVoiceSpies,
  readMultipartPart,
  readVoiceSpies,
  stubVoiceRoutes,
  waitForAskPanelHydration,
} from "./support/voice";

// Risk #7 (context/foundation/test-plan.md): the Polish voice-input flow must put
// the transcription into the question field without auto-sending it.
test.use(fakeMediaLaunchOptions);

test("recorded question is transcribed into the question field without auto-sending", async ({ page }) => {
  const transcript = `Kiedy wymieniano olej w Toyocie Corolla ${Date.now()}`;

  // Stub the STT endpoint (external provider boundary) so the test stays deterministic.
  const routes = await stubVoiceRoutes(page, { transcribe: { json: { text: transcript } } });
  await installVoiceSpies(page, { mode: "no-audio-context" });

  await page.goto("/");
  // Wait for the React island to hydrate before clicking the record button.
  await waitForAskPanelHydration(page);

  await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();
  await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
  await page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton }).click();

  const questionField = page.getByRole("textbox", { name: VOICE_LABELS.questionField });
  await expect(questionField).toHaveValue(transcript);
  await expect(page.getByRole("button", { name: VOICE_LABELS.askButton })).toBeEnabled();
  await expect(page.getByRole("heading", { name: VOICE_LABELS.answerHeading })).toBeHidden();
  await expect(page.getByRole("button", { name: VOICE_LABELS.recordButton })).toBeEnabled();

  expect(routes.transcribeCalls).toBe(1);
  const transcribeRequest = routes.transcribeRequests[0];
  const transcribeBody = transcribeRequest.body;
  expect(transcribeBody).not.toBeNull();
  expect(transcribeRequest.headers["content-type"]).toContain("multipart/form-data");
  expect(transcribeRequest.headers.accept).toBe("application/json");
  expect(transcribeBody?.includes('name="audio"')).toBe(true);
  expect(transcribeBody?.includes('filename="recording.webm"')).toBe(true);
  const audioPart = readMultipartPart(transcribeBody, "audio");
  expect(audioPart).not.toBeNull();
  expect(audioPart?.filename).toBe("recording.webm");
  expect(audioPart?.data.length ?? 0).toBeGreaterThan(0);

  const afterStop = await readVoiceSpies(page);
  expect(afterStop.getUserMediaCalls).toBe(1);
  expect(afterStop.tracks.length).toBeGreaterThan(0);
  for (const track of afterStop.tracks) {
    expect(track.stopCalls).toBeGreaterThan(0);
    expect(track.readyState).toBe("ended");
  }

  await page.waitForTimeout(500);
  const afterObservation = await readVoiceSpies(page);
  expect(afterObservation.getUserMediaCalls).toBe(afterStop.getUserMediaCalls);
  expect(routes.askCalls).toBe(0);
  await expect(page.getByRole("heading", { name: VOICE_LABELS.answerHeading })).toBeHidden();
  // No data is created by this flow, so there is nothing to clean up.
});
