import { expect, test, type Page } from "@playwright/test";

/** Brings a section to the top of the screen, the way a visitor would get there. */
async function visit(page: Page, id: string) {
  await page.evaluate((i) => document.getElementById(i)!.scrollIntoView({ behavior: "instant" }), id);
}

test("landing: hydrates cleanly", async ({ page }) => {
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("console", (m) => m.type() === "error" && /hydrat/i.test(m.text()) && wrong.push(m.text()));
  await page.goto("/");
  await expect(page.locator("[data-begun]"), "the page's script has started").toBeAttached({ timeout: 15_000 });
  expect(wrong).toEqual([]);
});

test("landing: a visitor's line is checked on the page, by keyboard, and sent nowhere", async ({ page }) => {
  await page.goto("/");
  const line = page.getByLabel("Try one line from your resume");
  await expect(line).toBeVisible({ timeout: 15_000 });
  const posts: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && posts.push(r.url()));
  await line.fill("Worked on a chess app in React");
  await line.press("Enter");
  await expect(page.getByRole("heading", { name: "Two things to fix." })).toBeVisible();
  await expect(page.locator(".told"), "the answer takes the focus the form had").toBeFocused();
  await expect(page.getByRole("link", { name: "Check my whole resume" })).toHaveAttribute("href", "/start");
  await page.getByRole("button", { name: "Try another line" }).click();
  await expect(line).toBeFocused();
  await page.getByRole("button", { name: "Built a SQL dashboard that saved 6 hours a week" }).click();
  await expect(page.getByRole("heading", { name: "This line holds up." })).toBeVisible();
  expect(posts.filter((u) => !u.includes("__nextjs"))).toEqual([]);
});

test("landing: the slate shrinks into Chalk, and the resume is matched to the job picked", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  const wide = (await page.locator(".slate").boundingBox())!.width;
  await visit(page, "fit");
  await expect(page.locator(".ln-job__count")).toHaveText("3 of 4 skills backed up", { timeout: 10_000 });
  expect((await page.locator(".slate").boundingBox())!.width).toBeLessThan(wide / 4);
  await page.getByRole("button", { name: "Backend Intern" }).click();
  await expect(page.locator(".ln-job__count")).toHaveText("2 of 4 skills backed up");
  await expect(page.locator('.slot[data-slot="FastAPI"]')).toContainText("Not on this resume");
});

test("landing: a keyboard never lands on a button the slate covers", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  await page.getByRole("button", { name: "Data Analyst" }).focus();
  await expect.poll(async () => (await page.locator(".slate").boundingBox())!.width, { timeout: 10_000 }).toBeLessThan(400);
});

test("landing: a draft with a false claim can't be approved until it is fixed", async ({ page }) => {
  await page.goto("/");
  const gate = page.locator("#drafts");
  await visit(page, "drafts");
  await gate.getByRole("button", { name: "Approve this draft" }).click();
  await expect(gate.getByText("Stopped.")).toBeVisible({ timeout: 10_000 });
  await expect(gate.locator(".letter__sign[data-on]")).toHaveCount(0);
  await gate.getByRole("button", { name: "Use what the resume says" }).click();
  await expect(gate.locator(".letter")).not.toContainText("5 years");
  await page.waitForTimeout(900); // the stamp goes back to its place first
  await gate.getByRole("button", { name: "Approve this draft" }).click();
  await expect(gate.locator(".letter__sign[data-on]")).toBeVisible({ timeout: 10_000 });
});

test("landing: under reduced motion everything stands finished from the start", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".story[data-flat]")).toBeAttached({ timeout: 15_000 });
  await expect(page.locator(".ln-job__count")).toHaveText("3 of 4 skills backed up");
  const held = await page.evaluate(() =>
    [...document.querySelectorAll("main h1, main h2, .ask > *, .ln-paper, .ln-job, .mk__ink, .slot, .faq2 details")]
      .filter((el) => {
        const c = getComputedStyle(el);
        return c.opacity !== "1" || c.visibility !== "visible" || c.transform !== "none" || c.clipPath !== "none";
      })
      .map((el) => el.className || el.tagName),
  );
  expect(held).toEqual([]);
});

for (const [width, height] of [[360, 640], [390, 844], [820, 1180], [1024, 768], [1366, 640], [1440, 900]]) {
  test(`landing at ${width} by ${height}: nothing runs off the page or off the slate`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const line = page.getByLabel("Try one line from your resume");
    await expect(line).toBeVisible({ timeout: 15_000 });
    const room = () =>
      page.evaluate(() => {
        const board = document.querySelector(".slate__board")!.getBoundingClientRect();
        const words = [...document.querySelectorAll(".say__words, .say__words > *")].map((e) => e.getBoundingClientRect()).filter((r) => r.height);
        return Math.min(...words.map((r) => Math.min(r.top - board.top, board.bottom - r.bottom, board.right - r.right, r.left - board.left)));
      });
    await expect.poll(room, "the first screen's words stay on the board").toBeGreaterThanOrEqual(0);
    await line.fill("Worked on extensive machine learning models in Python and SQL for my final year project with four people");
    await line.press("Enter");
    await expect(page.getByRole("link", { name: "Check my whole resume" })).toBeVisible();
    await expect.poll(room, "and a long line's answer does").toBeGreaterThanOrEqual(0);
    for (const button of await page.locator(".rail :is(a, button):visible").all()) {
      const box = (await button.boundingBox())!;
      if (box.width > 1) expect(box.x + box.width, "the rail's buttons").toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
