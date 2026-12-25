"use client";

import { useEffect, useState } from "react";
import { countAt } from "@/lib/motion";

const START_MS = 450; // the paper and the slate arrive first
const PASS_MS = 1900;
const HOLD_MS = 900; // the last words land, and can be read

/** One reading pass over the real result: the line the scan has reached, from -1 to `lines`, over 1.9s, easing out.
 *  Inactive, or when the system asks for less motion, it is past the end at once. */
export function useReveal(active: boolean, lines: number): { at: number; done: boolean } {
  const [at, setAt] = useState(active ? -1 : Infinity);

  useEffect(() => {
    if (!active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setAt(Infinity));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const run = now - start - START_MS;
      const done = run >= PASS_MS + HOLD_MS;
      setAt(done ? Infinity : run < 0 ? -1 : countAt(lines, run, PASS_MS));
      if (!done) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [active, lines]);

  return { at, done: at === Infinity };
}
