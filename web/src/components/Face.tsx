"use client";

import { forwardRef, useEffect, useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import type { Actor, Mood, Said } from "@/lib/chalk";
import type { Point } from "@/lib/smile";
import { FACES, moveBars, moveMouth, ownFace } from "./Chalk";

/** Chalk's face alone, as large as the board it is drawn on. The same drawings as Chalk.tsx; `smile` is the mouth this
 *  person drew for it. */
export const Face = forwardRef<SVGSVGElement, { actor: Actor; mood: Mood; still: boolean; frames?: Said["frames"]; smile?: Point[] | null; className?: string }>(function Face({ actor, mood, still, frames, smile, className = "" }, ref) {
  const gaze = useRef<SVGGElement>(null);
  const face = useRef<SVGGElement>(null);

  useLayoutEffect(() => {
    if (still) return;
    const ctx = gsap.context(() => {
      const lines = gsap.utils.toArray<SVGElement>(".chalk__line");
      const eyes = gsap.utils.toArray<SVGElement>(".chalk__eye");
      if (lines.length) gsap.fromTo(lines, { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, stagger: 0.1, ease: "power2.out" });
      if (eyes.length) {
        gsap.fromTo(eyes, { scaleY: 0.08, transformOrigin: "50% 50%" }, { scaleY: 1, duration: 0.24, ease: "back.out(2)" });
        gsap.timeline({ delay: 2.4, repeat: -1, repeatDelay: 3.4 }).to(eyes, { scaleY: 0.08, duration: 0.08 }).to(eyes, { scaleY: 1, duration: 0.14 });
      }
      if (mood === "reading") gsap.fromTo(".chalk__scan", { x: -5, y: 2 }, { x: 5, y: 2, duration: 0.55, repeat: -1, yoyo: true, ease: "sine.inOut" });
    }, face);
    const hush = moveBars(face.current!.querySelectorAll(".chalk__bar"), frames);
    const close = moveMouth(face.current!.querySelectorAll(".chalk__mouth"));
    return () => {
      hush();
      close();
      ctx.revert();
    };
  }, [actor, mood, still, frames]);

  useEffect(() => {
    const el = gaze.current;
    if (still || !el || !matchMedia("(hover: hover)").matches) return;
    const x = gsap.quickTo(el, "x", { duration: 0.5, ease: "power3.out" });
    const y = gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" });
    const look = (e: PointerEvent) => {
      const r = el.ownerSVGElement!.getBoundingClientRect();
      const [dx, dy] = [e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)];
      const far = Math.max(220, Math.hypot(dx, dy));
      x((dx / far) * 5);
      y((dy / far) * 4);
    };
    addEventListener("pointermove", look, { passive: true });
    return () => removeEventListener("pointermove", look);
  }, [still]);

  return (
    <svg ref={ref} className={`face ${className}`} viewBox="23 23 74 70" aria-hidden="true">
      <g ref={gaze}><g ref={face} key={`${actor}-${mood}`}>{(smile && ownFace(actor, mood, smile)) || FACES[actor][mood]}</g></g>
    </svg>
  );
});
