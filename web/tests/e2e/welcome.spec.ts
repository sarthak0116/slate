import { expect, test, type Page, type Route } from "@playwright/test";
import { GUEST_STATE } from "./guest";

// The first thing a new person sees (components/welcome).

const SLOW = { timeout: 20_000 };
const RESUME = ["Meera Nair", "EXPERIENCE", "Data Intern, Zeta Analytics (6 months)", "• Built weekly SQL reports for 4 teams", "SKILLS", "Python, SQL"].join("\n");

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const says = (page: Page, name: string) => expect(page.getByRole("heading", { name })).toBeVisible(SLOW);

/** Draws a smile under Slate's eyes with the mouse. */
async function drawSmile(page: Page) {
  const box = (await page.locator(".wl__face").boundingBox())!;
  const at = (x: number, y: number) => [box.x + (x - 23) * (box.width / 74), box.y + (y - 23) * (box.width / 74)] as const;
  await page.mouse.move(...at(42, 68));
  await page.mouse.down();
  for (let t = 0; t <= 1; t += 0.05) await page.mouse.move(...at(42 + 36 * t, 68 + 44 * t * (1 - t)));
  await page.mouse.up();
}

async function tellAboutYou(page: Page, year: string) {
  await page.getByLabel("Your name").fill("Meera Nair");
  await page.keyboard.press("Enter");
  // The next line opens by itself each time.
  await button(page, year).click(SLOW);
  await button(page, "February").click();
  await button(page, "28").click();
  await page.getByRole("option", { name: "Woman", exact: true }).click();
  await button(page, "That’s me").click();
}

test("a new guest draws Slate a smile, says who they are, hands over a resume, and is never asked again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/start");
  await expect(page, "Supabase refused a guest (its anonymous sign-in limit?)").toHaveURL(/\/app\/resume$/, SLOW);
  await says(page, "Hi, I’m Slate.");
  await expect(page.getByRole("navigation", { name: "Places" }), "nothing of the app shows yet").toHaveCount(0);

  await expect(button(page, "Draw it for me")).toBeVisible();
  await drawSmile(page);
  await says(page, "Much better.");
  await button(page, "Nice to meet you").click();

  // Nothing is asked twice, and nothing can be left out.
  await says(page, "And you are?");
  await button(page, "Next").click();
  await expect(page.getByText("I need a name to call you.")).toBeVisible();
  await tellAboutYou(page, "2004");

  await says(page, "What are you hoping for?");
  await button(page, "An internship").click();
  await says(page, "Show me your resume");
  await button(page, "Paste the text").click();
  await page.getByLabel("Resume text").fill(RESUME);
  await button(page, "That’s all of it").click();

  await says(page, "Meet your Slate, Meera.");
  await button(page, "Come on in").click();
  await expect(page.getByRole("region", { name: "Found on your resume" })).toBeVisible({ timeout: 40_000 });
  await expect(page).toHaveURL(/\/app\/resume$/);

  const answer = page.waitForResponse((r) => r.url().endsWith("/v1/me") && r.request().method() === "GET");
  await page.goto("/app");
  const me = await (await answer).json();
  expect(me).toMatchObject({ welcomed: true, name: "Meera Nair", goal: "intern" });
  expect(me.smile).toHaveLength(36);
  expect(JSON.stringify(me), "neither the date of birth nor the gender is sent back").not.toMatch(/2004|woman/);
  await expect(page.getByRole("navigation", { name: "Places" })).toBeVisible(SLOW);
  await expect(page.locator(".wl")).toHaveCount(0);
});

test.describe("with an API that has not met this guest", () => {
  test.use({ storageState: GUEST_STATE });

  const NEW = { id: "22222222-2222-4222-8222-222222222222", email: null, isAnonymous: true, welcomed: false, name: null, goal: null, smile: null };
  const answer = (route: Route, status: number, json: object) =>
    route.fulfill({
      status,
      headers: { "Access-Control-Allow-Origin": "http://localhost:3000", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" },
      json,
    });
  let saves: unknown[];

  test.beforeEach(async ({ page }) => {
    saves = [];
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/v1/me", (route) => answer(route, 200, NEW));
    await page.route("**/v1/me/welcome", (route) => {
      if (route.request().method() !== "PUT") return answer(route, 200, {});
      saves.push(route.request().postDataJSON());
      return saves.length === 1 ? answer(route, 500, { error: { code: "internal", message: "Something broke." } }) : answer(route, 200, { ...NEW, welcomed: true, name: "Meera Nair" });
    });
  });

  for (const place of ["/app", "/app/roles", "/app/drafts", "/app/interview"]) {
    test(`Slate comes first at ${place}`, async ({ page }) => {
      await page.goto(place);
      await says(page, "Hi, I’m Slate.");
      await expect(page.getByRole("navigation", { name: "Places" })).toHaveCount(0);
    });
  }

  test("someone under 18 is turned away, and nothing they said is sent", async ({ page }) => {
    await page.goto("/app");
    await button(page, "Skip").click(SLOW);
    await tellAboutYou(page, String(new Date().getFullYear() - 16));
    await says(page, "Come back when you’re 18");
    await expect(button(page, "Goodbye for now")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Steps" }), "there is no way on").toHaveCount(0);
    expect(saves).toEqual([]);
  });

  test("answers that could not be saved are kept on the page and sent again", async ({ page }) => {
    await page.goto("/app");
    await button(page, "Skip").click(SLOW);
    await tellAboutYou(page, "2004");
    await button(page, "Skip").click();
    await button(page, "Skip for now").click();
    await button(page, "Come on in").click();
    await expect(page.getByRole("alert").filter({ hasText: "Something broke." })).toBeVisible();
    await button(page, "Come on in").click();
    await expect(page.getByRole("heading", { name: "Start with your resume" })).toBeVisible(SLOW);
    expect(saves).toHaveLength(2);
    expect(saves[1]).toMatchObject({ name: "Meera Nair", bornOn: "2004-02-28", gender: "woman", goal: null });
  });
});
