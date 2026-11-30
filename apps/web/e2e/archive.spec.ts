import { expect, test, type Page } from "@playwright/test";

const TODAY = "2026-12-10";

const h1 = (page: Page) => page.getByRole("heading", { level: 1 });

async function play(page: Page, guess = "0.5") {
  for (let i = 0; i < 5; i++) {
    await page.getByTestId("guess-input").fill(guess);
    await page.getByTestId("guess-input").press("Enter");
    await expect(page.getByTestId("reveal")).toBeVisible();
    await page.getByTestId("next").click();
  }
  await expect(page.getByTestId("results")).toBeVisible();
}

test("past days are playable from the archive, shaded, and kept out of the streak", async ({ page }) => {
  await page.goto(`/?date=${TODAY}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/?date=${TODAY}`);
  await expect(h1(page)).toContainText("#10");

  // Today, live.
  await play(page);
  await expect(page.getByTestId("countdown")).toBeVisible();

  await page.getByTestId("open-archive").click();
  const today = page.getByTestId(`day-${TODAY}`);
  await expect(today).toHaveAttribute("aria-label", /\(today\), \d+ points$/);
  await expect(today).toHaveClass(/bg-tier-/);
  await expect(page.getByTestId("day-2026-12-11")).toBeDisabled();
  await expect(page.getByTestId("day-2026-12-11")).toHaveAttribute("aria-label", /not out yet$/);
  await expect(page.getByTestId("stat-played")).toHaveText("1");
  await expect(page.getByTestId("stat-streak")).toHaveText("1day");

  // Yesterday from the archive: an archive play, with its own URL.
  await page.getByTestId("day-2026-12-09").click();
  await expect(page).toHaveURL(/day=2026-12-09/);
  await expect(h1(page)).toContainText("#9");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Archive");
  await play(page);
  await expect(page.getByTestId("percentile")).toContainText("You'd have beaten");
  await expect(page.getByTestId("countdown")).toHaveCount(0);

  await page.getByTestId("open-archive").click();
  await expect(page.getByTestId("day-2026-12-09")).toHaveAttribute("aria-label", /played from the archive/);
  await expect(page.getByTestId("stat-played")).toHaveText("2");
  await expect(page.getByTestId("stat-streak")).toHaveText("1day"); // the archive day doesn't extend it
  await expect(page.getByTestId("stat-best")).toHaveText("1day");

  // Back to today from the calendar; the browser's back button returns to the archive day.
  await page.getByTestId(`day-${TODAY}`).click();
  await expect(page).not.toHaveURL(/day=/);
  await expect(h1(page)).toContainText("#10");
  await page.goBack();
  await expect(h1(page)).toContainText("#9");
  await expect(page.getByTestId("results")).toBeVisible();
  await page.getByTestId("new-day").click();
  await expect(h1(page)).toContainText("#10");
});

test("a half-played archive day shows as in progress, and future days can't be opened by URL", async ({ page }) => {
  await page.goto(`/?date=${TODAY}`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/?date=${TODAY}&day=2026-12-04`);
  await expect(h1(page)).toContainText("#4");
  await page.getByTestId("guess-input").fill("1");
  await page.getByTestId("guess-input").press("Enter");
  await expect(page.getByTestId("reveal")).toBeVisible();
  await page.getByTestId("open-archive").click();
  await expect(page.getByTestId("day-2026-12-04")).toHaveAttribute("aria-label", /in progress, 1 of 5/);
  await expect(page.getByTestId("day-2026-12-04")).toHaveAttribute("aria-current", "date");
  await expect(page.getByTestId("stat-played")).toHaveText("0");

  await page.goto(`/?date=${TODAY}&day=2026-12-20`);
  await expect(h1(page)).toContainText("#10"); // a future ?day= falls back to today
});
