import { expect, test } from "@playwright/test";
import { GUEST_STATE } from "./guest";
import { reply, withAccount } from "./interviewApi";

test.use({ storageState: GUEST_STATE });

test("interview: start, answer in writing, read the review, end, read the feedback", async ({ page }) => {
  const sent = await withAccount(page, "text");
  await page.goto("/app/interview");
  await page.getByRole("button", { name: "Business Analyst" }).click();
  await page.getByRole("button", { name: "Data Analyst" }).click();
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

test("interview: a refused answer stays in the box", async ({ page }) => {
  await withAccount(page, "text");
  await page.route("**/v1/interview/*/answer", (r) => reply(r, { error: { code: "internal", message: "Something broke." } }, 500));
  await page.goto("/app/interview?id=11111111-1111-4111-8111-111111111111");
  await page.getByLabel("Your answer").fill("I joined two tables.");
  await page.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Something broke.");
  await expect(page.getByLabel("Your answer")).toHaveValue("I joined two tables.");
});
