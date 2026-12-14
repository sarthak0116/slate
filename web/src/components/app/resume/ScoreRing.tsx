"use client";

import { useEffect, useState } from "react";
import { countAt } from "@/lib/motion";

const COUNT_MS = 1400;

/** The score as a ring. On a fresh read it fills and counts up from 0 while the scan passes. */
export function ScoreRing({ total, count }: { total: number; count: boolean }) {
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
    <div className="score__ring" style={{ "--score": shown } as React.CSSProperties} role="img" aria-label={`Score ${total} out of 100`}>
      <b aria-hidden="true">{shown}</b>
    </div>
  );
}
