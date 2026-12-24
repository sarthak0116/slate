import { expect, test, type Page } from "@playwright/test";
import { GUEST_STATE, startGuest } from "./guest";

// Runs against whatever listings the API has: run `uv run python -m slate.feeds` against its database
// first (real listings, no samples). Assertions check behaviour, not particular companies; the job the
// test pastes is the one deterministic card.

const RESUME = [
  "Priya Raman",
  "Skills: Python, SQL, Excel",
  "Experience",
  "Data Intern, Zeta Analytics (6 months)",
  "Built weekly SQL reports for 4 teams",
  "Education",
  "B.Tech CSE, IIITM Gwalior, 2025",
].join("\n");

const POSTING = [
  "Basic Qualifications",
  "- Python",
  "- Docker",
  "Preferred Qualifications",
  "- Excel",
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

async function guestWithResume(page: Page) {
  await startGuest(page);
  await page.getByRole("button", { name: "Paste the text instead" }).click();
  await page.getByLabel("Resume text").fill(RESUME);
  await page.getByRole("button", { name: "Read my resume" }).click();
  await expect(page.getByRole("region", { name: "Found on your resume" })).toBeVisible(SLOW);
}

test("roles: list, filters, a role on the slate, paste a job, fit check and plan", async ({ page }) => {
  test.setTimeout(150_000);
  await guestWithResume(page);
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Roles", level: 1 })).toBeVisible(SLOW);
  await expect(main.getByText("Check a job you found")).toBeVisible();
  await expect(main.getByText("matched against your pinned resume")).toBeVisible();

  // Each chip's count matches the cards it shows (first page of 30).
  const internships = main.getByRole("button", { name: /^Internships \d+$/ });
  const count = Number((await internships.textContent())!.match(/\d+/)![0]);
  await internships.click();
  await expect(internships).toHaveAttribute("aria-pressed", "true");
  await expect(main.locator("article.role")).toHaveCount(Math.min(count, 30));
  if (count > 0) await expect(main.locator("article.role .tag").first()).toHaveText("Intern");

  // A listing opens on the slate with its fit and plan.
  const all = main.getByRole("button", { name: /^All \d+$/ });
  await all.click();
  await expect(main.locator("article.role"), "the whole list is back").toHaveCount(Math.min(Number((await all.textContent())!.match(/\d+/)![0]), 30));
  const first = main.locator("article.role .role__open").first();
  if ((await first.count()) > 0) {
    const name = (await first.textContent())!;
    await first.click();
    await expect(main.getByText("To close the gap")).toBeVisible(SLOW);
    await expect(main.getByRole("link", { name: "Open listing" })).toHaveAttribute("rel", /noopener/);
    // Focus moves to its name on the slate; Escape wipes the slate and goes back to the row.
    await expect(main.locator(".slab :is(h1, h2):focus")).toHaveText(name);
    await page.keyboard.press("Escape");
    await expect(main.getByText("To close the gap")).toHaveCount(0);
    await expect(first).toBeFocused();
  }

  // Paste a job: it becomes one of yours and opens on its fit check.
  await main.getByRole("button", { name: /Check a job you found/ }).click();
  await main.getByLabel("Check a job you found").fill(POSTING);
  await main.getByLabel("Job title").fill("Data Engineer Trainee");
  await main.getByLabel("Company or drive").fill("Campus drive");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await expect(main.getByText("Stretch", { exact: true }).first()).toBeVisible(SLOW);
  await expect(main.getByText("You meet 1 of 2 minimum qualifications")).toBeVisible();
  await expect(main.getByText("What's holding you back:")).toBeVisible();
  await expect(main.getByText(/not a hiring prediction/)).toBeVisible();

  await main.getByRole("button", { name: "Close" }).click();
  await expect(main.getByText("you pasted this")).toBeVisible();
  await main.getByRole("button", { name: /^Yours 1$/ }).click();
  await main.getByRole("button", { name: "Plan these skills" }).click();
  await expect(page.getByRole("dialog", { name: /Plan/ })).toContainText(/docker/i, SLOW);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await expect(main.getByText("Jobs by")).toBeVisible();
});

test("roles: a missing skill tried on fills the role it completes, and comes off again", async ({ page }) => {
  test.setTimeout(90_000);
  await guestWithResume(page);
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /Check a job you found/ }).click(SLOW);
  await main.getByLabel("Check a job you found").fill(POSTING); // of its three skills, only Docker is not on the resume
  await main.getByLabel("Job title").fill("Data Engineer Trainee");
  await main.getByLabel("Company or drive").fill("Campus drive");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await main.getByRole("button", { name: "Close" }).click(SLOW);
  await main.getByRole("button", { name: /^Yours 1$/ }).click();
  const role = main.locator("article.role");
  await expect(role).toContainText("2 of 3");

  const docker = main.getByRole("button", { name: /^Docker/ });
  await docker.click();
  await expect(role).toContainText("3 of 3 with it");
  await expect(main.getByRole("heading", { name: "Docker completes 1 role" })).toBeVisible();
  await expect(docker).toHaveAttribute("aria-pressed", "true");

  await main.getByRole("button", { name: "Take it off" }).click();
  await expect(role).toContainText("2 of 3");
  await expect(docker).toHaveAttribute("aria-pressed", "false");
});

