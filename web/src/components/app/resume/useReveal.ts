"use client";

import { useEffect, useState } from "react";

const PASS_MS = 1500;

/** One reading pass over the real result: the line the scan has reached, from -1 to `lines`, over 1.5s.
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
      const share = Math.min(1, (now - start) / PASS_MS);
      setAt(share >= 1 ? Infinity : Math.floor(share * lines));
      if (share < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [active, lines]);

  return { at, done: at === Infinity };
}
