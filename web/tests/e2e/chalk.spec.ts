import { expect, test } from "@playwright/test";
import { GUEST_STATE } from "./guest";

test.use({ storageState: GUEST_STATE });

test("Chalk is on every place, once, and the account menu changes how it behaves", async ({ page }) => {
  for (const place of ["", "/resume", "/roles", "/drafts", "/interview"]) {
    await page.goto(`/app${place}`);
    await expect(page.locator("main .pet"), place || "home").toHaveCount(1, { timeout: 20_000 });
  }
  await page.goto("/app/resume");
  const chalk = page.locator("main .pet");
  await expect(chalk).toHaveAttribute("data-actor", "playful"); // mixed, with nothing wrong
  await page.getByRole("button", { name: /Account:/ }).click();
  await expect(page.getByRole("radio", { name: /^Mixed/ })).toBeChecked();
  await page.locator("label", { hasText: "Cheeky" }).click();
  await expect(page.getByRole("radio", { name: /^Cheeky/ })).toBeChecked();
  await expect(chalk, "at once, with no reload").toHaveAttribute("data-actor", "cheeky");

  await page.reload();
  await expect(chalk).toHaveAttribute("data-actor", "cheeky", { timeout: 20_000 });
  await page.getByRole("button", { name: /Account:/ }).click();
  await expect(page.getByRole("button", { name: "Sign out" }), "the menu opens on its first view").toBeVisible();
});

test("Chalk holds still under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/app/interview");
  await expect(page.getByRole("heading", { level: 1 }), "it has loaded").toBeVisible({ timeout: 20_000 });
  const moved = () => page.locator("main .pet :is(g, .chalk__eye)").evaluateAll((els) => els.map((e) => e.getAttribute("transform") ?? ""));
  const before = await moved();
  await page.waitForTimeout(1500);
  expect(await moved()).toEqual(before);
});

test("the icon is Chalk: tab, phone and manifest", async ({ page, request }) => {
  await page.goto("/");
  for (const rel of ["icon", "apple-touch-icon", "manifest"]) {
    const href = await page.locator(`link[rel="${rel}"]`).last().getAttribute("href");
    expect((await request.get(href!)).ok(), rel).toBe(true);
  }
  const { icons } = await (await request.get("/manifest.webmanifest")).json();
  for (const icon of icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
});