test("roles: a LinkedIn link is refused with a paste hint", async ({ page }) => {
  test.setTimeout(90_000);
  await guestWithResume(page);
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /Check a job you found/ }).click(SLOW);
  await main.getByLabel("Check a job you found").fill("https://www.linkedin.com/jobs/view/123");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await expect(main.getByRole("alert")).toContainText("Paste the description instead", SLOW);
});

test("roles: at 320px the list is one column with no sideways scroll", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await guestWithResume(page);
  await page.goto("/app/roles");
  await expect(page.getByRole("main").getByRole("heading", { name: "Roles", level: 1 })).toBeVisible(SLOW);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("roles: a plan closed while it loads stays closed", async ({ page }) => {
  test.setTimeout(90_000);
  await guestWithResume(page);
  await page.route("http://localhost:8000/v1/roadmap", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.fallback();
  });
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Plan these skills" }).click(SLOW);
  const dialog = page.getByRole("dialog", { name: /Plan/ });
  await expect(dialog).toContainText("Working out the plan");
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(2500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("roles: a pasted job with nothing Slate can check says so instead of a verdict", async ({ page }) => {
  test.setTimeout(90_000);
  await guestWithResume(page);
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /Check a job you found/ }).click(SLOW);
  await main.getByLabel("Check a job you found").fill("A friendly team in a fast-moving space. Apply soon.");
  await main.getByLabel("Job title").fill("Associate");
  await main.getByLabel("Company or drive").fill("Startup");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await expect(main.getByText("Slate couldn't find requirements it can check in this posting.")).toBeVisible(SLOW);
  await expect(main.getByText("Strong fit", { exact: true })).toBeHidden();
});

test.describe("a guest who is here already", () => {
  test.use({ storageState: GUEST_STATE });

  test("roles: the search keeps its place while its results load", async ({ page }) => {
    await page.goto("/app/roles");
    const search = page.getByRole("textbox", { name: "Role, skill or company" });
    await search.click(SLOW);
    await page.keyboard.type("data");
    await page.waitForResponse((r) => r.url().includes("/v1/jobs?query=data&") && r.request().method() === "GET", SLOW);
    await expect(search).toBeFocused();
    await page.keyboard.type(" analyst");
    await expect(search).toHaveValue("data analyst");
  });
});

test("roles: a job that is edited is still the one aimed at", async ({ page }) => {
  test.setTimeout(90_000);
  await startGuest(page); // a guest of its own: the job it adds would show in other tests
  await page.goto("/app/roles");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /Check a job you found/ }).click(SLOW);
  await main.getByLabel("Check a job you found").fill(POSTING);
  await main.getByLabel("Job title").fill("Platform Trainee");
  await main.getByLabel("Company or drive").fill("Campus drive");
  await main.getByRole("button", { name: "Check my chances" }).click();
  await main.getByRole("button", { name: "Aim at this role" }).click(SLOW);
  await main.getByRole("button", { name: "Edit" }).click();
  await main.getByLabel("Job title").fill("Platform Engineer");
  await main.getByRole("button", { name: "Save changes" }).click(SLOW);
  await expect(main.getByRole("heading", { name: "Platform Engineer", level: 2 })).toBeVisible(SLOW);
  await expect(main.getByRole("button", { name: /Aiming at this role/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Resume and role" })).toContainText("Platform Engineer");
});
