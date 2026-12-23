import { expect, test, type Locator, type Page } from "@playwright/test";
import { GUEST_STATE } from "./guest";

const middle = (el: Locator) =>
  el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

/** Stands still: its entrance is over. */
async function settled(el: Locator) {
  await expect(el).toBeVisible({ timeout: 20_000 });
  let last = { x: NaN, y: NaN };
  await expect(async () => {
    const now = await middle(el);
    const still = Math.hypot(now.x - last.x, now.y - last.y) < 1;
    last = now;
    expect(still).toBe(true);
  }).toPass({ intervals: [400], timeout: 15_000 });
}

/** Pulls Chalk far, lets go, and presses it. */
async function play(page: Page, chalk: Locator) {
  await settled(chalk);
  const home = await middle(chalk);
  await page.mouse.move(home.x, home.y);
  await page.mouse.down();
  await page.mouse.move(home.x + 500, home.y - 100, { steps: 8 });
  await expect(chalk).toHaveAttribute("data-mood", "held");
  const pulled = await middle(chalk);
  const far = Math.hypot(pulled.x - home.x, pulled.y - home.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "and the page keeps its width").toBeLessThanOrEqual(0);
  expect(far, "it gives").toBeGreaterThan(40);
  expect(far, "but only so far").toBeLessThan(220);
  await page.mouse.up();
  await expect(chalk).toHaveAttribute("data-mood", "happy");
  await expect.poll(async () => Math.hypot((await middle(chalk)).x - home.x, (await middle(chalk)).y - home.y), { message: "it springs back" }).toBeLessThan(1);
  await expect(chalk).not.toHaveAttribute("data-mood", "happy");
  await chalk.click();
  await expect(chalk, "a press makes it happy").toHaveAttribute("data-mood", "happy");
}

test.describe("in the app", () => {
  test.use({ storageState: GUEST_STATE });
  for (const path of ["/app", "/app/resume", "/app/roles", "/app/drafts", "/app/interview", "/signin"]) {
    test(`Chalk on ${path} can be pulled a little way and pressed`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), "it has loaded").toBeVisible({ timeout: 20_000 });
      await play(page, page.locator("main .pet"));
    });
  }
});

for (const part of ["top", "drafts", "interview", "promises", "questions", "contact"]) {
  test(`Chalk on the landing page, at #${part}, can be pulled a little way and pressed`, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
    await page.evaluate((id) => document.getElementById(id)!.scrollIntoView({ behavior: "instant" }), part);
    await play(page, page.locator(part === "top" ? ".slate > .pet" : `#${part} .pet`));
  });
}

test("Chalk is glad from the keyboard too, and holds its place under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/signin");
  const chalk = page.getByRole("button", { name: /^Chalk/ });
  await settled(chalk);
  const home = await middle(chalk);
  await chalk.focus();
  await page.keyboard.press("Enter");
  await expect(chalk).toHaveAttribute("data-mood", "happy");
  expect(await middle(chalk)).toEqual(home);
});
