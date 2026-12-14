import { describe, expect, it } from "vitest";
import { countAt } from "@/lib/motion";

describe("countAt", () => {
  it("starts at 0 and lands exactly on the target", () => {
    expect(countAt(83, 0, 1400)).toBe(0);
    expect(countAt(83, 1400, 1400)).toBe(83);
    expect(countAt(83, 5000, 1400)).toBe(83);
  });

  it("eases out: most of the count happens early", () => {
    expect(countAt(100, 700, 1400)).toBeGreaterThan(70);
  });

  it("never goes past the target", () => {
    for (let t = 0; t <= 1400; t += 50) expect(countAt(63, t, 1400)).toBeLessThanOrEqual(63);
  });
});
