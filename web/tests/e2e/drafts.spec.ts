import { expect, test } from "@playwright/test";

// A guest pastes a job, drafts their resume for it, and leaves a line out. Rewording needs the model, so
// it is covered by the API's tests, not here.

const RESUME = [
  "Priya Raman",
  "priya@example.com",
  "EXPERIENCE",
  "Data Intern, Zeta Analytics (6 months)",
  "• Organised the intern townhall",
  "• Built weekly SQL reports for 4 teams",
  "SKILLS",
  "Java, Figma, Python, SQL",
].join("\n");

const SLOW = { timeout: 20_000 };

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none !important; }";
      document.head.append(style);
    });
  });
});

test("drafts: rearrange the resume for a pasted job, leave a line out, and find one tab for it", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/, SLOW);
  await page.getByRole("button", { name: "Paste the text instead" }).click();
  await page.getByLabel("Resume text").fill(RESUME);
  await page.getByRole("button", { name: "Read my resume" }).click();
  await expect(page.getByRole("region", { name: "Found on your resume" })).toBeVisible(SLOW);

  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /Check a job you found/ }).click();
  await main.getByLabel("Check a job you found").fill("We want SQL and Tableau for weekly reporting.");
  await main.getByLabel("Job title").fill("Data Analyst Intern");
  await main.getByLabel("Company or drive").fill("Acme");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await main.getByRole("link", { name: "Draft my resume" }).click(SLOW);

  const paper = page.getByRole("article", { name: "Your draft resume" });
  await expect(paper, "the draft opens once it is made").toBeVisible(SLOW);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Data Analyst Intern");
  // SQL leads the skills, and the SQL bullet leads its entry, marked as moved.
  await expect(paper.getByRole("button", { name: "SQL, Java, Figma, Python" })).toBeVisible();
  const bullets = paper.locator(".pl--bullet");
  await expect(bullets.first()).toContainText("Built weekly SQL reports");
  await expect(bullets.first()).toContainText("Moved up");
  await expect(page.getByText("Tableau. Slate won't add it.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve: Create an account to use this/ })).toBeVisible();

  await paper.getByRole("button", { name: /Organised the intern townhall/ }).click();
  await page.getByRole("button", { name: "Leave this line out" }).click();
  await expect(page.getByRole("link", { name: "Previous version" })).toBeVisible(SLOW);
  await expect(paper.getByText("Organised the intern townhall")).toHaveCount(0);

  // Both versions are one draft, and Drafts opens on the newest.
  const tabs = page.getByRole("navigation", { name: "Your drafts" }).getByRole("link");
  await expect(tabs).toHaveCount(1);
  await page.goto("/app/drafts");
  await expect(tabs, "after a reload too").toHaveCount(1, SLOW);
  await expect(tabs).toHaveAttribute("aria-current", "page");
  await expect(paper.getByText("Organised the intern townhall")).toHaveCount(0);
  await page.getByRole("link", { name: "Previous version" }).click();
  await expect(paper.getByText("Organised the intern townhall")).toBeVisible();
});
