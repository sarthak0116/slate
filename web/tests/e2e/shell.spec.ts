import { expect, test, type Page, type Route } from "@playwright/test";
import { GUEST_STATE } from "./guest";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const PLACES = [
  { name: "Home", path: "/app" },
  { name: "Resume", path: "/app/resume" },
  { name: "Roles", path: "/app/roles" },
  { name: "Drafts", path: "/app/drafts" },
  { name: "Interview", path: "/app/interview" },
];

const places = (page: Page) => page.getByRole("navigation", { name: "Places" });

/** Answers a cross-origin request from the web app as the given status, preflight included. */
const answer = (status: number, json?: unknown) => (route: Route) =>
  route.fulfill({
    status: route.request().method() === "OPTIONS" ? 204 : status,
    headers: {
      "Access-Control-Allow-Origin": "http://localhost:3000",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    },
    json: route.request().method() === "OPTIONS" ? undefined : json,
  });

test.use({ storageState: GUEST_STATE });

// The dev server's badge sits over the phone tab bar's first tab. It is not part of the app.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none !important; }";
      document.head.append(style);
    });
  });
});

for (const viewport of SIZES) {
  test.describe(`at ${viewport.width}`, () => {
    test.use({ viewport });

    test("a guest reaches all five places and sees what each holds today", async ({ page }) => {
      await page.goto("/start");
      await expect(page).toHaveURL(/\/app\/resume$/);

      // The places sit on the desk's edge at 1440 and in the bottom tab bar on a phone.
      const nav = places(page);
      await expect(nav).toBeVisible();
      const box = await nav.boundingBox();
      if (viewport.width === 1440) expect(box!.y).toBeLessThan(200);
      else expect(box!.y + box!.height).toBeGreaterThan(viewport.height - 100);

      for (const place of PLACES) {
        await nav.getByRole("link", { name: place.name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${place.path}$`));
        await expect(nav.getByRole("link", { name: place.name, exact: true })).toHaveAttribute("aria-current", "page");

        // The version list comes from the API (slow against slate-dev on a cold start); later places reuse it.
        const context = page.getByRole("group", { name: "Resume and role" });
        await expect(context).toContainText("No resume yet", { timeout: 15_000 });
        await expect(context).toContainText("No role yet");
      }

      await page.goto("/app");
      await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible();
      await expect(page.getByText("Waiting for you")).toBeVisible();
      await expect(page.getByRole("link", { name: "Open Resume" })).toHaveAttribute("href", "/app/resume");
      await expect(page.locator(".agent")).toHaveCount(0);
      await expect(
        page.getByText(
          "The other agents start once Slate has read your resume: matching, claim checks, mock interviews and the roadmap.",
        ),
      ).toBeVisible();

      // Resume is built (resume.spec.ts); the shared guest has none, so it opens on the form.
      await page.goto("/app/resume");
      await expect(page.getByRole("heading", { level: 1, name: "Start with your resume" })).toBeVisible({ timeout: 15_000 });

      // Roles is built (roles.spec.ts): without a resume it lists roles and asks for one to match against.
      await page.goto("/app/roles");
      await expect(page.getByRole("heading", { level: 1, name: "Roles" })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("main").getByText("to see how well you fit each role")).toBeVisible();
      await expect(page.getByRole("button", { name: /Check a job you found/ })).toBeVisible();

      // Drafts is built (drafts.spec.ts): the shared guest has none, so it points to Roles.
      await page.goto("/app/drafts");
      await expect(page.getByRole("heading", { level: 1, name: "Drafts" })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole("main").getByRole("link", { name: "Go to Roles" })).toBeVisible();

      await page.goto("/app/interview");
      await expect(page.getByRole("heading", { level: 1, name: "Interview" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Create an account to use this/ })).toBeVisible();
    });

    test("Roles narrows to the words searched, and clears again", async ({ page }) => {
      await page.goto("/app/roles");
      const main = page.getByRole("main");
      const cards = main.locator("article.role");
      await expect(cards.first()).toBeVisible({ timeout: 15_000 });

      const search = main.getByLabel("Role, skill or company");
      await search.fill("zzzznothing");
      await expect(main.getByText(/^No roles match\./)).toBeVisible({ timeout: 15_000 });
      await expect(cards).toHaveCount(0);

      await search.fill("");
      await expect(cards.first()).toBeVisible({ timeout: 15_000 });
      await expect(main.getByText(/^No roles match\./)).toHaveCount(0);
    });

    test("the shell says so when the API can't be reached, and retries", async ({ page }) => {
      await page.goto("/start");
      await expect(page).toHaveURL(/\/app\/resume$/);
      await page.route("**/v1/me", (route) => route.abort());
      await page.goto("/app");

      await expect(page.getByText("Slate can't reach its server right now.")).toBeVisible();
      const retry = page.getByRole("button", { name: "Try again" });
      await expect(retry).toBeVisible();

      await page.unroute("**/v1/me");
      await retry.click();
      await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible();
    });

    test("the context bar says so when the resume list can't load", async ({ page }) => {
      await page.route("http://localhost:8000/v1/resumes", (route) =>
        route.request().method() === "GET" ? answer(500, { error: { code: "internal", message: "boom" } })(route) : route.fallback(),
      );
      await page.goto("/app/roles");
      const context = page.getByRole("group", { name: "Resume and role" });
      await expect(context).toContainText("Can't load", { timeout: 15_000 });
      await expect(context).not.toContainText("No resume yet");
    });

    test("a 401 from the API signs the tab out to /signin", async ({ page }) => {
      // The shared guest's session is loaded already. No app page is open before the routes are set,
      // so no earlier page can sign the tab out under this navigation.
      await page.route("**/v1/me", answer(401, { error: { code: "unauthorized", message: "Sign in again." } }));
      // Sign-out still ends the session in the tab; the server keeps it for the other tests sharing this guest.
      await page.route("**/auth/v1/logout**", answer(204));
      // The page leaves for /signin on its own, possibly before it has finished loading.
      await page.goto("/app", { waitUntil: "commit" });
      await expect(page).toHaveURL(/\/signin$/);
    });
  });
}
