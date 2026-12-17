// risk: test-plan.md #7 — Polish voice-input flow: STT failure shows a Polish alert, keeps the typed question, and retries the recording
// facet: transcription error + retry (success path covered by seed.spec.ts)
// seed: tests/e2e/seed.spec.ts
import { test, expect } from "@playwright/test";
import {
  AI_RECORDING_LISTENING_MESSAGE,
  AI_TRANSCRIBE_FAILED_MESSAGE,
  VOICE_LABELS,
  fakeMediaLaunchOptions,
  installVoiceSpies,
  readMultipartPart,
  readVoiceSpies,
  stubVoiceRoutes,
  waitForAskPanelHydration,
} from "./support/voice";

const TRANSCRIPT = "Kiedy wymieniano olej w Toyocie Corolla?";

test.use(fakeMediaLaunchOptions);

test.describe("Risk #7 — Polish voice-input flow", () => {
  test("STT failure shows a Polish alert with retry and preserves the typed question", async ({ page }) => {
    const typedQuestion = `Moje pytanie ${Date.now()}`;

    // Mock the STT endpoint (external provider boundary) so the test stays deterministic.
    // The first attempt fails like a Groq failure; the retry returns the transcript.
    const routes = await stubVoiceRoutes(page, {
      transcribe: [{ status: 502, json: { error: AI_TRANSCRIBE_FAILED_MESSAGE } }, { json: { text: TRANSCRIPT } }],
    });
    await installVoiceSpies(page, { mode: "no-audio-context" });

    // Setup: open the ask panel signed in (storageState from auth.setup.ts) and wait for hydration.
    await page.goto("/");
    await waitForAskPanelHydration(page);

    // Setup: start with a typed question to prove the failed transcription preserves it.
    const questionField = page.getByRole("textbox", { name: VOICE_LABELS.questionField });
    await questionField.fill(typedQuestion);

    // Action: record a question with the fake microphone and stop the recording.
    await page.getByRole("button", { name: VOICE_LABELS.recordButton }).click();
    await expect(page.getByRole("status")).toContainText(VOICE_LABELS.listeningStatus);
    await page.getByRole("button", { name: VOICE_LABELS.stopRecordingButton }).click();

    // Assertion: the failed transcription shows a Polish alert, keeps the question, and offers a retry.
    await expect(page.getByRole("alert")).toHaveText(AI_TRANSCRIBE_FAILED_MESSAGE);
    await expect(questionField).toHaveValue(typedQuestion);
    const retryButton = page.getByRole("button", { name: VOICE_LABELS.retryButton });
    await expect(retryButton).toBeVisible();
    expect(routes.transcribeCalls).toBe(1);
    const afterFailure = await readVoiceSpies(page);
    expect(afterFailure.getUserMediaCalls).toBe(1);

    // Action + assertion: retrying re-sends the stored audio without recording again and without auto-sending.
    await retryButton.click();
    await expect(page.getByRole("status").filter({ hasText: AI_RECORDING_LISTENING_MESSAGE })).toHaveCount(0);
    await expect(questionField).toHaveValue(TRANSCRIPT);
    await expect(page.getByRole("alert")).toBeHidden();
    await expect(retryButton).toBeHidden();
    await expect(page.getByRole("heading", { name: VOICE_LABELS.answerHeading })).toBeHidden();
    expect(routes.transcribeCalls).toBe(2);

    // Chromium generates a fresh multipart boundary per request, so compare the extracted audio part bytes.
    const firstAudio = readMultipartPart(routes.transcribeRequests[0].body, "audio");
    const retryAudio = readMultipartPart(routes.transcribeRequests[1].body, "audio");
    if (firstAudio === null || retryAudio === null) {
      throw new Error("Expected both transcribe requests to contain the audio field");
    }
    expect(firstAudio.filename).toBe("recording.webm");
    expect(retryAudio.filename).toBe("recording.webm");
    expect(firstAudio.data.length).toBeGreaterThan(0);
    expect(retryAudio.data.length).toBeGreaterThan(0);
    expect(firstAudio.data.equals(retryAudio.data)).toBe(true);

    const afterRetry = await readVoiceSpies(page);
    expect(afterRetry.getUserMediaCalls).toBe(1);
    await page.waitForTimeout(500);
    expect((await readVoiceSpies(page)).getUserMediaCalls).toBe(1);
    expect(routes.askCalls).toBe(0);
    // No data is created by this flow, so there is nothing to clean up.
  });
});
