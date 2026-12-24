"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import type { Mood } from "@/lib/chalk";
import { lessMotion } from "@/lib/grow";
import { useJoy, usePet } from "@/lib/pet";
import { useMedia } from "../gl/theme";
import { useShownMood } from "../Chalk";
import { PetFace } from "../Pet";

type Box = { left: number; top: number; width: number; height: number };
const boxOf = (el: Element): Box => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
};

/* Where the app's one slate last stood, so that it travels from there to where it stands next. `far` when it was not in
   its place yet: then its next words wait until it is. */
let stood: { frame: Box; face: Box; path: string; at: number; far: boolean } | null = null;
const TRAVEL_WITHIN_MS = 5_000;

/** The welcome's slate becomes the app's: the next one to appear comes from there. */
export function comeFrom(frame: Element, face: Element) {
  stood = { frame: boxOf(frame), face: boxOf(face), path: location.pathname, at: performance.now(), far: true };
}

/** Shows the first `lines` lines of a block (2.4 is two lines and four tenths of the third), as if just written. */
function written(lines: number, line: number, width: number): string {
  const whole = Math.floor(lines);
  const [y, next, x] = [whole * line, (whole + 1) * line + line * 0.25, (lines - whole) * width];
  return `polygon(-20px -20px, ${width + 40}px -20px, ${width + 40}px ${y}px, ${x}px ${y}px, ${x}px ${next}px, -20px ${next}px)`;
}

