import { describe, expect, it } from "vitest";
import { ENTER_MS, EXIT_MS, growth } from "@/lib/grow";

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
/** Where the box's centre lands when it is drawn at the growth's scale about its origin. */
const centre = (box: ReturnType<typeof rect>, g: ReturnType<typeof growth>) => ({
  x: box.left + g.x + g.scale * (box.width / 2 - g.x),
  y: box.top + g.y + g.scale * (box.height / 2 - g.y),
});

describe("growth", () => {
  it.each([
    ["a menu under its button", rect(1000, 60, 260, 200), rect(1180, 10, 80, 44)],
    ["a side sheet from a button across the page", rect(960, 0, 480, 900), rect(700, 400, 160, 36)],
    ["a card that opens across the grid", rect(100, 300, 1000, 500), rect(440, 160, 320, 130)],
    ["a card as wide as its closed self (phone)", rect(16, 200, 358, 600), rect(16, 200, 358, 130)],
  ])("starts centred on the trigger and no bigger than it: %s", (_, box, trigger) => {
    const g = growth(box, trigger);
    const c = centre(box, g);
    expect(c.x).toBeCloseTo(trigger.left + trigger.width / 2);
    expect(c.y).toBeCloseTo(trigger.top + trigger.height / 2);
    expect(box.width * g.scale).toBeLessThanOrEqual(trigger.width + 0.001);
    expect(box.height * g.scale).toBeLessThanOrEqual(trigger.height + 0.001);
  });

  it("still has somewhere to grow from when the trigger is as big as the box", () => {
    const g = growth(rect(0, 0, 100, 100), rect(0, 0, 100, 100));
    expect(g.scale).toBeLessThan(1);
    expect(Number.isFinite(g.x)).toBe(true);
  });

  it("leaves in half the time it arrives", () => {
    expect(EXIT_MS).toBe(ENTER_MS / 2);
  });
});
