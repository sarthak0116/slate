import type { Ref } from "react";
import { curve, PLAIN, type Point } from "@/lib/smile";
import type { Goal } from "@/lib/welcome";

/** What Slate puts on for what somebody hopes for: a graduation cap, a tie, or a raised brow and a question. */
export const WORN: Record<Goal, { place?: string; strokes: { d: string; w?: number }[] }> = {
  intern: { strokes: [{ d: "M60 4L94 16 60 28 26 16Z" }, { d: "M42 23v8q18 8 36 0v-8" }, { d: "M90 18v14" }, { d: "M90 32l-3 6h6z" }] },
  entry: { place: "translate(60 91) scale(.78) translate(-60 -92)", strokes: [{ d: "M44 92l16 9 16-9" }, { d: "M56 102h8l-2 6h-4z" }, { d: "M58 108l-5 15 7 7 7-7-5-15z" }] },
  any: { strokes: [{ d: "M69 37q8-6 15-1" }, { d: "M96 28q0-9 8.5-9t8.5 8q0 5-5 8t-3.5 7" }, { d: "M104.5 51v.1", w: 6 }] },
};

type Props = {
  ref: Ref<SVGSVGElement>;
  smile: Point[] | null;
  /** Dots where the smile is missing. */
  asks: boolean;
  happy: boolean;
  worn: Goal | null;
};

/** Slate's face on the welcome: the eyes of Face.tsx, the mouth somebody drew, and what it is wearing. */
export function WelcomeFace({ ref, smile, asks, happy, worn }: Props) {
  return (
    <svg ref={ref} className="wl__face" viewBox="23 23 74 70" aria-hidden="true">
      {worn && (
        <g key={worn} className="wl__worn" strokeWidth={3.6} transform={WORN[worn].place}>
          {WORN[worn].strokes.map(({ d, w }) => <path key={d} d={d} strokeWidth={w} pathLength={1} />)}
        </g>
      )}
      <g className="wl__gaze">
        <g className="wl__eyes" opacity={happy ? 0 : 1}>
          <circle cx={43} cy={52} r={8} />
          <circle cx={77} cy={52} r={8} />
        </g>
        <g opacity={happy ? 1 : 0} strokeWidth={4.4}>
          <path d="M36 53q7-9 14 0" />
          <path d="M70 53q7-9 14 0" />
        </g>
      </g>
      <path className="wl__hint" d={curve(PLAIN)} data-on={asks ? "" : undefined} />
      <g className="wl__lips"><path className="wl__mouth" d={smile ? curve(smile) : ""} strokeWidth={5} /></g>
      <ellipse className="wl__bite" cx={60} cy={76} rx={15} ry={13} />
    </svg>
  );
}
