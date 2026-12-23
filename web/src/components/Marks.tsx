import type { ReactNode } from "react";

const SHAPES = {
  strike: { box: "0 0 100 20", d: "M1 12C18 7 34 13 52 9S84 11 99 7" },
  circle: { box: "0 0 100 40", d: "M64 3C40 0 12 0 5 7S0 30 8 35s42 4 62 2 27-4 29-15S97 7 82 4 50 2 32 5" },
  under: { box: "0 0 100 12", d: "M1 7C22 3 40 9 62 5s28 0 37 1" },
} as const;

/** Words with a chalk mark drawn on them. The mark is a stroke that stretches with the words. */
export function Marked({ by, className = "", children }: { by: keyof typeof SHAPES; className?: string; children: ReactNode }) {
  const s = SHAPES[by];
  return (
    <span className={`mk mk--${by} ${className}`}>
      {children}
      <svg className="mk__ink" viewBox={s.box} preserveAspectRatio="none" aria-hidden="true"><path d={s.d} /></svg>
    </span>
  );
}
