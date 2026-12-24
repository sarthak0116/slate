import { expect, test } from "@playwright/test";

const ink = (el: HTMLCanvasElement) => el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data.reduce((n, v, i) => (i % 4 === 3 && v ? n + 1 : n), 0);

for (const [name, lines] of [
  ["a drawing all over the slate", [[60, 110, 1200, 130], [60, 560, 1200, 545], [60, 690, 1200, 660], [1230, 100, 1225, 600]]],
  ["a small one", [[760, 110, 860, 150]]],
] as const) {
  test(`the duster wipes ${name} in one smooth go, and nothing it has passed over is left`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
    const board = page.locator("canvas.draw");
    const wipe = page.getByRole("button", { name: "Wipe the slate clean" });
    await expect(page.getByText("You can draw on it.")).toBeVisible({ timeout: 15_000 });
    for (const [x, y, x2, y2] of lines) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x2, y2, { steps: 10 });
      await page.mouse.up();
    }
    expect(await board.evaluate(ink)).toBeGreaterThan(0);

    // Every frame: where the duster is, and whether there is chalk under it.
    const seen = page.evaluate(
      () =>
        new Promise<{ fastest: number; chalkUnder: number; frames: number }>((done) => {
          const duster = document.querySelector<HTMLElement>(".duster")!;
          const canvas = document.querySelector<HTMLCanvasElement>("canvas.draw")!;
          const ctx = canvas.getContext("2d")!;
          let last: { x: number; y: number; t: number } | null = null;
          const out = { fastest: 0, chalkUnder: 0, frames: 0 };
          const look = (t: number) => {
            const on = getComputedStyle(duster).visibility === "visible";
            if (!on && out.frames) return done(out);
            if (on) {
              const [r, c] = [duster.getBoundingClientRect(), canvas.getBoundingClientRect()];
              const s = canvas.width / c.width;
              const under = ctx.getImageData((r.left + r.width / 4 - c.left) * s, (r.top + r.height / 4 - c.top) * s, (r.width / 2) * s, (r.height / 2) * s).data;
              if (under.some((v, i) => i % 4 === 3 && v > 0)) out.chalkUnder++;
              const now = { x: r.left + r.width / 2, y: r.top + r.height / 2, t };
              if (last) out.fastest = Math.max(out.fastest, Math.hypot(now.x - last.x, now.y - last.y) / Math.max(t - last.t, 8));
              last = now;
              out.frames++;
            }
            requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }),
    );
    await wipe.click();
    const { fastest, chalkUnder, frames } = await seen;
    expect(frames).toBeGreaterThan(10);
    expect(chalkUnder, "frames with chalk still under the duster").toBe(0);
    expect(fastest, "px in a millisecond: it never jumps").toBeLessThan(7);
    expect(await board.evaluate(ink), "the slate is clean").toBe(0);
    await expect(page.getByText("You can draw on it.")).toBeVisible();
  });
}

test("on a tall window the slate can be drawn on down to its foot", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 1366 });
  await page.goto("/");
  const gap = () => page.evaluate(() => {
    const [board, canvas] = [".slate__board", "canvas.draw"].map((q) => document.querySelector(q)!.getBoundingClientRect());
    return Math.abs(board.bottom - canvas.bottom) + Math.abs(board.right - canvas.right);
  });
  await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  expect(await gap()).toBeLessThan(2);
});

test("chalk lands under the pointer after the window has changed its height, or its width further down the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.locator("[data-begun]")).toBeAttached({ timeout: 15_000 });
  const board = page.locator("canvas.draw");
  /** Draws a short line and says whether there is chalk where the pointer went. */
  const chalkAt = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y, { steps: 5 });
    await page.mouse.up();
    return board.evaluate((el: HTMLCanvasElement, at) => {
      const r = el.getBoundingClientRect();
      const [sx, sy] = [el.width / r.width, el.height / r.height];
      return el.getContext("2d")!.getImageData((at.x + 20 - r.left) * sx, (at.y - r.top) * sy, 1, 1).data[3] > 0;
    }, { x, y });
  };
  await expect(page.getByText("You can draw on it.")).toBeVisible({ timeout: 15_000 });

  await page.setViewportSize({ width: 1280, height: 640 });
  await expect.poll(() => board.evaluate((el) => el.clientHeight)).toBeLessThan(640);
  expect(await chalkAt(900, 560), "after the window got lower").toBe(true);
  expect(await board.evaluate((el: HTMLCanvasElement) => Math.abs(el.height / el.clientHeight - el.width / el.clientWidth)), "a line is as thick across as down").toBeLessThan(0.02);

  await page.evaluate(() => scrollTo(0, innerHeight * 1.5));
  await expect.poll(() => board.evaluate((el) => el.clientWidth)).toBeLessThan(400);
  await page.setViewportSize({ width: 1200, height: 640 });
  await page.waitForTimeout(400); // the page is laid out again a moment after
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(() => board.evaluate((el) => el.clientWidth)).toBeGreaterThan(1000);
  await expect(page.getByText("You can draw on it.")).toBeVisible();
  expect(await chalkAt(880, 540), "after the window changed while the slate was small").toBe(true);
  expect(await board.evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth), "the chalk is sharp").toBeGreaterThan(0.95);
});
