import { expect, test, type Page } from "@playwright/test";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

// Windows line endings, though a textarea turns them into "\n" before they are sent: the API never sees "\r"
// from this test. The unit test "keeps \r on lines so indexes match the API" covers that case.
const RESUME = [
  "Priya Raman",
  "Skills: Python, SQL, Excel, Tableau",
  "Experience",
  "Data Intern, Zeta Analytics (6 months)",
  "Built weekly SQL reports for 4 teams in Power BI",
  "Cleaned survey data with pandas; currently learning Docker",
  "Education",
  "B.Tech CSE, IIITM Gwalior, 2025",
].join("\r\n");

// Each run starts its own guest: the shared one (guest.setup.ts) must stay without a resume for shell.spec.ts.
test.use({ storageState: { cookies: [], origins: [] } });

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

const found = (page: Page) => page.getByRole("region", { name: "Found on your resume" });
const uncertain = (page: Page) => page.getByRole("region", { name: "Not counted, check these" });
const context = (page: Page) => page.getByRole("group", { name: "Resume and role" });
const SLOW = { timeout: 20_000 }; // slate-dev answers in seconds on a cold start

for (const viewport of SIZES) {
  test.describe(`at ${viewport.width}`, () => {
    test.use({ viewport });

    test("a guest pastes a resume, sees each skill's line, reviews it and switches versions", async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto("/start");
      await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/, SLOW);

      // Empty: paste the text.
      await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible(SLOW);
      await expect(page.getByText("Guests keep one resume. Sign in to keep more.")).toBeVisible();
      await page.getByRole("button", { name: "Paste the text instead" }).click();
      await page.getByLabel("Resume text").fill(RESUME);
      await page.getByRole("button", { name: "Read my resume" }).click();

      // Parsed: skills tied to lines, the uncertain one apart.
      await expect(found(page)).toBeVisible(SLOW);
      // Skills show as the resume writes them.
      for (const skill of ["Python", "SQL", "Excel", "Tableau"]) {
        await expect(found(page).getByRole("button", { name: skill, exact: true })).toBeVisible();
      }
      await expect(uncertain(page).getByRole("button", { name: "Docker", exact: true })).toBeVisible();
      await expect(context(page)).toContainText("v1");

      // Slate's read: the score first, then every check as a fix or as already there.
      const verdict = page.getByRole("region", { name: "Slate's read" });
      await expect(verdict.getByRole("img", { name: /^Score \d+ out of 100, / })).toBeVisible(SLOW);
      // Once reading ends, every check is either a fix or already there.
      await expect(verdict).toHaveAttribute("aria-busy", "false", SLOW);
      await expect(verdict.locator(".passed li, .fix").first()).toBeVisible();
      const fixes = await verdict.locator(".fix").count();
      await expect(verdict.locator(".passed li")).toHaveCount(8 - fixes);

      // Picking a chip marks its line on the paper.
      const sql = found(page).getByRole("button", { name: "SQL", exact: true });
      await sql.click();
      await expect(sql).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".paper__line.is-selected")).toHaveCount(1);
      await expect(page.locator(".paper__line.is-selected")).toContainText("SQL");
      await expect(page.getByText(/From your resume:/)).toContainText("Skills: Python, SQL, Excel, Tableau");

      // The uncertain line is the Docker one.
      await uncertain(page).getByRole("button", { name: "Docker", exact: true }).click();
      await expect(page.locator(".paper__line.is-selected")).toContainText("learning Docker");

      // Review: remove Tableau, add Git, save as v2.
      await page.getByRole("button", { name: "Review skills" }).click();
      await expect(page.getByRole("button", { name: "Save as v2" })).toBeDisabled();
      await page.getByRole("button", { name: "Remove Tableau" }).click();
      await page.getByLabel("Skill to add").fill("Git");
      await page.getByRole("button", { name: "Add", exact: true }).click();
      // The save lands but the version list then fails to load: "Try again" must still land on v2.
      let failList = true;
      await page.route("http://localhost:8000/v1/resumes", (route) => {
        if (!failList || route.request().method() !== "GET") return route.fallback();
        failList = false;
        return route.fulfill({
          status: 500,
          headers: { "Access-Control-Allow-Origin": "http://localhost:3000" },
          json: { error: { code: "internal", message: "boom" } },
        });
      });
      await page.getByRole("button", { name: "Save as v2" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText("can't load your resume", SLOW);
      await expect(context(page)).toContainText("Can't load");
      await page.getByRole("main").getByRole("button", { name: "Try again" }).click();

      await expect(context(page)).toContainText("v2", SLOW);
      await expect(found(page).getByRole("button", { name: /^git/i })).toContainText("you said so");
      await expect(found(page).getByRole("button", { name: "Tableau", exact: true })).toHaveCount(0);

      // A self-reported skill has no line: picking it highlights nothing and explains why.
      await found(page).getByRole("button", { name: /^git/i }).click();
      await expect(page.locator(".paper__line.is-selected")).toHaveCount(0);
      await expect(page.getByText(/You added git in a review/i)).toBeVisible();

      // Switch back to v1 from the context bar.
      await context(page).getByRole("button", { name: /v2/ }).click();
      await page.getByRole("menuitemradio", { name: /^v1/ }).click();
      await expect(context(page)).toContainText("v1");
      await expect(found(page).getByRole("button", { name: "Tableau", exact: true })).toBeVisible(SLOW);
      await expect(found(page).getByRole("button", { name: /^git/i })).toHaveCount(0);

      // The pin survives a reload.
      await page.reload();
      await expect(context(page)).toContainText("v1", SLOW);

      // A second resume is over the guest limit.
      await context(page).getByRole("button", { name: /v1/ }).click();
      await page.getByRole("menuitem", { name: "Upload a new resume" }).click();
      await expect(page).toHaveURL(/\/app\/resume\?new=1$/);
      await page.getByRole("button", { name: "Paste the text instead" }).click();
      await page.getByLabel("Resume text").fill("Someone Else\nSkills: Java");
      await page.getByRole("button", { name: "Read my resume" }).click();
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Guests keep one resume", SLOW);
      await expect(page.getByRole("main").getByRole("alert").getByRole("button", { name: "Create an account" })).toBeVisible();

      // Cancel goes back to the pinned version.
      await page.getByRole("button", { name: "Cancel" }).click();
      await expect(page).toHaveURL(/\/app\/resume$/);
      await expect(found(page)).toBeVisible(SLOW);
    });

    test("a file that is not a PDF is refused before it is sent", async ({ page }) => {
      const posts: string[] = [];
      page.on("request", (r) => r.method() === "POST" && r.url().includes("/v1/resumes") && posts.push(r.url()));
      await page.goto("/start");
      await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible(SLOW);
      await page.locator(".drop__input").setInputFiles({ name: "resume.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
      await expect(page.getByRole("main").getByRole("alert")).toContainText("PDF up to 5 MB");
      expect(posts).toEqual([]);
    });
  });
}
