import { expect, test, type Page } from "@playwright/test";

// No ?date= here: the day comes from the (fake) clock, as in production.
async function play(page: Page, rounds: number) {
  for (let i = 0; i < rounds; i++) {
    await page.getByTestId("guess-input").fill("0.5");
    await page.getByTestId("guess-input").press("Enter");
    await expect(page.getByTestId("reveal")).toBeVisible();
    await page.getByTestId("next").click();
  }
}

test("results left open overnight move on to the new puzzle", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 5, 23, 58, 0) });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText("#5")).toBeVisible();
  await play(page, 5);
  await expect(page.getByTestId("results")).toBeVisible();
  // Laptop lid closed overnight: the clock jumps, then the tab becomes visible again.
  await page.clock.setSystemTime(new Date(2026, 11, 6, 8, 0, 0));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("#6")).toBeVisible();
  await expect(page.getByText("Round 1 / 5", { exact: false })).toBeVisible();
});

test("a game in progress at midnight can be finished, then offers the new puzzle", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 5, 23, 58, 0) });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await play(page, 2);
  await page.clock.runFor(5 * 60_000); // past midnight
  await expect(page.getByText("Round 3 / 5", { exact: false })).toBeVisible();
  await expect(page.getByText("#5")).toBeVisible();
  await play(page, 3);
  await expect(page.getByTestId("results")).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(page.getByTestId("results")).toBeVisible(); // not yanked away before sharing
  await page.getByTestId("new-day").click();
  await expect(page.getByText("#6")).toBeVisible();
  await expect(page.getByText("Round 1 / 5", { exact: false })).toBeVisible();
});
