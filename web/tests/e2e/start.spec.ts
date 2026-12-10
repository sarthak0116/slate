import { expect, test, type Page } from "@playwright/test";
import { GUEST_STATE } from "./guest";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^Account/ }).click();
  const menu = page.getByRole("region", { name: "Account menu" });
  await expect(menu).toBeVisible();
  return menu;
}

async function guestId(page: Page) {
  const menu = await openAccountMenu(page);
  await expect(menu.getByText("Guest", { exact: true })).toBeVisible();
  const id = (await menu.getByText(/^ID /).textContent())?.replace(/^ID /, "").trim();
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await page.keyboard.press("Escape");
  return id;
}

for (const viewport of SIZES) {
  test.describe(`at ${viewport.width}`, () => {
    test.use({ viewport });

    test("every Start with your resume and Create account link on the landing page goes to /start", async ({ page }) => {
      await page.goto("/");
      // Hidden ones too (the nav's button folds away on a phone): nav, hero, closing slab, footer.
      const links = await page.locator("a").filter({ hasText: /Start with your resume|Create account/ }).all();
      expect(links).toHaveLength(4);
      for (const link of links) await expect(link).toHaveAttribute("href", "/start");
      await expect(page.getByRole("link", { name: "Sign in", exact: true }).first()).toHaveAttribute("href", "/signin");
    });

    test("the hero's Start with your resume opens Resume as a new guest", async ({ page }) => {
      await page.goto("/");
      await page
        .getByRole("region", { name: "Placement prep app for students" })
        .getByRole("link", { name: "Start with your resume" })
        .click();
      await expect(page).toHaveURL(/\/app\/resume$/);
      const menu = await openAccountMenu(page);
      await expect(menu.getByText("Guest", { exact: true })).toBeVisible();
    });
  });
}

test.describe("with a session", () => {
  test.use({ storageState: GUEST_STATE });

  for (const viewport of SIZES) {
    test.describe(`at ${viewport.width}`, () => {
      test.use({ viewport });

      test("visiting /start again keeps the same guest", async ({ page }) => {
        await page.goto("/start");
        await expect(page).toHaveURL(/\/app\/resume$/);
        const first = await guestId(page);

        await page.goto("/start");
        await expect(page).toHaveURL(/\/app\/resume$/);
        expect(await guestId(page)).toBe(first);
      });
    });
  }
});

test("the sign-in card explains a failed guest start", async ({ page }) => {
  await page.goto("/signin?error=guest");
  await expect(page.getByRole("status")).toHaveText("Guest sign-in is not available right now. Sign in with email instead.");
});