type Props = {
  mood: Mood;
  /** The words beside the face. */
  say?: ReactNode;
  /** Where the face stands: over the words, or at their right. */
  face?: "over" | "beside";
  /** What the board says now. When this changes, whatever on it is new is written. */
  write?: string;
  /** Good news: Chalk jumps for it once, when this is first set and when it changes. */
  joy?: string | false;
  children?: ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "children">;

/** The app's writing slate, which is Chalk: what Slate has to say is written on it in chalk, and its face is on the same
 *  board. There is one on every place. It travels from place to place, changes size with what it says, and can be pressed
 *  and pulled by its face or its frame. */
export function Slate({ mood, say, face = "over", write = "", joy, children, className = "", ...rest }: Props) {
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const pet = useRef<HTMLButtonElement>(null);
  const stick = useRef<HTMLElement>(null);
  const came = useRef<typeof stood | "nowhere">(null); // kept, so a second run of the effect starts from the same place
  const shown = useShownMood(mood);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const hand = usePet(() => [root.current]);

  /* ---------------------------------------------- it comes from where it stood */
  useLayoutEffect(() => {
    const [el, box, eyes] = [root.current!, frame.current!, pet.current!];
    came.current ??= stood && performance.now() - stood.at < TRAVEL_WITHIN_MS ? stood : "nowhere";
    const from = came.current;
    const ctx = gsap.context(() => {
      if (lessMotion()) return;
      el.dataset.travel = from !== "nowhere" && from?.far ? "far" : ""; // while it is on its way, nothing clips its face (app.css)
      gsap.delayedCall(0.7, () => delete el.dataset.travel);
      if (from === "nowhere" || !from) {
        gsap.from(el, { y: 70, duration: 0.65, ease: "back.out(1.5)", clearProps: "transform" });
        gsap.from([".slab__foot"], { scaleY: 0, transformOrigin: "50% 0", duration: 0.35, delay: 0.3, ease: "back.out(3)", clearProps: "transform" });
        return;
      }
      // A new place opens at its top, so the page is about to scroll there.
      const lift = from.path === location.pathname ? 0 : scrollY;
      const [now, nowEyes] = [boxOf(box), boxOf(eyes)];
      const [x, y] = [from.frame.left - now.left, from.frame.top - now.top - lift];
      const ease = "power3.inOut";
      gsap.fromTo(box, { left: x, top: y, width: from.frame.width, height: from.frame.height }, { left: 0, top: 0, width: now.width, height: now.height, duration: 0.62, ease, clearProps: "all" });
      const lean = gsap.utils.clamp(-2.4, 2.4, (now.left + now.width / 2 - from.frame.left - from.frame.width / 2) / 160);
      gsap.to(box, { keyframes: { rotation: [0, lean, -lean * 0.35, 0], easeEach: "sine.inOut" }, duration: 0.85 });
      gsap.fromTo(
        eyes,
        { x: from.face.left - nowEyes.left, y: from.face.top - nowEyes.top - lift, scale: from.face.width / nowEyes.width, transformOrigin: "0 0" },
        { x: 0, y: 0, scale: 1, duration: 0.62, ease, clearProps: "transform,transformOrigin" },
      );
      gsap.from(stick.current, { x: from.frame.left + from.frame.width - now.left - now.width, y: from.frame.top + from.frame.height - now.top - now.height - lift, duration: 0.62, ease });
    }, el);
    return () => {
      const seen = { frame: boxOf(box), face: boxOf(eyes) };
      if (seen.frame.width) stood = { ...seen, path: location.pathname, at: performance.now(), far: "travel" in el.dataset };
      ctx.revert();
      delete el.dataset.travel;
    };
  }, []);

  /* ---------------------------------------------- it changes size with what it says */
  useEffect(() => {
    const [el, box] = [root.current!, frame.current!];
    let was = { w: el.offsetWidth, h: el.offsetHeight };
    let resized = 0;
    const note = () => void (resized = performance.now());
    const watch = new ResizeObserver(() => {
      const now = { w: el.offsetWidth, h: el.offsetHeight };
      const by = Math.abs(now.h - was.h) + Math.abs(now.w - was.w);
      if (by > 10 && now.h && was.h && performance.now() - resized > 250 && !lessMotion() && !gsap.isTweening(box)) {
        gsap.fromTo(box, { width: was.w, height: was.h }, { width: now.w, height: now.h, duration: 0.5, ease: "back.out(1.3)", clearProps: "width,height" });
      }
      was = now;
      el.style.setProperty("--h", `${now.h}px`); // how tall it is, for a slate that keeps up with a longer paper (app.css)
    });
    addEventListener("resize", note);
    watch.observe(el);
    return () => {
      watch.disconnect();
      removeEventListener("resize", note);
    };
  }, []);

  /* ---------------------------------------------- its words are written */
  const first = useRef(true);
  const known = useRef(new WeakMap<Element, string | null>()); // what each part said when it was last written
  useLayoutEffect(() => {
    const el = root.current!;
    const said = known.current;
    const trip = came.current !== "nowhere" ? came.current : null;
    const wait = !first.current ? 0 : trip?.far ? 0.62 : trip?.path === location.pathname ? 0 : trip ? 0.36 : 0.2;
    const ctx = gsap.context(() => {
      if (lessMotion()) return;
      const parts = gsap.utils.toArray<HTMLElement>(".slab__say > *, .slab__in > :not(.slab__head)").filter((p) => p.offsetParent && !p.hasAttribute("data-still") && said.get(p) !== p.textContent);
      if (!parts.length) return;
      const tl = gsap.timeline({ delay: wait, onComplete: () => parts.forEach((p) => said.set(p, p.textContent)) });
      const mark = (p: HTMLElement, at: string) => {
        const inks = p.querySelectorAll(".mk__ink, .chk");
        if (inks.length) tl.fromTo(inks, { clipPath: "inset(-40% 100% -40% -10%)" }, { clipPath: "inset(-40% -10% -40% -10%)", duration: 0.32, stagger: { amount: Math.min(0.5, inks.length * 0.08) }, ease: "sine.inOut", clearProps: "clipPath" }, at);
      };
      gsap.set(parts, { opacity: 0 });
      let rose = false;
      for (const p of parts) {
        if (!p.matches("h1, h2, [data-write]") || rose) {
          tl.fromTo(p, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.36, ease: "power3.out", clearProps: "opacity,transform" }, rose ? "<0.06" : ">-0.1");
          mark(p, "<0.1");
          rose = true;
          continue;
        }
        // The chalk leaves its ledge and writes the headline, line by line.
        const line = parseFloat(getComputedStyle(p).lineHeight) || p.offsetHeight;
        const lines = Math.max(1, Math.round(p.offsetHeight / line));
        const [w, at] = [p.offsetWidth, boxOf(p)];
        const home = boxOf(stick.current!);
        const pen = { n: 0 };
        const tip = () => {
          const across = (pen.n % 1) * Math.min(w, 760);
          gsap.set(stick.current, { x: at.left - home.left + across, y: at.top - home.top + (Math.min(Math.floor(pen.n), lines - 1) + 0.62) * line + Math.sin(pen.n * 26) * line * 0.16 });
        };
        const near = Math.abs(at.top - home.top) < innerHeight; // a stick far down a long slate stays on its ledge
        if (near) tl.to(stick.current, { x: at.left - home.left, y: at.top - home.top + line * 0.6, rotation: 28, duration: 0.24, ease: "power2.inOut" });
        tl.set(p, { opacity: 1, clipPath: written(0, line, w) });
        tl.to(pen, {
          n: lines - 0.001,
          duration: Math.min(0.85, 0.3 * lines),
          ease: "none",
          onUpdate() {
            p.style.clipPath = written(pen.n, line, w);
            if (near) tip();
          },
        });
        tl.set(p, { clearProps: "clipPath,opacity" });
        mark(p, ">-0.05");
        if (near) tl.to(stick.current, { x: 0, y: 0, rotation: 90, duration: 0.42, ease: "power2.inOut", clearProps: "transform" }, "<");
      }
    }, el);
    first.current = false;
    return () => ctx.revert();
  }, [write]);

  useJoy(hand.cheer, joy, 1000); // once it is written

  return (
    <section ref={root} className={`slab ${className}`.trim()} data-face={face} {...rest}>
      <div className="slab__frame" ref={frame} aria-hidden="true" {...hand.bind}>
        <i className="slab__foot" /><i className="slab__foot" />
        <i className="slab__rim" /><i className="slab__board" /><i className="slab__hole" />
      </div>
      <div className="slab__in">
        <div className="slab__head">
          <PetFace ref={pet} hand={hand} mood={shown.mood} frames={shown.frames} still={reduced} className="slab__pet" />
          {say && <div className="slab__say">{say}</div>}
        </div>
        {children}
      </div>
      <i className="slab__stick" ref={stick} aria-hidden="true" />
    </section>
  );
}
