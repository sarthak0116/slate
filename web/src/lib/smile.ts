import { createContext } from "react";

/** The mouth a new person draws on Slate's face. Points are on the board the face is drawn on (Face.tsx, viewBox 23 23 74 70). */
export type Point = [number, number];

/** The mouth this person drew, for every face of Slate that they see. Null when it was not theirs, or nobody is signed in. */
export const SmileContext = createContext<Point[] | null>(null);

const N = 36; // points in a settled mouth
const MIDDLE: Point = [60, 75];
const [WIDE, TALL] = [32, 20]; // the most room a mouth takes, clear of the eyes and the frame

/** The smile Slate draws for whoever would rather not. */
export const PLAIN: Point[] = Array.from({ length: 21 }, (_, i) => {
  const t = i / 20;
  return [45 + 30 * t, 69 + 32 * t * (1 - t)];
});

const n = (v: number) => Number(v.toFixed(2));

/** The points as one smooth stroke. */
export function curve(p: Point[]): string {
  if (!p.length) return "";
  const last = p[p.length - 1];
  if (p.length < 3) return `M${n(p[0][0])} ${n(p[0][1])}L${n(last[0])} ${n(last[1])}`;
  const bends = p.slice(1, -1).map(([x, y], i) => `Q${n(x)} ${n(y)} ${n((x + p[i + 2][0]) / 2)} ${n((y + p[i + 2][1]) / 2)}`);
  return `M${n(p[0][0])} ${n(p[0][1])}${bends.join("")}L${n(last[0])} ${n(last[1])}`;
}

const bounds = (p: Point[]) => {
  const [xs, ys] = [p.map((q) => q[0]), p.map((q) => q[1])];
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const apart = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export type Drawn = "smile" | "frown" | "flat" | "loop" | "dot" | "wobble";

/** What was drawn, for what it is. */
export function readMouth(p: Point[]): Drawn {
  const { x0, x1, y0, y1 } = bounds(p);
  const size = Math.max(x1 - x0, y1 - y0);
  if (size < 3) return "dot";
  const ends = [p[0], p[p.length - 1]].sort((a, b) => a[0] - b[0]);
  const [a, b] = ends;
  const gap = apart(a, b);
  if (gap < size * 0.4) return "loop";
  const length = p.slice(1).reduce((sum, q, i) => sum + apart(p[i], q), 0);
  if (length > gap * 1.9) return "wobble";
  // How far the stroke hangs under the line between its ends, on average.
  const hang = p.reduce((sum, q) => sum + ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / gap, 0) / p.length / gap;
  return hang > 0.045 ? "smile" : hang < -0.045 ? "frown" : "flat";
}

/** The same stroke evened out where it was drawn (`from`), and sized to sit on the face (`to`), point for point. */
export function settleMouth(raw: Point[]): { from: Point[]; to: Point[] } {
  const along = [0];
  for (let i = 1; i < raw.length; i++) along.push(along[i - 1] + apart(raw[i - 1], raw[i]));
  const length = along[along.length - 1];
  let from: Point[] = Array.from({ length: N }, (_, k) => {
    const at = (length * k) / (N - 1);
    // Rounding can put the last point a hair past the end of the stroke; it is still the last point.
    const found = along.findIndex((s) => s >= at);
    const i = Math.max(1, found < 0 ? raw.length - 1 : found);
    const [a, b] = [raw[i - 1], raw[i] ?? raw[i - 1]];
    const t = Math.min(1, Math.max(0, (at - along[i - 1]) / ((along[i] ?? 0) - along[i - 1] || 1)));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
  for (let pass = 0; pass < 2; pass++) {
    from = from.map((q, i) => (i && i < N - 1 ? [(from[i - 1][0] + 2 * q[0] + from[i + 1][0]) / 4, (from[i - 1][1] + 2 * q[1] + from[i + 1][1]) / 4] : q));
  }
  const { x0, x1, y0, y1 } = bounds(from);
  if (Math.max(x1 - x0, y1 - y0) < 3) {
    const round = (k: number) => (k / (N - 1)) * 2 * Math.PI;
    return { from, to: from.map((_, k) => [n(MIDDLE[0] + 3 * Math.cos(round(k))), n(MIDDLE[1] + 3.6 * Math.sin(round(k)))]) };
  }
  const scale = Math.min(WIDE / Math.max(1, x1 - x0), TALL / Math.max(1, y1 - y0));
  return { from, to: from.map(([x, y]) => [n(MIDDLE[0] + (x - (x0 + x1) / 2) * scale), n(MIDDLE[1] + (y - (y0 + y1) / 2) * scale)]) };
}
