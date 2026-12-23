"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { PetFigure } from "../Pet";

/** Chalk, standing somewhere on the page. It drops into its place when that comes into view, and what it lands on gives. */
export function Perched({ className = "", on, ...pet }: { className?: string; on?: string } & Omit<React.ComponentProps<typeof PetFigure>, "className">) {
  const spot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const el = spot.current!;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: "top 78%", once: true } });
      tl.fromTo(el, { y: -420, rotation: -14, autoAlpha: 0 }, { y: 0, rotation: 0, duration: 0.55, ease: "power2.in" })
        .to(el, { autoAlpha: 1, duration: 0.12 }, 0)
        .to(el, { scaleY: 0.78, scaleX: 1.14, transformOrigin: "50% 100%", duration: 0.09, ease: "power2.out" })
        .to(el, { scaleY: 1, scaleX: 1, duration: 0.8, ease: "elastic.out(1.2, 0.35)", clearProps: "transform" });
      if (on) tl.fromTo(on, { y: 0 }, { keyframes: { y: [0, 9, -3, 0] }, duration: 0.4 }, 0.55);
    });
    return () => mm.revert();
  }, [on]);
  return <div className={`perched ${className}`.trim()} ref={spot}><PetFigure {...pet} /></div>;
}
