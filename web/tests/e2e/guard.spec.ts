import { expect, test, type Response } from "@playwright/test";
import { GUEST_STATE } from "./guest";

/** The URLs a navigation passed through, first to last. */
function chain(res: Response | null): string[] {
  const urls: string[] = [];
  for (let req = res?.request() ?? null; req; req = req.redirectedFrom()) urls.unshift(new URL(req.url()).pathname);
  return urls;
}

/** Supabase names its session cookie after the project ref, the first label of the project URL's host. */
function sessionCookieName(): string {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) process.loadEnvFile(".env.local");
  const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
  return `sb-${ref}-auth-token`;
}

test("a visitor without a session is sent from /app/drafts to /signin", async ({ page }) => {
  await page.goto("/app/drafts");
  await expect(page).toHaveURL(/\/signin$/);
});

test.describe("as a guest", () => {
  test.use({ storageState: GUEST_STATE });

  test("clearing cookies after starting a guest sends /app to /signin in one redirect", async ({ page, context }) => {
    await page.goto("/start");
    await page.waitForURL(/\/app/);
    await context.clearCookies();
    const res = await page.goto("/app");
    await expect(page).toHaveURL(/\/signin$/);
    expect(chain(res)).toEqual(["/app", "/signin"]);
  });
});

test("a bogus session cookie sends /app to /signin in one redirect", async ({ page, context }) => {
  await context.addCookies([{ name: sessionCookieName(), value: "not-a-session", url: "http://localhost:3000" }]);
  const res = await page.goto("/app");
  await expect(page).toHaveURL(/\/signin$/);
  expect(chain(res)).toEqual(["/app", "/signin"]);
});
