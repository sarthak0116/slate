"use client";

import { forwardRef, use, useRef } from "react";
import { actorFor, useChalkStyle, type Actor, type Mood, type Said } from "@/lib/chalk";
import { useJoy, usePet } from "@/lib/pet";
import { SmileContext } from "@/lib/smile";
import { useMedia } from "./gl/theme";
import { ChalkFigure } from "./Chalk";
import { Face } from "./Face";

/** Short strokes that fly out round the face when it is happy. */
export const Rays = () => (
  <svg className="pet__rays" viewBox="-60 -60 120 120" aria-hidden="true">
    {Array.from({ length: 10 }, (_, i) => <path key={i} d={i % 2 ? "M0-49v-7" : "M0-47v-12"} transform={`rotate(${i * 36 + 10})`} />)}
  </svg>
);

type FaceProps = {
  /** Who acts the mood; without it, whoever Settings says. */
  actor?: Actor;
  mood: Mood;
  still?: boolean;
  frames?: Said["frames"];
  className?: string;
};

/** Chalk's face on a slate, as something to press and to pull; `hand` is the usePet that moves whatever it is on. */
export const PetFace = forwardRef<HTMLButtonElement, FaceProps & { hand: ReturnType<typeof usePet> }>(function PetFace({ actor, mood, still = false, frames, className = "", hand }, ref) {
  const [style] = useChalkStyle();
  const smile = use(SmileContext);
  const { feel, bind } = hand;
  const shown = feel ?? mood;
  const who = feel || !actor ? actorFor(style, shown) : actor;
  return (
    <button ref={ref} type="button" className={`pet ${className}`.trim()} data-mood={shown} data-actor={who} aria-label="Slate’s mascot" {...bind}>
      <Face actor={who} mood={shown} still={still} smile={smile} frames={feel ? undefined : frames} />
      <Rays />
    </button>
  );
});

/** The whole mascot, small, feet and all, as something to press and to pull. It jumps for `joy` when that changes. */
export function PetFigure({ className = "", joy, actor, ...figure }: Omit<React.ComponentProps<typeof ChalkFigure>, "roams" | "actor"> & { actor?: Actor; joy?: string | false }) {
  const button = useRef<HTMLButtonElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const { feel, bind, cheer } = usePet(() => [button.current]);
  const [style] = useChalkStyle();
  const mood = feel ?? figure.mood;
  useJoy(cheer, joy, 60);
  return (
    <button ref={button} type="button" className={`pet pet--whole ${className}`.trim()} data-mood={mood} aria-label="Slate’s mascot" {...bind}>
      <ChalkFigure {...figure} still={figure.still || reduced} actor={feel || !actor ? actorFor(style, mood) : actor} mood={mood} frames={feel ? undefined : figure.frames} />
      <Rays />
    </button>
  );
}
