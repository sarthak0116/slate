import { test as setup } from "@playwright/test";
import { GUEST_STATE, startGuest } from "./guest";

setup("start one guest for the run", async ({ page }) => {
  await startGuest(page);
  await page.context().storageState({ path: GUEST_STATE });
});
