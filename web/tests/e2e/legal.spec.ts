import { expect, test } from "@playwright/test";

for (const [path, title] of [["/privacy", "Privacy"], ["/terms", "Terms"]]) {
  for (const width of [1440, 320]) {
    test(`${path} opens signed out and fits at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const targets = await page.locator(".legal__nav a").evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
      for (const id of targets) await expect(page.locator(id)).toHaveCount(1);
    });
  }
}

test("the landing page and sign-in lead to both", async ({ page }) => {
  for (const from of ["/", "/signin"]) {
    await page.goto(from);
    await expect(page.locator('a[href="/privacy"]')).toHaveCount(1);
    await expect(page.locator('a[href="/terms"]')).toHaveCount(1);
  }
});
