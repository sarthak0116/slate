/** Small things drawn in chalk. The slate draws them in turn when it is written (`.chk`, Slate.tsx). */

export const Tick = () => <svg className="chk tick" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 11l5 5.5L17 4" /></svg>;
export const Cross = () => <svg className="chk cross" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 4.5l11 11M15.5 4.5l-11 11" /></svg>;
export const Rule = () => <svg className="chk rule" viewBox="0 0 640 8" preserveAspectRatio="none" aria-hidden="true"><path d="M2 5C120 2 260 6 380 3.5S560 2 638 5" /></svg>;

/** A score as strokes on a slate: what it got in full chalk, the rest rubbed faint. */
export function Tally({ of, got }: { of: number; got: number }) {
  return (
    <span className="tally" aria-hidden="true">
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} className="chk" viewBox="0 0 14 60" data-off={i >= got ? "" : undefined}><path d={i % 2 ? "M4 4q3 26 4 52" : "M9 3q-3 28-4 54"} /></svg>
      ))}
    </span>
  );
}

/** Slate at work: lines written and rubbed out again, for as long as it takes. */
export const Scribble = () => (
  <svg className="scribble" viewBox="0 0 320 96" aria-hidden="true">
    {["M4 16q14-13 26 0t26 0 26 0 26 0 26 0 26 0 26 0 26 0", "M4 48q14-13 26 0t26 0 26 0 26 0 26 0 26 0 26 0 26 0 26 0 26 0", "M4 80q14-13 26 0t26 0 26 0 26 0 26 0"].map((d) => <path key={d} pathLength={1} d={d} />)}
  </svg>
);
