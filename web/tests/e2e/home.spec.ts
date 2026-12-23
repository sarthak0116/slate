import { expect, test } from "@playwright/test";

const RESUME = ["Priya Raman", "EXPERIENCE", "Data Intern, Zeta Analytics (6 months)", "• Built weekly SQL reports for 4 teams", "SKILLS", "Python, SQL"].join("\n");
const SLOW = { timeout: 20_000 };

test.use({ storageState: { cookies: [], origins: [] } });

test("home: a resume and an aimed role put the agents to work, and signing out forgets the role", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/, SLOW);
  await page.getByRole("button", { name: "Paste the text instead" }).click();
  await page.getByLabel("Resume text").fill(RESUME);
  await page.getByRole("button", { name: "Read my resume" }).click();
  await expect(page.getByRole("region", { name: "Found on your resume" })).toBeVisible({ timeout: 40_000 });

  const nav = page.getByRole("navigation", { name: "Places" });
  await nav.getByRole("link", { name: "Home" }).click();
  await expect(page.locator('[data-agent="waiting"]')).toContainText("Pick a role to aim at", SLOW);
  await expect(page.locator('[data-agent="reading"]')).toContainText("2 skills found");
  await expect(page.getByRole("link", { name: /^Your resume, version 1/ })).toContainText("Priya Raman");
  await expect(page.locator('[data-agent="claims"]'), "no draft, no card").toHaveCount(0);

  await page.getByRole("link", { name: "Open Roles" }).click();
  await page.getByRole("main").locator(".role__open").first().click(SLOW);
  await page.getByRole("button", { name: "Aim at this role" }).click();
  await expect(page.getByRole("button", { name: "Aiming at this role ✓" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Resume and role" })).not.toContainText("No role yet");

  await nav.getByRole("link", { name: "Home" }).click();
  await expect(page.locator('[data-agent="waiting"]')).toContainText("Draft your resume for", SLOW);

  await page.getByRole("button", { name: /Account:/ }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("slate:aim:")))).toEqual([]);
});
