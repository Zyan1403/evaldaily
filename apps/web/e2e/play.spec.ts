import { expect, test } from "@playwright/test";
import { scoreGuess, shareText, site } from "@evalio/shared";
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
  await page.getByTestId("share").click();
  await expect(page.getByText("Copied!")).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(copied).toBe(shareText(5, scores));
  expect(copied.startsWith(`${site.name} #5`)).toBe(true);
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
