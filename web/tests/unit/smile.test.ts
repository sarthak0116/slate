import { describe, expect, test } from "vitest";
import { curve, PLAIN, readMouth, settleMouth, type Point } from "@/lib/smile";

const stroke = (at: (t: number) => Point, count = 25): Point[] => Array.from({ length: count }, (_, i) => at(i / (count - 1)));

describe("what was drawn", () => {
  test.each<[string, Point[]]>([
    ["smile", stroke((t) => [40 + 40 * t, 70 + 40 * t * (1 - t)])],
    ["smile", stroke((t) => [80 - 40 * t, 70 + 40 * t * (1 - t)])], // drawn from the right
    ["smile", PLAIN],
    ["frown", stroke((t) => [40 + 40 * t, 80 - 40 * t * (1 - t)])],
    ["flat", stroke((t) => [40 + 40 * t, 75 + t])],
    ["loop", stroke((t) => [60 + 12 * Math.cos(t * 6.4), 75 + 10 * Math.sin(t * 6.4)])],
    ["dot", stroke(() => [60, 75], 2)],
    ["wobble", stroke((t) => [40 + 40 * t, 75 + 10 * Math.sin(t * 30)], 60)],
  ])("a %s", (kind, points) => expect(readMouth(points)).toBe(kind));
});

describe("a mouth on the face", () => {
  const inside = ([x, y]: Point) => x >= 43.9 && x <= 76.1 && y >= 64.9 && y <= 85.1;

  test("any stroke is sized to fit, and none has a point out of line", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 3000; k++) {
      const [wide, bend, count] = [random() * 80, (random() - 0.5) * 90, 2 + Math.floor(random() * 60)];
      const raw = stroke((t) => [20 + wide * t + random() * 2, 60 + bend * t * (1 - t) + random() * 2], count);
      const { from, to } = settleMouth(raw);
      expect(to).toHaveLength(36);
      expect(to.every(inside)).toBe(true);
      const length = raw.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - raw[i][0], q[1] - raw[i][1]), 0);
      from.slice(1).forEach((q, i) => expect(Math.hypot(q[0] - from[i][0], q[1] - from[i][1])).toBeLessThan((length / 35) * 1.6 + 0.01));
    }
  });

  test("one touch is a small round mouth", () => {
    const { to } = settleMouth([[60, 75]]);
    expect(to.every(inside)).toBe(true);
    expect(new Set(to.map(String)).size).toBeGreaterThan(20);
  });

  test("is one path, with no point missing", () => {
    expect(curve([])).toBe("");
    expect(curve([[1, 2], [3, 4]])).toBe("M1 2L3 4");
    expect(curve(PLAIN)).toMatch(/^M45 69(Q[\d. ]+)+L75 69$/);
  });
});
