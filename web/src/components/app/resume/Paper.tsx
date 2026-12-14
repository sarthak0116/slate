"use client";

import { useEffect, useRef } from "react";

/** The resume as Slate read it: one row per line of `sourceText`, numbered as the API numbers them. */
export function Paper({
  lines,
  proved,
  uncertain,
  selectedLine,
}: {
  lines: string[];
  proved: Set<number>;
  uncertain: Set<number>;
  selectedLine: number | null;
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
          proved.has(i) && "is-proved",
          uncertain.has(i) && "is-uncertain",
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
