"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { lessMotion } from "@/lib/grow";

const CORNER = 8;

/** Right along the row, down (or up) the gutter, along the lane over the chips, then down into the chip. */
function route(x0: number, y0: number, gutter: number, lane: number, x1: number, y1: number) {
  const r = Math.min(CORNER, Math.abs(lane - y0) / 2);
  const v = lane < y0 ? -r : r;
  const end = Math.min(CORNER, y1 - lane);
  return `M${x0} ${y0}H${gutter - r}q${r} 0 ${r} ${v}V${lane - v}q0 ${v} ${r} ${v}H${x1 - end}q${end} 0 ${end} ${end}V${y1}`;
}

/** The proof, drawn: a thread from each resume line that backs the role to the skill it proves. It draws as the window
 *  scrolls in, and again when the role changes. Only where the two columns stand side by side. */
export function FitThreads({ role, skills }: { role: string; skills: readonly string[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const first = useRef(true);
  const names = skills.join("|");

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const el = svg.current!;
    const app = el.parentElement!;
    const paths = [...el.querySelectorAll("path")];
    const place = () => {
      const box = app.getBoundingClientRect();
      const side = app.querySelector(".app__side")!.getBoundingClientRect();
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      const chips = [...app.querySelectorAll<HTMLElement>(".skill--have")];
      const top = chips[0]?.getBoundingClientRect().top;
      const rows = [...app.querySelectorAll<HTMLElement>(".evidence li")].filter((li) => li.dataset.used === "true");
      paths.forEach((path) => {
        const i = rows.findIndex((li) => li.dataset.skill === path.dataset.skill);
        const chip = chips.find((c) => c.dataset.skill === path.dataset.skill)?.getBoundingClientRect();
        // A chip wrapped onto a second row has another chip in the way: it goes without.
        if (!wide || i < 0 || !chip || chip.top !== top) return path.setAttribute("d", "");
        const row = rows[i].getBoundingClientRect();
        const y = row.top + row.height / 2 - box.top;
        const below = rows.length - 1 - i;
        // The lower the row, the nearer its lane to the chips; the nearer a row to the lanes, the nearer the divider it
        // turns. So the threads never cross in the gutter, coming down or going up.
        const lane = top - box.top - 4 - below * 4;
        const gutter = side.right - box.left + 12 + (y < lane ? below : i) * 6;
        path.setAttribute("d", route(row.right - box.left + 6, y, gutter, lane, chip.left + chip.width / 2 - box.left, top - box.top));
      });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(app);
    document.fonts.ready.then(place);

    const ctx = gsap.context(() => {
      if (lessMotion()) return; // drawn from the start
      const from = { strokeDashoffset: 1 };
      const to = { strokeDashoffset: 0, ease: "power2.out" };
      if (first.current) {
        gsap.fromTo(paths, from, { ...to, stagger: 0.15, scrollTrigger: { trigger: app, start: "top 75%", end: "top 35%", scrub: 0.7 } });
      } else gsap.fromTo(paths, from, { ...to, duration: 0.4 });
    });
    first.current = false;
    return () => {
      ro.disconnect();
      ctx.revert();
    };
  }, [role, names]);

  return (
    <svg ref={svg} className="fit-threads" aria-hidden="true">
      {skills.map((s) => (
        <path key={s} data-skill={s} pathLength={1} />
      ))}
    </svg>
  );
}
