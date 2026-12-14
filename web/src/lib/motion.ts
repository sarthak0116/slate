/** The value a count-up shows `elapsed` ms into `duration`, easing out (fast start, gentle landing). */
export function countAt(target: number, elapsed: number, duration: number): number {
  const t = Math.min(1, Math.max(0, elapsed / duration));
  return Math.round(target * (1 - Math.pow(1 - t, 3)));
}
