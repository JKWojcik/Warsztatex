// risk: test-plan.md #7 — Polish voice-input flow: STT failure shows a Polish alert, keeps the typed question, and retries the recording
// facet: transcription error + retry (success path covered by seed.spec.ts)
// seed: tests/e2e/seed.spec.ts
import { test, expect } from "@playwright/test";

const TRANSCRIPT = "Kiedy wymieniano olej w Toyocie Corolla?";
const TRANSCRIPTION_FAILED_MESSAGE = "Nie udało się rozpoznać mowy. Spróbuj ponownie.";

test.use({
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test.describe("Risk #7 — Polish voice-input flow", () => {
  test("STT failure shows a Polish alert with retry and preserves the typed question", async ({ page }) => {
    const typedQuestion = `Moje pytanie ${Date.now()}`;
    let transcribeCalls = 0;
    let askRequests = 0;

    // Mock the STT endpoint (external provider boundary) so the test stays deterministic.
    // The first attempt fails like a Groq failure; the retry returns the transcript.
    await page.route("**/api/ai/transcribe", async (route) => {
      transcribeCalls += 1;
      if (transcribeCalls === 1) {
        await route.fulfill({
          status: 502,
          contentType: "application/json; charset=utf-8",
          body: JSON.stringify({ error: TRANSCRIPTION_FAILED_MESSAGE }),
        });
        return;
      }
      await route.fulfill({ json: { text: TRANSCRIPT } });
    });
    await page.route("**/api/ai/ask", async (route) => {
      askRequests += 1;
      await route.fulfill({ json: { answer: "Nie powinno zostać wysłane.", sources: [], limited: false } });
    });

    // Setup: open the ask panel signed in (storageState from auth.setup.ts) and wait for hydration.
    await page.goto("/");
    await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

    // Setup: start with a typed question to prove the failed transcription preserves it.
    const questionField = page.getByRole("textbox", { name: "Pytanie" });
    await questionField.fill(typedQuestion);

    // Action: record a question with the fake microphone and stop the recording.
    await page.getByRole("button", { name: "Nagraj głosem" }).click();
    await expect(page.getByRole("status")).toContainText("Słucham…");
    await page.getByRole("button", { name: "Zatrzymaj nagrywanie" }).click();

    // Assertion: the failed transcription shows a Polish alert, keeps the question, and offers a retry.
    await expect(page.getByRole("alert")).toHaveText(TRANSCRIPTION_FAILED_MESSAGE);
    await expect(questionField).toHaveValue(typedQuestion);
    const retryButton = page.getByRole("button", { name: "Spróbuj ponownie" });
    await expect(retryButton).toBeVisible();

    // Action + assertion: retrying re-sends the audio and fills the field with the transcript without auto-sending.
    await retryButton.click();
    await expect(questionField).toHaveValue(TRANSCRIPT);
    await expect(page.getByRole("alert")).toBeHidden();
    await expect(retryButton).toBeHidden();
    await expect(page.getByRole("heading", { name: "Odpowiedź" })).toBeHidden();
    expect(transcribeCalls).toBe(2);
    expect(askRequests).toBe(0);
    // No data is created by this flow, so there is nothing to clean up.
  });
});
