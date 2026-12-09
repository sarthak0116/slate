import { expect, test } from "@playwright/test";

test("a visitor without a session is sent from /app/drafts to /signin", async ({ page }) => {
  await page.goto("/app/drafts");
  await expect(page).toHaveURL(/\/signin$/);
});

// Needs /start (Task 4) to create a guest session.
test.fixme("clearing cookies after starting a guest sends /app to /signin in one redirect", async ({ page, context }) => {
  await page.goto("/start");
  await page.waitForURL(/\/app/);
  await context.clearCookies();
  await page.goto("/app");
  await expect(page).toHaveURL(/\/signin$/);
});
