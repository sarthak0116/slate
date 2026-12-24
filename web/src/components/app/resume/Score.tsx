"use client";

import { useEffect, useState } from "react";
import { countAt } from "@/lib/motion";

const COUNT_MS = 2300;
const band = (total: number) => (total >= 85 ? "strong" : total >= 70 ? "good" : total >= 50 ? "fair" : "needs work");

/** The score, as large as anything on the slate. On a fresh read it counts up from 0 while the resume is read. */
export function Score({ total, count }: { total: number; count: boolean }) {
  const [shown, setShown] = useState(count ? 0 : total);

  useEffect(() => {
    if (!count) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setShown(total));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      setShown(countAt(total, now - start, COUNT_MS));
      if (now - start < COUNT_MS) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [count, total]);

  return (
    <h1 className="score" role="img" aria-label={`Score ${total} out of 100, ${band(total)}`} data-still={count ? "" : undefined}>
      <b>{shown}</b> of 100, {band(total)}
    </h1>
  );
}
