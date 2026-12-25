import { expect, test } from "@playwright/test";
import { GUEST_STATE } from "./guest";
import { reply, withAccount } from "./interviewApi";

test.use({ storageState: GUEST_STATE });

test("interview: start, answer in writing, read the review, end, read the feedback", async ({ page }) => {
  const sent = await withAccount(page, "text");
  await page.goto("/app/interview");
  await page.getByLabel("Role", { exact: true }).selectOption("Data Analyst");
  await page.getByRole("radio", { name: "In writing" }).check();
  await page.getByRole("button", { name: "Start the interview" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Walk me through a SQL query you wrote.");
  await expect(page.getByText("a weak spot from last time")).toBeVisible();
  const send = page.getByRole("button", { name: "Send answer" });
  await expect(send, "nothing to send yet").toBeDisabled();
  await page.getByLabel("Your answer").fill("I joined two tables and checked the totals.");
  await send.click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 5");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.getByText("Not met: Gives no evidence or outcome.")).toBeVisible();
  expect(sent).toEqual([{ answer: "I joined two tables and checked the totals.", position: 0, deliveryMetrics: null }]);

  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByLabel("Your answer"), "the last answer is gone").toHaveValue("");
  await page.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Data Analyst interview");
  await expect(page.getByRole("heading", { name: "Comes back first next time" })).toBeVisible();
});

test("interview: the last answer shows its review, then the result", async ({ page }) => {
  await withAccount(page, "text");
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await expect(page.getByText("Question 1 of 2")).toBeVisible();
  for (const next of ["Next question", "See your result"]) {
    await page.getByLabel("Your answer").fill("I joined two tables and checked the totals.");
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 5");
    await page.getByRole("button", { name: next }).click();
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Data Analyst interview");
  await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
});

test("interview: the result is compared with the last one for the role", async ({ page }) => {
  const now = { id: "11111111-1111-4111-8111-111111111111", role: "Data Analyst", mode: "text", ended: true, averageScore: 2, createdAt: "2026-12-21T10:00:00Z" };
  const before = { ...now, id: "33333333-3333-4333-8333-333333333333", averageScore: 1.6, createdAt: "2026-12-20T10:00:00Z" };
  await withAccount(page, "text", [], [], [now, before]);
  await page.goto("/app/interview");
  await expect(page.getByText("Data Analyst: 1.6 the first time, 2.0 the last, over 2 sessions.")).toBeVisible();

  await page.goto(`/app/interview?id=${now.id}`);
  await page.getByLabel("Your answer").fill("I joined two tables and checked the totals.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await page.getByRole("button", { name: "Next question" }).click();
  await page.getByRole("button", { name: "End interview" }).click();
  await expect(page.getByRole("heading", { name: "0.4 more than last time" })).toBeVisible();
});

test("interview: a refused answer stays in the box", async ({ page }) => {
  await withAccount(page, "text");
  await page.route("**/v1/interview/*/answer", (r) => reply(r, { error: { code: "internal", message: "Something broke." } }, 500));
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await page.getByLabel("Your answer").fill("I joined two tables.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Something broke.");
  await expect(page.getByLabel("Your answer")).toHaveValue("I joined two tables.");
});

test("interview: a session can be deleted, from the list and from its result", async ({ page }) => {
  const one = { role: "Data Analyst", mode: "text", ended: true, averageScore: 2, createdAt: "2026-12-20T10:00:00Z" };
  const id = "11111111-1111-4111-8111-111111111111";
  await withAccount(page, "text", [], [], [{ ...one, id }, { ...one, id: "33333333-3333-4333-8333-333333333333", role: "Business Analyst" }] as { id: string }[]);
  await page.goto("/app/interview");
  const past = page.getByRole("region", { name: "Your sessions" });
  const bin = past.getByRole("button", { name: "Delete Business Analyst" });
  await bin.click();
  await expect(past.getByRole("button", { name: "Keep it" }), "a second Enter deletes nothing").toBeFocused();
  await past.getByRole("button", { name: "Keep it" }).click();
  await expect(bin).toBeFocused();
  await bin.click();
  await past.getByRole("button", { name: "Delete it" }).click();
  await expect(past.getByRole("status")).toHaveText("Session deleted.");
  await expect(past.getByRole("listitem")).toHaveCount(1);

  await page.goto(`/app/interview?id=${id}`);
  await page.getByRole("button", { name: "End interview" }).click();
  await page.getByRole("button", { name: "Delete session" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page).toHaveURL(/\/app\/interview$/);
  await expect(page.getByText("They will be listed here")).toBeVisible();
});

test("interview: a session left part way opens again where it was", async ({ page }) => {
  const id = "11111111-1111-4111-8111-111111111111";
  const listed = { id, role: "Data Analyst", mode: "text", ended: false, averageScore: 2, createdAt: "2026-12-20T10:00:00Z" };
  await withAccount(page, "text", [], [], [listed]);
  await page.goto("/app/interview");
  await page.getByRole("radio", { name: "In writing" }).check();
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.getByLabel("Your answer").fill("I joined two tables and checked the totals.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("2 of 5");

  await page.getByRole("navigation", { name: "Places" }).getByRole("link", { name: "Interview" }).click();
  await page.getByRole("region", { name: "Your sessions" }).getByRole("link", { name: /Data Analyst/ }).click();
  await expect(page.getByText("Question 2 of 2")).toBeVisible();
});
