import { expect, test as setup } from "@playwright/test";
import { GUEST_STATE } from "./guest";

setup("start one guest for the run", async ({ page }) => {
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/);
  await page.context().storageState({ path: GUEST_STATE });
});
