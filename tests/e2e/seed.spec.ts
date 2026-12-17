import { test, expect } from "@playwright/test";

// Risk #7 (context/foundation/test-plan.md): the Polish voice-input flow must put
// the transcription into the question field without auto-sending it.
test.use({
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
  },
});

test("recorded question is transcribed into the question field without auto-sending", async ({ page }) => {
  const transcript = `Kiedy wymieniano olej w Toyocie Corolla ${Date.now()}`;
  let askRequests = 0;

  // Stub the STT endpoint (external provider boundary) so the test stays deterministic.
  await page.route("**/api/ai/transcribe", async (route) => {
    await route.fulfill({ json: { text: transcript } });
  });
  await page.route("**/api/ai/ask", async (route) => {
    askRequests += 1;
    await route.fulfill({ json: { answer: "Nie powinno zostać wysłane.", sources: [], limited: false } });
  });

  await page.goto("/");
  // Wait for the React island to hydrate before clicking the record button.
  await page.waitForFunction(() => !document.querySelector("astro-island[ssr]"));

  await page.getByRole("button", { name: "Nagraj głosem" }).click();
  await expect(page.getByRole("status")).toContainText("Słucham…");
  await page.getByRole("button", { name: "Zatrzymaj nagrywanie" }).click();

  const questionField = page.getByRole("textbox", { name: "Pytanie" });
  await expect(questionField).toHaveValue(transcript);
  await expect(page.getByRole("button", { name: "Zapytaj" })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Odpowiedź" })).toBeHidden();
  expect(askRequests).toBe(0);
  // No data is created by this flow, so there is nothing to clean up.
});
