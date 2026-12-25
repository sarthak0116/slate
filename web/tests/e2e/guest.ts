import os from "node:os";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

/** One guest for the whole run (guest.setup.ts). Supabase allows only about 30 anonymous sign-ins an hour
 *  from one address, so tests that only need "a guest" load this session instead of starting their own. */
export const GUEST_STATE = path.join(os.tmpdir(), "slate-e2e-guest.json");

/** Starts a new guest whom Slate has already met, so the app opens and not the welcome (welcome.spec.ts). */
export async function startGuest(page: Page) {
  const asks = page.waitForRequest((r) => r.url().endsWith("/v1/me") && r.method() === "GET");
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/, { timeout: 20_000 });
  const asked = await asks;
  const met = await page.request.put(`${asked.url()}/welcome`, {
    headers: { authorization: (await asked.allHeaders()).authorization },
    data: { name: "Guest", bornOn: "2004-02-29", gender: "private" },
  });
  expect(met.ok(), await met.text()).toBe(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Account: Guest" })).toBeVisible({ timeout: 20_000 });
}
