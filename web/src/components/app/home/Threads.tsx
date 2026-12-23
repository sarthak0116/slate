"use client";

import { useLayoutEffect, useRef } from "react";
import { EASE_OUT, lessMotion } from "@/lib/grow";

const DRAW_MS = 400;
const MARGIN = 22; // inside the paper's 32px padding
const MOST = 6; // more threads than this read as a tangle

/** The proof, drawn: a thread from each line with a marked word to the card that rests on it. Only where the
 *  columns stand side by side. */
export function Threads({ card, skills }: { card: string | null; skills: string[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const names = skills.join("|").toLowerCase();

  useLayoutEffect(() => {
    const el = svg.current!;
    const box = el.parentElement!;
    const place = () => {
      const paths: string[] = [];
      const target = card && box.querySelector(`[data-agent="${card}"]`)?.getBoundingClientRect();
      const paper = box.querySelector(".deskpaper")?.getBoundingClientRect();
      if (target && paper && matchMedia("(min-width: 1180px)").matches) {
        const at = box.getBoundingClientRect();
        const toLeft = target.right <= paper.left;
        const marks = names
          .split("|")
          .flatMap((name) => {
            const mark = [...box.querySelectorAll<HTMLElement>(".deskpaper mark")].find((m) => m.dataset.skill === name);
            const r = mark?.getBoundingClientRect();
            return r && r.bottom < paper.bottom - 24 ? [r] : [];
          })
          .slice(0, MOST)
          .sort((a, b) => a.top - b.top);
        // One thread a line, from the paper's margin beside it: drawn from the word, it would strike the text through.
        const rows = marks.map((r) => r.top + r.height / 2 - at.top).filter((y, i, all) => i === 0 || y - all[i - 1] > 4);
        rows.forEach((y0, i) => {
          const x0 = (toLeft ? paper.left + MARGIN : paper.right - MARGIN) - at.left;
          const x1 = (toLeft ? target.right : target.left) - at.left;
          const y1 = target.top + (target.height * (i + 1)) / (rows.length + 1) - at.top;
          const edge = (toLeft ? paper.left : paper.right) - at.left;
          const mid = (edge + x1) / 2;
          paths.push(`M${x0} ${y0}H${edge}C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`);
        });
      }
      const lines = [...el.querySelectorAll("path")];
      lines.forEach((p, i) => p.setAttribute("d", paths[i] ?? ""));
    };
    place();
    if (!lessMotion()) {
      el.querySelectorAll("path").forEach((p) =>
        p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: DRAW_MS, easing: EASE_OUT }),
      );
    }
    const ro = new ResizeObserver(place);
    ro.observe(box);
    let live = true;
    void document.fonts.ready.then(() => live && place());
    return () => {
      live = false;
      ro.disconnect();
    };
  }, [card, names]);

  return (
    <svg ref={svg} className="fit-threads home__threads" aria-hidden="true">
      {Array.from({ length: MOST }, (_, i) => (
        <path key={i} pathLength={1} />
      ))}
    </svg>
  );
}
