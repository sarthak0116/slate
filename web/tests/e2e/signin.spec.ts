import { expect, test } from "@playwright/test";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

for (const viewport of SIZES) {
  test.describe(`at ${viewport.width}`, () => {
    test.use({ viewport });

    test("the card has one email-code flow and no mode pills", async ({ page }) => {
      await page.goto("/signin");
      await expect(page.getByRole("heading", { name: "Sign in to Slate" })).toBeVisible();
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Continue as guest" })).toHaveAttribute("href", "/start");
      await expect(page.getByText("Use Slate now without an account. Add an email or Google later and keep everything.")).toBeVisible();
    });

    test("a bad code shape shows the field error without a verify request", async ({ page }) => {
      await page.route("**/auth/v1/otp**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
      let verifies = 0;
      await page.route("**/auth/v1/verify**", (route) => {
        verifies += 1;
        return route.abort();
      });

      await page.goto("/signin");
      await page.getByLabel("Email").fill("student@example.com");
      await page.getByRole("button", { name: "Email me a code" }).click();
      await expect(page.getByText("We sent a code to student@example.com.")).toBeVisible();

      const code = page.getByLabel("6-digit code");
      await expect(code).toHaveValue("");
      await expect(code).toBeFocused();
      await expect(code).toHaveAttribute("inputmode", "numeric");
      await expect(code).toHaveAttribute("autocomplete", "one-time-code");
      await expect(code).toHaveAttribute("maxlength", "6");
      await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
      await code.fill("12a");
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.getByText("Write the 6-digit code from the email.")).toBeVisible();
      expect(verifies).toBe(0);

      await page.getByRole("button", { name: "Use a different email" }).click();
      const email = page.getByLabel("Email", { exact: true });
      await expect(email).toBeFocused();
      await expect(email).toHaveValue("student@example.com");
      await expect(code).toHaveCount(0);
      await email.fill("other@example.com");
      await page.getByRole("button", { name: "Email me a code" }).click();
      await expect(page.getByText("We sent a code to other@example.com.")).toBeVisible();
      await expect(code).toHaveValue("");
    });
  });
}

test("Continue as guest lands on Resume", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("link", { name: "Continue as guest" }).click();
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/);
});

test("Google not being set up is said in the status line", async ({ page }) => {
  await page.route("**/auth/v1/authorize**", (route) =>
    route.fulfill({ status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ msg: "Unsupported provider: provider is not enabled" }) }),
  );
  await page.goto("/signin");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByRole("status")).toHaveText("Google sign-in is not set up yet");
  await expect(page).toHaveURL(/\/signin$/);
});

test("a failed Google return is explained", async ({ page }) => {
  await page.goto("/signin?error=google");
  await expect(page.getByRole("status")).toHaveText("Google sign-in didn't work. Try again.");
});
