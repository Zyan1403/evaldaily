import { expect, test } from "@playwright/test";
import { emojiFor, scoreGuess, shareText, site } from "@evalio/shared";
import fixture from "../../api/fixtures/dev-day.json" with { type: "json" };

const DATE = "2026-12-05";
const GUESSES = ["+1.5", "-0.3", "0", "2,5", "−1"];
const GUESS_CP = [150, -30, 0, 250, -100];

test("plays a full day and shares the result", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/?date=${DATE}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/?date=${DATE}`);

  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Round ${i + 1} / 5`, { exact: false })).toBeVisible();
    const input = page.getByTestId("guess-input");
    await input.fill(GUESSES[i]!);
    await input.press("Enter");
    const reveal = page.getByTestId("reveal");
    await expect(reveal).toBeVisible();
    const expected = scoreGuess(GUESS_CP[i]!, fixture.positions[i]!.evalCp);
    await expect(page.getByTestId("score")).toHaveText(String(expected), { timeout: 3000 });
    await page.getByTestId("next").click();
  }

  await expect(page.getByTestId("results")).toBeVisible();
  const scores = GUESS_CP.map((g, i) => scoreGuess(g, fixture.positions[i]!.evalCp));
  const total = scores.reduce((a, b) => a + b, 0);
  await expect(page.getByTestId("total")).toHaveText(String(total), { timeout: 3000 });
  await expect(page.getByTestId("percentile")).toContainText("You beat");

  // Review: open position 1, step through all five without leaving, then go back
  await page.getByTestId("results").getByRole("button", { name: /^Position 1:/ }).click();
  await expect(page.getByText("Review 1 / 5", { exact: false })).toBeVisible();
  await expect(page.getByTestId("review-prev")).toBeDisabled();
  for (let i = 2; i <= 5; i++) {
    await page.getByTestId("review-next").click();
    await expect(page.getByText(`Review ${i} / 5`, { exact: false })).toBeVisible();
    await expect(page.getByTestId("answer")).toHaveText(/[+−]?\d+\.\d/);
  }
  await expect(page.getByTestId("review-next")).toBeDisabled();
  await page.getByTestId("review-prev").click();
  await expect(page.getByText("Review 4 / 5", { exact: false })).toBeVisible();
  await page.getByTestId("next").click(); // "Back to results"
  await expect(page.getByTestId("results")).toBeVisible();

  // Refresh: still on the results screen
  await page.reload();
  await expect(page.getByTestId("results")).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { __copied: string }).__copied = "";
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    navigator.clipboard.writeText = async (t: string) => {
      (window as unknown as { __copied: string }).__copied = t;
    };
  });
  await page.getByTestId("copy").click();
  await expect(page.getByText("Copied!")).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(copied).toBe(shareText(5, scores));
  expect(copied).toBe(`EvalDaily #5♟️\n${total}\n${scores.map(emojiFor).join("")}\n${site.url}`);

  // Share falls back to the clipboard without a share sheet.
  await page.evaluate(() => ((window as unknown as { __copied: string }).__copied = ""));
  await page.getByTestId("share").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(copied);

  // "or check out the Archive" opens the side panel.
  await page.getByTestId("results-archive").click();
  await expect(page.getByTestId(`day-${DATE}`)).toBeVisible();
});

test("resumes mid-game after a refresh", async ({ page }) => {
  await page.goto(`/?date=2026-12-06`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/?date=2026-12-06`);
  await page.getByTestId("guess-input").fill("0.4");
  await page.getByTestId("submit").click();
  await expect(page.getByTestId("reveal")).toBeVisible();
  await page.getByTestId("next").click();
  await expect(page.getByText("Round 2 / 5", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Round 2 / 5", { exact: false })).toBeVisible();
  await expect(page.getByTestId("submit")).toBeVisible();
});
