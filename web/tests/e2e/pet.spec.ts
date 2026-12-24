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
  // As far as the window lets it: past its edge Chalk is let go.
  const { width } = page.viewportSize()!;
  const x = width - home.x > 150 ? Math.min(home.x + 500, width - 4) : Math.max(home.x - 500, 4);
  await page.mouse.move(x, Math.max(home.y - 100, 4), { steps: 8 });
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
      await expect(page.locator("h1"), "it has loaded").toBeVisible({ timeout: 20_000 });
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
  const chalk = page.getByRole("button", { name: "Pet Slate" });
  await settled(chalk);
  const home = await middle(chalk);
  await chalk.focus();
  await page.keyboard.press("Enter");
  await expect(chalk).toHaveAttribute("data-mood", "happy");
  expect(await middle(chalk)).toEqual(home);
});

test.describe("when the end of a drag never reaches the page", () => {
  // Playwright's Firefox sends no pointerup for a button let go outside the window; a menu or another program can take one too.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      for (const type of ["pointerup", "pointercancel", "lostpointercapture", "click"]) addEventListener(type, (e) => e.stopImmediatePropagation(), true);
    });
    await page.goto("/");
    await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  });

  test("Chalk springs back on the next move, and can be pulled again", async ({ page }) => {
    const chalk = page.locator(".slate > .pet");
    await settled(chalk);
    const home = await middle(chalk);
    for (const time of ["first", "second"]) {
      await page.mouse.move(home.x, home.y);
      await page.mouse.down();
      await page.mouse.move(home.x - 200, home.y + 60, { steps: 5 });
      await expect(chalk, time).toHaveAttribute("data-mood", "held");
      await page.mouse.up();
      await page.mouse.move(home.x - 260, home.y + 90, { steps: 3 });
      await expect(chalk, time).not.toHaveAttribute("data-mood", "held");
      await settled(chalk);
      expect(await middle(chalk), time).toEqual(home);
    }
  });

  test("the chalk stops drawing on the next move", async ({ page }) => {
    const ink = () => page.locator("canvas.draw").evaluate((el: HTMLCanvasElement) => el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data.reduce((n, v, i) => (i % 4 === 3 && v ? n + 1 : n), 0));
    await page.mouse.move(300, 640);
    await page.mouse.down();
    await page.mouse.move(420, 660, { steps: 4 });
    await page.mouse.up();
    const drawn = await ink();
    expect(drawn).toBeGreaterThan(0);
    await page.mouse.move(700, 640, { steps: 6 });
    expect(await ink()).toBe(drawn);
  });
});

test("Chalk springs back when the pointer leaves the window with it", async ({ page }) => {
  await page.goto("/signin");
  const chalk = page.locator("main .pet");
  await settled(chalk);
  const home = await middle(chalk);
  await page.mouse.move(home.x, home.y);
  await page.mouse.down();
  await page.mouse.move(home.x - 100, home.y, { steps: 4 });
  await expect(chalk).toHaveAttribute("data-mood", "held");
  await page.mouse.move(-40, home.y, { steps: 4 });
  await expect(chalk).not.toHaveAttribute("data-mood", "held");
  await settled(chalk);
  expect(await middle(chalk)).toEqual(home);
});

test("scrolling with Chalk in hand leaves neither its face nor its slate out of place", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  const chalk = page.locator(".slate > .pet");
  await settled(chalk);
  const { x, y } = await middle(chalk);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 150, y + 40, { steps: 5 });
  await page.evaluate(() => document.getElementById("fit")!.scrollIntoView({ behavior: "instant" })); // the slate is Chalk's whole body there
  await expect.poll(async () => (await page.locator(".slate").boundingBox())!.width, { timeout: 10_000 }).toBeLessThan(400);
  await page.mouse.move(x - 160, y + 50, { steps: 3 });
  await page.mouse.up();
  const moved = () => page.locator(".slate, .slate > .pet").evaluateAll((els) => els.map((el) => (el as HTMLElement).style.translate).filter((t) => /[1-9]/.test(t)));
  await expect.poll(moved, { timeout: 4000 }).toEqual([]);
});
