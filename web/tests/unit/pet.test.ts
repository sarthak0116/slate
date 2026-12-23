import { describe, expect, it } from "vitest";
import { pull, REACH } from "@/lib/pet";

describe("pull", () => {
  it("gives easily at first, and never past its reach", () => {
    expect(pull(0, 0)).toEqual({ x: 0, y: 0 });
    expect(pull(10, 0).x).toBeGreaterThan(9);
    const far = pull(3000, 4000);
    expect(Math.hypot(far.x, far.y)).toBeLessThanOrEqual(REACH);
    expect(far.x / far.y).toBeCloseTo(3 / 4);
  });
});
