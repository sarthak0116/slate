"use client";

import { useEffect, useState } from "react";
import gsap from "gsap";
import { lessMotion } from "./grow";

/** How far Chalk can be pulled from its place, in px. It gives easily at first and hardly at all near the end. */
export const REACH = 130;
const SLOP = 6; // a press that moves less than this is a press, not a drag
const HAPPY_MS = 1700;

export type Feel = "happy" | "held" | null;

/** Where a pull of (dx, dy) leaves it: the same way, never `reach` px away. */
export function pull(dx: number, dy: number, reach = REACH): { x: number; y: number } {
  const far = Math.hypot(dx, dy);
  if (!far) return { x: 0, y: 0 };
  const give = (reach * (1 - Math.exp(-far / reach))) / far;
  return { x: dx * give, y: dy * give };
}

/** A few crumbs of chalk, thrown up from where it lands. They are on the page only while they fly. */
function dust(x: number, y: number, wide: number) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const crumb = document.createElement("i");
    crumb.className = "crumb";
    crumb.ariaHidden = "true";
    document.body.append(crumb);
    const side = i / (n - 1) - 0.5;
    const size = gsap.utils.random(4, 11);
    gsap.set(crumb, { x: x + side * wide, y, width: size, height: size });
    gsap
      .timeline({ onComplete: () => crumb.remove() })
      .to(crumb, { x: `+=${side * 150 + gsap.utils.random(-18, 18)}`, duration: 0.75, ease: "power2.out" }, 0)
      .to(crumb, { y: `-=${gsap.utils.random(22, 78)}`, duration: 0.3, ease: "power2.out" }, 0)
      .to(crumb, { y: `+=${gsap.utils.random(40, 90)}`, scale: 0, duration: 0.45, ease: "power2.in" }, 0.3);
  }
}

type Body = () => (HTMLElement | SVGElement | null)[];

