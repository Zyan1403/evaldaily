import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function axe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const summary = violations.map((v) => `${label}: ${v.id} (${v.impact}) ${v.help}\n    ${v.nodes.slice(0, 4).map((n) => n.target.join(" ")).join("\n    ")}`);
  expect(summary, summary.join("\n")).toEqual([]);
}

test("no axe violations across the screens", async ({ page }) => {
  // Reduced motion: axe measures contrast on settled UI, not mid fade-in. (It also exercises that mode.)
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?date=2026-12-10");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/?date=2026-12-10");
  await expect(page.getByTestId("guess-input")).toBeVisible();
  await axe(page, "play");
  await page.getByTestId("guess-input").fill("0.5");
  await page.getByTestId("submit").click();
  await expect(page.getByTestId("reveal")).toBeVisible();
  await page.waitForTimeout(1500);
  await axe(page, "reveal");
  for (let i = 0; i < 4; i++) {
    await page.getByTestId("next").click();
    await page.getByTestId("submit").click();
    await expect(page.getByTestId("reveal")).toBeVisible();
  }
  await page.getByTestId("next").click();
  await expect(page.getByTestId("results")).toBeVisible();
  await page.waitForTimeout(2000);
  await axe(page, "results");
  await page.getByRole("button", { name: "Help" }).click();
  await axe(page, "help");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Archive and stats" }).click();
  await expect(page.getByTestId("sidebar")).toBeVisible();
  await axe(page, "archive");
  await page.getByTestId("day-2026-12-03").click();
  await expect(page.getByTestId("guess-input")).toBeVisible();
  await axe(page, "archive play");
  await page.goto("/?date=2026-12-11&down");
  await expect(page.getByText("Can't reach the server")).toBeVisible();
  await axe(page, "error");
  await page.goto("/?date=2026-12-11&missing");
  await expect(page.getByText("No puzzle today")).toBeVisible();
  await axe(page, "missing");
});

test("a full day is playable with the keyboard alone", async ({ page }) => {
  await page.goto("/?date=2026-12-15");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/?date=2026-12-15");
  await expect(page.getByTestId("board")).toHaveAttribute("aria-label", /^Board\. (White|Black) to move\. White: .*King/);
  await page.keyboard.press("Tab"); // archive
  await page.keyboard.press("Tab"); // help
  await page.keyboard.press("Tab"); // eval bar
  await expect(page.getByTestId("eval-bar")).toBeFocused();
  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Round ${i + 1} / 5`, { exact: false })).toBeVisible();
    await expect(page.getByTestId("eval-bar")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Tab"); // typed input
    await page.keyboard.press("Enter"); // submit
    await expect(page.getByTestId("reveal")).toBeVisible();
    await expect(page.getByTestId("next")).toBeFocused();
    await page.keyboard.press("Enter"); // next / see results
  }
  await expect(page.getByTestId("results")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^Position 1:/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Review 1 / 5", { exact: false })).toBeVisible();
});

test("a failed guess is kept and can be retried", async ({ page }) => {
  await page.goto("/?date=2026-12-16&failguess");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/?date=2026-12-16&failguess");
  await page.getByTestId("guess-input").fill("1.3");
  await page.getByTestId("submit").click();
  await expect(page.getByRole("alert")).toContainText("Your guess is saved");
  await expect(page.getByTestId("submit")).toHaveText("Retry");
  const saved = await page.evaluate(() => localStorage.getItem("evalio:day:2026-12-16"));
  expect(JSON.parse(saved!).pending).toMatchObject({ guessCp: 130 });
  // Network back: the saved guess goes through and reveals.
  await page.goto("/?date=2026-12-16");
  await expect(page.getByTestId("reveal")).toBeVisible();
  await expect(page.getByTestId("guess-input")).toHaveValue("+1.3");
});

test("before launch, a live countdown to puzzle #1 in local time", async ({ page }) => {
  // 2026-11-30 22:59:58 local → 1 hour, 0 minutes, 2 seconds until local midnight on 1 December.
  await page.clock.install({ time: new Date(2026, 10, 30, 22, 59, 0) });
  await page.goto("/?date=2026-11-30&missing");
  await expect(page.getByText("No puzzle today")).toBeVisible();
  await page.clock.pauseAt(new Date(2026, 10, 30, 22, 59, 58));
  const cd = page.getByTestId("launch-countdown");
  await expect(cd).toHaveText("1 hour, 0 minutes, 2 seconds");
  await page.clock.runFor(1000);
  await expect(cd).toHaveText("1 hour, 0 minutes, 1 second");
  await expect(page.getByText(/your time$/)).toBeVisible();
});
