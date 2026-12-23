"use client";

import { useLayoutEffect, type RefObject } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

/** Writes the section's heading in chalk, line by line, when it comes into view. The section holds the stick as `.pen`,
 *  which comes in from its lower right and goes back there. */
export function useWritten(root: RefObject<HTMLElement | null>, start = "top 45%") {
  useLayoutEffect(() => {
    const el = root.current!;
    const mm = gsap.matchMedia(el);
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const h2 = el.querySelector("h2")!;
      const pen = el.querySelector(".pen");
      gsap.set(h2, { clipPath: "inset(0 100% 0 0)" });
      gsap.set(pen, { autoAlpha: 0 });
      ScrollTrigger.create({
        trigger: el,
        start,
        once: true,
        onEnter: () => {
          const split = SplitText.create(h2, { type: "lines" });
          const box = el.getBoundingClientRect();
          const away = { x: box.width * 0.9, y: Math.min(box.height, innerHeight) * 0.9, rotation: 120 };
          const tl = gsap.timeline({ onComplete: () => void split.revert() });
          gsap.set(h2, { clearProps: "clipPath" });
          gsap.set(split.lines, { clipPath: "inset(-10% 100% -20% 0)" });
          tl.set(pen, { ...away, autoAlpha: 1 });
          for (const line of split.lines) {
            const words = document.createRange();
            words.selectNodeContents(line);
            const r = words.getBoundingClientRect();
            const [x, y] = [r.left - box.left, r.top - box.top];
            tl.to(pen, { x, y: y + r.height * 0.7, rotation: 205, duration: 0.26, ease: "power2.inOut" })
              .to(pen, { x: x + r.width, duration: 0.46, ease: "sine.inOut" })
              .to(pen, { keyframes: { y: [0.7, 0.4, 0.85, 0.4, 0.85, 0.55].map((n) => y + r.height * n) }, duration: 0.46, ease: "none" }, "<")
              .fromTo(line, { clipPath: "inset(-10% 100% -20% 0)" }, { clipPath: "inset(-10% -4% -20% 0)", duration: 0.46, ease: "sine.inOut" }, "<");
          }
          tl.to(pen, { ...away, duration: 0.6, ease: "power2.inOut" }).to(pen, { autoAlpha: 0, duration: 0.15 }, "-=0.15");
        },
      });
    });
    return () => mm.revert();
  }, [root, start]);
}
