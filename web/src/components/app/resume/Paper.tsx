"use client";

import { useEffect, useRef } from "react";

/** The resume as Slate read it: one row per line of `sourceText`, numbered as the API numbers them. */
export function Paper({
  lines,
  proved,
  uncertain,
  selectedLine,
  scanAt = Infinity,
}: {
  lines: string[];
  proved: Set<number>;
  uncertain: Set<number>;
  selectedLine: number | null;
  /** During the reading pass, the line the scan has reached: lines below it are not marked yet. */
  scanAt?: number;
}) {
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedLine === null) return;
    const row = sheet.current?.querySelector<HTMLElement>(`[data-line="${selectedLine}"]`);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row?.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  }, [selectedLine]);

  return (
    <div className="paper" ref={sheet} aria-label="Your resume as Slate read it">
      {lines.map((line, i) => {
        const cls = [
          "paper__line",
          i <= scanAt && proved.has(i) && "is-proved",
          i <= scanAt && uncertain.has(i) && "is-uncertain",
          i === scanAt && "is-scan",
          selectedLine === i && "is-selected",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <div key={i} className={cls} data-line={i}>
            {line}
          </div>
        );
      })}
    </div>
  );
}
