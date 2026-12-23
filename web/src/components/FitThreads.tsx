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

/** The proof, drawn: a thread from each resume line that backs the role to the skill it proves. When the window comes
 *  into view the comparison is made in front of you: a line, its thread, its skill, one more on the count. A new role
 *  draws its threads again, and a line under the pointer sends a light down its thread. The threads are only drawn
 *  where the two columns stand side by side. */
export function FitThreads({ role, skills, picked }: { role: string; skills: readonly string[]; picked: boolean }) {
  const svg = useRef<SVGSVGElement>(null);
  const names = skills.join("|");

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const el = svg.current!;
    const app = el.parentElement!;
    const paths = [...el.querySelectorAll<SVGPathElement>(".fit-thread")];
    // Where a thing lies in the window's own layout: the window may be tilted while it scrolls in.
    const at = (n: HTMLElement) => {
      let [x, y] = [0, 0];
      for (let p: HTMLElement | null = n; p && p !== app; p = p.offsetParent as HTMLElement | null) [x, y] = [x + p.offsetLeft, y + p.offsetTop];
      return { left: x, top: y, right: x + n.offsetWidth, width: n.offsetWidth, height: n.offsetHeight };
    };
    const place = () => {
      const side = at(app.querySelector<HTMLElement>(".app__side")!);
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      const chips = [...app.querySelectorAll<HTMLElement>(".skill--have")];
      const top = chips[0] ? at(chips[0]).top : 0;
      const rows = [...app.querySelectorAll<HTMLElement>(".evidence li")].filter((li) => li.dataset.used === "true");
      paths.forEach((path) => {
        const i = rows.findIndex((li) => li.dataset.skill === path.dataset.skill);
        const el = chips.find((c) => c.dataset.skill === path.dataset.skill);
        const chip = el && at(el);
        const light = path.nextElementSibling!;
        // A chip wrapped onto a second row has another chip in the way: it goes without.
        if (!wide || i < 0 || !chip || chip.top !== top) return [path, light].forEach((p) => p.setAttribute("d", ""));
        const row = at(rows[i]);
        const y = row.top + row.height / 2;
        const below = rows.length - 1 - i;
        // The lower the row, the nearer its lane to the chips; the nearer a row to the lanes, the nearer the divider it
        // turns. So the threads never cross in the gutter, coming down or going up.
        const lane = top - 4 - below * 4;
        const gutter = side.right + 12 + (y < lane ? below : i) * 6;
        const d = route(row.right + 6, y, gutter, lane, chip.left + chip.width / 2, top);
        [path, light].forEach((p) => p.setAttribute("d", d));
      });
    };
    place();
    // The last role's story is undone after React has written the new count, so the count is written again.
    const wheel = app.querySelector<HTMLElement>(".reel__wheel")!;
    const bar = app.querySelector<HTMLElement>(".fit-bar > i")!;
    const count = (n: number) => {
      wheel.style.setProperty("--n", String(n));
      bar.style.setProperty("--fill", String(n / app.querySelectorAll(".skill").length));
    };
    count(paths.length);
    const ro = new ResizeObserver(place);
    ro.observe(app);
    document.fonts.ready.then(place);

    const run = (light: Element, delay = 0) => gsap.fromTo(light, { strokeDashoffset: 0.1 }, { strokeDashoffset: -1, duration: 0.9, delay, ease: "power1.inOut", overwrite: true });
    const hover = (e: PointerEvent) => {
      const li = (e.target as Element).closest<HTMLElement>(".evidence li");
      const light = li && el.querySelector(`.fit-light[data-skill="${li.dataset.skill}"]`);
      if (light && !li.contains(e.relatedTarget as Node | null)) run(light);
    };
    const ctx = gsap.context(() => {
      if (lessMotion()) return; // drawn from the start
      app.addEventListener("pointerover", hover);
      const from = { strokeDashoffset: 1 };
      if (picked) {
        gsap.fromTo(paths, from, { strokeDashoffset: 0, ease: "power2.out", stagger: 0.15, duration: 0.4 });
        return;
      }
      if (app.getBoundingClientRect().top < window.innerHeight * 0.4) return; // a reload half way down: it stands finished
      const chip = (s: string) => app.querySelector(`.skill--have[data-skill="${s}"]`);
      const tl = gsap.timeline({ scrollTrigger: { trigger: app, start: "top 62%", once: true } });
      count(0);
      paths.forEach((path, i) => {
        const t = i * 0.3;
        tl.fromTo(path, from, { strokeDashoffset: 0, duration: 0.55, ease: "power2.inOut" }, t)
          .fromTo(chip(path.dataset.skill!), { scale: 0.6, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.35, ease: "power3.out", clearProps: "all" }, t + 0.45)
          .call(count, [i + 1], t + 0.45);
      });
      // What is missing comes last.
      tl.fromTo(app.querySelectorAll(".skill--miss"), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3, clearProps: "all" }, 0.4 + paths.length * 0.3);
    });
    return () => {
      ro.disconnect();
      app.removeEventListener("pointerover", hover);
      ctx.revert();
      count(paths.length);
    };
  }, [role, names, picked]);

  return (
    <svg ref={svg} className="fit-threads" aria-hidden="true">
      {skills.map((s) => (
        <g key={s}>
          <path className="fit-thread" data-skill={s} pathLength={1} />
          <path className="fit-light" data-skill={s} pathLength={1} />
        </g>
      ))}
    </svg>
  );
}
