import { expect, test, type Page } from "@playwright/test";
import { GUEST_STATE } from "./guest";

const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: /Account:/ }).click();
  const menu = page.getByRole("region", { name: "Account menu" });
  await expect(menu).toBeVisible();
  return menu;
};

const idIn = async (page: Page) => {
  const menu = await openMenu(page);
  const text = await menu.locator(".menu__id").innerText();
  await page.keyboard.press("Escape");
  return text.replace(/^ID\s+/, "").trim();
};

test("sign out ends the session, and the next guest is someone else", async ({ page }) => {
  // Two new guests: the sign-out has to revoke this one, so it can't be the shared guest.
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/);
  const oldId = await idIn(page);
  expect(oldId).toMatch(/^[0-9a-f-]{36}$/);

  const menu = await openMenu(page);
  await menu.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/app");
  await expect(page).toHaveURL(/\/signin$/);

  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/);
  await expect(page.getByRole("button", { name: "Account: Guest" })).toBeVisible();
  const newId = await idIn(page);
  expect(newId).not.toBe(oldId);

  // Review Focus 5: nothing of the first guest is left on the page or in the browser.
  expect(await page.content()).not.toContain(oldId);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + document.cookie);
  expect(stored).not.toContain(oldId);
});

test.describe("a guest upgrading", () => {
  test.use({ storageState: GUEST_STATE });

  test("sign out still ends the session in this browser when Supabase's logout request fails", async ({ page }) => {
    await page.route("**/auth/v1/logout**", (route) =>
      route.fulfill({ status: 500, headers: { "Access-Control-Allow-Origin": "http://localhost:3000" }, json: {} }),
    );
    await page.goto("/app");
    const menu = await openMenu(page);
    await menu.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/app");
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("closing the menu keeps the pending email, and reopening it returns to the code step", async ({ page }) => {
    await page.route("**/auth/v1/user**", (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "http://localhost:3000" }, json: {} });
    });
    await page.goto("/app/interview");
    await page.getByRole("button", { name: /Create an account to use this/ }).click();
    const menu = page.getByRole("region", { name: "Account menu" });
    await menu.getByLabel("Email").fill("student@example.com");
    await menu.getByRole("button", { name: "Email me a code" }).click();
    await expect(menu.getByText("We email the code to student@example.com.")).toBeVisible();

    await page.mouse.click(2, 500); // outside the menu
    await expect(menu).toBeHidden();

    await page.getByRole("button", { name: /Create an account to use this/ }).click();
    await expect(menu.getByLabel("6-digit code")).toBeVisible();
    await expect(menu.getByText("We email the code to student@example.com.")).toBeVisible();
    await menu.getByRole("button", { name: "Use a different email" }).click();
    await expect(menu.getByLabel("Email")).toBeVisible();
  });

  test("a 401 from /v1/me refreshes the session and retries once, without signing out", async ({ page }) => {
    let calls = 0;
    await page.route("**/v1/me", (route) => {
      if (route.request().method() !== "GET") return route.continue();
      calls += 1;
      if (calls > 1) return route.continue();
      return route.fulfill({
        status: 401,
        headers: { "Access-Control-Allow-Origin": "http://localhost:3000" },
        json: { error: { code: "unauthorized", message: "Sign in again." } },
      });
    });
    await page.goto("/app");
    await expect(page.getByRole("button", { name: "Account: Guest" })).toBeVisible();
    await expect(page).toHaveURL(/\/app/);
    expect(calls).toBe(2);
  });

  test("the lock opens Create an account, and a bad code makes no verify call", async ({ page }) => {
    let updates = 0;
    await page.route("**/auth/v1/user**", (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      updates += 1;
      return route.fulfill({
        status: 200,
        headers: { "Access-Control-Allow-Origin": "http://localhost:3000" },
        json: {},
      });
    });
    let verifies = 0;
    await page.route("**/auth/v1/verify**", (route) => {
      verifies += 1;
      return route.abort();
    });

    await page.goto("/app/interview");
    await page.getByRole("button", { name: /Create an account to use this/ }).click();
    const menu = page.getByRole("region", { name: "Account menu" });
    await expect(menu.getByRole("heading", { name: "Create an account" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Continue with Google" })).toBeVisible();

    await menu.getByLabel("Email").fill("student@example.com");
    await menu.getByRole("button", { name: "Email me a code" }).click();
    await expect(menu.getByText("We email the code to student@example.com.")).toBeVisible();
    expect(updates).toBe(1);
    await expect(menu.getByLabel("6-digit code"), "ready to type the code").toBeFocused();

    await menu.getByLabel("6-digit code").fill("12a");
    await menu.getByRole("button", { name: "Confirm" }).click();
    await expect(menu.getByText("Write the 6-digit code from the email.")).toBeVisible();
    expect(verifies).toBe(0);
  });
});

test.describe("the sign-in page bar", () => {
  test("has the name and the theme switch, and no landing words or account", async ({ page }) => {
    await page.goto("/signin");
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("link", { name: "Slate" })).toBeVisible();
    await expect(bar.getByRole("button", { name: /Switch to (light|dark) mode/ })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Skills" })).toHaveCount(0);
    await expect(bar.getByRole("button", { name: /Account/ })).toHaveCount(0);
  });

  test("its skip link points at something on the page", async ({ page }) => {
    await page.goto("/signin");
    const href = await page.getByRole("link", { name: "Skip to content" }).getAttribute("href");
    await expect(page.locator(href!)).toHaveCount(1);
  });
});
