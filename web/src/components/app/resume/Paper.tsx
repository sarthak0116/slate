"use client";

import { useEffect, useRef } from "react";
import { paperKind, Words } from "../Sheet";

/** The resume as Slate read it: one row per line of `sourceText`, numbered as the API numbers them. The picked skill's line
 *  turns to sand and reaches over to the slate. */
export function Paper({
  lines,
  skills,
  unsure,
  selectedLine,
  onPick,
  scanAt = Infinity,
}: {
  lines: string[];
  skills: string[];
  unsure: string[];
  selectedLine: number | null;
  /** A marked word was pressed, in lower case. The same skills are buttons on the slate. */
  onPick: (word: string) => void;
  /** During the reading pass, the line the scan has reached: lines below it are not marked yet. */
  scanAt?: number;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const reading = scanAt !== Infinity;

  useEffect(() => {
    if (selectedLine === null) return;
    const row = sheet.current?.querySelector<HTMLElement>(`[data-line="${selectedLine}"]`);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [selectedLine]);

  return (
    <div className="paper resume__paper" ref={sheet} role="article" aria-label="Your resume as Slate read it" data-reading={reading || undefined}>
      {lines.map((line, i) => {
        const kind = paperKind(line, i);
        return (
          <div key={i} className={`paper__line pl pl--${kind}${selectedLine === i ? " is-selected" : ""}`} data-line={i} data-scan={i === scanAt ? "" : undefined}>
            {i <= scanAt ? <Words line={line} kind={kind} skills={skills} unsure={unsure} n={reading ? 0 : i} onPick={onPick} /> : line.trim()}
          </div>
        );
      })}
    </div>
  );
}