/** The hand on Chalk: what a press and a drag do to what it holds, and what Chalk feels meanwhile. */
function handOn(setFeel: (feel: Feel) => void) {
  let body: Body = () => [];
  const at = { x: 0, y: 0, r: 0, sx: 1, sy: 1 };
  let from: { id: number; x: number; y: number } | null = null;
  let dragged = false;
  let presses = 0;
  let calm: ReturnType<typeof setTimeout> | undefined;
  let moving: gsap.core.Animation | null = null;

  const all = () => body().filter((el) => el !== null);
  const write = () => {
    for (const el of all()) {
      el.style.translate = `${at.x.toFixed(2)}px ${at.y.toFixed(2)}px`;
      el.style.rotate = `${at.r.toFixed(2)}deg`;
      el.style.scale = `${at.sx.toFixed(3)} ${at.sy.toFixed(3)}`;
    }
  };
  const rest = () => {
    Object.assign(at, { x: 0, y: 0, r: 0, sx: 1, sy: 1 });
    for (const el of all()) for (const p of ["translate", "rotate", "scale"]) el.style.removeProperty(p);
  };
  /** Big things lean less, so their edges move about as far as a small one's. */
  const lean = (most: number) => Math.min(most, 2600 / (all()[0]?.getBoundingClientRect().width || 200));

  const cheer = () => {
    const el = all()[0];
    if (!el || lessMotion()) return;
    moving?.kill();
    const box = el.getBoundingClientRect();
    const small = box.width < 340;
    const up = small ? 34 : 26;
    const tl = gsap.timeline({ onUpdate: write, onComplete: rest });
    const land = () => dust(box.left + box.width / 2, Math.min(box.bottom, innerHeight - 10), box.width * 0.7);
    const jump = (height: number, turn = 0) =>
      tl
        .to(at, { sx: 1.03, sy: 0.95, duration: 0.1, ease: "power2.in" })
        .to(at, { y: -height, sx: 0.98, sy: 1.03, duration: 0.22, ease: "power2.out" })
        .to(at, { r: turn, duration: 0.42, ease: "power1.inOut" }, "<")
        .to(at, { y: 0, duration: 0.2, ease: "power2.in" }, "<0.22")
        .add(land)
        .to(at, { sx: 1.035, sy: 0.94, duration: 0.07 })
        .to(at, { sx: 1, sy: 1, duration: 0.5, ease: "elastic.out(1.1, 0.4)" });
    tl.to(at, { x: 0, y: 0, r: 0, sx: 1, sy: 1, duration: 0.08 });
    // Three ways to be happy, one after the other, so pressing it again is worth it.
    const way = presses++ % 3;
    const a = lean(9);
    if (way === 0) jump(up);
    else if (way === 1) tl.to(at, { keyframes: { r: [-a, a, -a * 0.8, a * 0.8, -a * 0.4, 0], easeEach: "sine.inOut" }, duration: 0.8 });
    else if (small) jump(up * 1.7, 360);
    else {
      jump(up * 0.7);
      jump(up * 1.25);
    }
    moving = tl;
  };

  const happy = () => {
    clearTimeout(calm);
    setFeel("happy");
    calm = setTimeout(() => setFeel(null), HAPPY_MS);
    cheer();
  };

  const letGo = () => {
    from = null;
    if (!dragged) return;
    moving?.kill();
    if (lessMotion()) rest();
    else moving = gsap.to(at, { x: 0, y: 0, r: 0, sx: 1, sy: 1, duration: 1.15, ease: "elastic.out(1.05, 0.38)", onUpdate: write, onComplete: rest });
    clearTimeout(calm);
    setFeel("happy");
    calm = setTimeout(() => setFeel(null), HAPPY_MS);
  };

  return {
    hold(next: Body) {
      body = next;
    },
    happy,
    bind: {
      onPointerDown(e: React.PointerEvent<HTMLElement>) {
        if (e.button !== 0 || from) return;
        from = { id: e.pointerId, x: e.clientX, y: e.clientY };
        dragged = false;
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: React.PointerEvent<HTMLElement>) {
        if (from?.id !== e.pointerId) return;
        const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
        if (!dragged) {
          if (Math.hypot(dx, dy) < SLOP) return;
          dragged = true;
          moving?.kill();
          clearTimeout(calm);
          setFeel("held");
        }
        const to = pull(dx, dy);
        Object.assign(at, to, { r: (to.x / REACH) * lean(11), sx: 1, sy: 1 });
        write();
      },
      onPointerUp(e: React.PointerEvent<HTMLElement>) {
        if (from?.id === e.pointerId) letGo();
      },
      onPointerCancel(e: React.PointerEvent<HTMLElement>) {
        if (from?.id === e.pointerId) letGo();
      },
      onClick() {
        if (dragged) dragged = false; // the click that ends a drag
        else happy();
      },
    },
    stop() {
      clearTimeout(calm);
      moving?.kill();
      rest();
    },
  };
}

/** Chalk can be petted. A press (or Enter) makes it happy; a drag lifts it a little way, and it springs back when let go.
 *  `body` names what moves: the whole slate, or the face alone where the slate is as big as the screen. It is moved by the
 *  `translate`, `rotate` and `scale` properties, so it adds to any transform already on it. */
export function usePet(body: Body) {
  const [feel, setFeel] = useState<Feel>(null);
  const [pet] = useState(() => handOn(setFeel));
  useEffect(() => pet.hold(body));
  useEffect(() => pet.stop, [pet]);
  return { feel, bind: pet.bind, cheer: pet.happy };
}

/** Good news: Chalk jumps for it, `after` ms from when `joy` is first set, and again each time it changes. */
export function useJoy(cheer: () => void, joy: string | false | undefined, after: number) {
  useEffect(() => {
    if (!joy) return;
    const soon = setTimeout(cheer, after);
    return () => clearTimeout(soon);
  }, [joy, cheer, after]);
}
