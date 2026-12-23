"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { lessMotion } from "@/lib/grow";

/** `still`: the point of the loop (0-1) shown on phones and under reduced motion, where the
 *  promise is complete (the kit's --m-still). */
type Item = { title: string; body: string; icon: React.ReactNode; still: number };

// Each mini UI loops once every 3.2 s on the kit's card-loop system ([data-m-loop]): it shows the
// promise being kept, not just its result.
const ITEMS: Item[] = [
  {
    title: "Adds no skill you never wrote",
    body: "Every skill in a draft must appear on your resume. One you add yourself is labelled as your own statement.",
    still: 0.7,
    icon: (
      <div className="mini" aria-hidden="true">
        <p className="mini__row mini__row--ok"><i />Python<span>on your resume</span></p>
        <p className="mini__row mini__row--ok"><i />SQL<span>on your resume</span></p>
        <p className="mini__row mini__row--no"><i /><s>Tableau<em className="mini__line" /></s><span>not on it, removed</span></p>
      </div>
    ),
  },
  {
    title: "Sends nothing you haven\u2019t approved",
    body: "Approval is stored on the server for one exact version. Edit the draft and it needs approving again.",
    still: 0.6,
    icon: (
      <div className="mini" aria-hidden="true">
        <p className="mini__row mini__row--ok"><i />Draft 3<span>approved by you</span></p>
        <p className="mini__row mini__row--wait"><i />Draft 4, edited<span className="mini__swap"><span>needs approval</span><span>approved by you</span></span></p>
        <p className="mini__btn">Approve draft 4</p>
      </div>
    ),
  },
  {
    title: "Uploads no interview audio",
    body: "Pace, pauses and filler words are measured in your browser. Slate gets those numbers and your words, never the sound.",
    still: 0.5,
    icon: (
      <div className="mini" aria-hidden="true">
        <div className="mini__wave">
          {[30, 62, 44, 80, 52, 70, 36, 58, 76, 40, 64, 48, 28, 54].map((h, i) => (
            <span key={i} style={{ height: `${h}%`, "--b": i } as React.CSSProperties} />
          ))}
        </div>
        <p className="mini__nums">Example: <b>142</b> words a minute, <b>3</b> fillers, <b>11%</b> pauses</p>
      </div>
    ),
  },
];

const K = 170; // spring stiffness
const C = 2 * Math.sqrt(K); // critical damping: settles fast, never overshoots

/** Cards that lean toward the pointer. Each axis is a critically damped spring, so a quick sweep
 *  across the row feels weighted and every card comes to rest without wobble. */
function Lean({ item }: { item: Item }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current!;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || still) return;
    const keys = ["rx", "ry", "mx", "my", "lift"] as const;
    const pos = { rx: 0, ry: 0, mx: 50, my: 50, lift: 0 };
    const vel = { rx: 0, ry: 0, mx: 0, my: 0, lift: 0 };
    const target = { ...pos };
    let raf = 0;
    let last = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - (last || now)) / 1000) || 0.016;
      last = now;
      let moving = false;
      for (const k of keys) {
        const a = K * (target[k] - pos[k]) - C * vel[k];
        vel[k] += a * dt;
        pos[k] += vel[k] * dt;
        if (Math.abs(target[k] - pos[k]) > 0.01 || Math.abs(vel[k]) > 0.01) moving = true;
      }
      el.style.setProperty("--rx", `${pos.rx.toFixed(3)}deg`);
      el.style.setProperty("--ry", `${pos.ry.toFixed(3)}deg`);
      el.style.setProperty("--mx", `${pos.mx.toFixed(2)}%`);
      el.style.setProperty("--my", `${pos.my.toFixed(2)}%`);
      el.style.setProperty("--lift", pos.lift.toFixed(3));
      raf = moving ? requestAnimationFrame(tick) : 0;
      if (!moving) last = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const u = (e.clientX - r.left) / r.width;
      const v = (e.clientY - r.top) / r.height;
      target.ry = (u - 0.5) * 12;
      target.rx = (0.5 - v) * 10;
      target.mx = u * 100;
      target.my = v * 100;
      target.lift = 1;
      kick();
    };
    const leave = () => {
      Object.assign(target, { rx: 0, ry: 0, mx: 50, my: 50, lift: 0 });
      kick();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <article ref={ref} className="card span-4 lean m-nolift">
      <h3>{item.title}</h3>
      <p>{item.body}</p>
      <div className="panel" data-m-loop="" style={{ "--m-still": item.still } as React.CSSProperties}>{item.icon}</div>
    </article>
  );
}

/** The three promises arrive as one stack and are dealt out across the row as the section scrolls in. Stacked in a
 *  column (a phone, an upright tablet), each card slides out from under the one before it. */
export function LeanCards() {
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (lessMotion()) return;
    gsap.registerPlugin(ScrollTrigger);
    const el = row.current!;
    const mm = gsap.matchMedia(el);
    // Three in a row only from 1280: below that the kit wraps the third card, and dealing it sideways ran off the page.
    mm.add("(min-width: 1280px)", () => {
      const cards = gsap.utils.toArray<HTMLElement>(".lean");
      // The lean owns each card's transform, so the deal moves the separate `translate` and `rotate` (theme.css).
      const home = (card: HTMLElement) => card.offsetLeft - cards[1].offsetLeft;
      gsap.fromTo(
        cards,
        { "--deal-x": (_: number, c: HTMLElement) => `${-home(c)}px`, "--deal-turn": (i: number) => `${(i - 1) * 5}deg` },
        { "--deal-x": "0px", "--deal-turn": "0deg", ease: "power2.out", scrollTrigger: { trigger: el, start: "top 85%", end: "top 35%", scrub: 0.7, invalidateOnRefresh: true } },
      );
    });
    mm.add("(max-width: 1279px)", () => {
      gsap.utils.toArray<HTMLElement>(".lean").slice(1).forEach((card) => {
        gsap.fromTo(card, { "--deal-y": "-72px" }, { "--deal-y": "0px", ease: "power2.out", scrollTrigger: { trigger: card, start: "top 100%", end: "top 65%", scrub: 0.7 } });
      });
    });
    return () => mm.revert();
  }, []);

  return (
    <div className="grid" ref={row}>
      {ITEMS.map((it) => (
        <Lean key={it.title} item={it} />
      ))}
    </div>
  );
}
