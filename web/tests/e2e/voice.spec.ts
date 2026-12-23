import { expect, test } from "@playwright/test";
import { GUEST_STATE } from "./guest";
import { withAccount } from "./interviewApi";

test.use({
  storageState: GUEST_STATE,
  permissions: ["microphone"],
  launchOptions: { ...(process.env.EXE ? { executablePath: process.env.EXE } : {}), args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

test("interview: a spoken answer sends its words and five numbers, and no sound", async ({ page }) => {
  const sent = await withAccount(page, "voice");
  const bodies: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") bodies.push(r.headers()["content-type"] ?? "");
  });
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await page.getByRole("button", { name: "Start speaking" }).click();
  await page.waitForTimeout(3500); // the browser's fake microphone beeps once a second
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByLabel("Your answer, as text").fill("I um joined two tables");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByText("Words a minute").first()).toBeVisible();
  expect(Object.keys(sent[0].deliveryMetrics!).sort()).toEqual(["fillerWords", "pauseRatio", "pitchRange", "volumeVariation", "wordsPerMinute"]);
  expect(sent[0].deliveryMetrics!.fillerWords).toBe(1);
  expect(bodies.every((type) => type.includes("json")), "no audio upload").toBe(true);
});

test("landing: the microphone check measures a voice and sends nothing", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("#interview");
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByText("Nothing you say leaves this page.")).toBeVisible();
  const posts: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && posts.push(r.url()));
  await section.getByRole("button", { name: "Answer out loud" }).click();
  await page.waitForTimeout(3500);
  await section.getByRole("button", { name: "Stop" }).click();
  await expect(section.getByRole("status")).toContainText("You spoke for");
  expect(posts.filter((u) => !u.includes("__nextjs"))).toEqual([]);
});
