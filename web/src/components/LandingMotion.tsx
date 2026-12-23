"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

const SETTLE = "power3.out";

/** The landing page's story as it scrolls (DESIGN.md, Motion). It finds the sections by id, so they stay plain markup:
 *  without this, or under reduced motion, every section simply stands finished. */
export function LandingMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger, SplitText);
    // On a slow machine the story skips frames instead of running in slow motion with its words still hidden.
    gsap.ticker.lagSmoothing(0);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      // The thread along the bar: how far down the page you are.
      gsap.fromTo(".nav__read", { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });

      // Headings rise line by line. One already on screen (a reload half way down) is left as it stands.
      const splits = gsap.utils
        .toArray<HTMLElement>("main > .section h2, .closing h2")
        .filter((h) => h.getBoundingClientRect().top > window.innerHeight)
        .map((h) =>
          SplitText.create(h, {
            type: "lines",
            mask: "lines",
            linesClass: "rise",
            autoSplit: true,
            onSplit: (self) =>
              gsap.from(self.lines, {
                yPercent: 115,
                duration: 0.9,
                ease: SETTLE,
                stagger: 0.09,
                scrollTrigger: { trigger: h, start: "top 85%", once: true },
              }),
          }),
        );

      // Answers come up one after the other.
      ScrollTrigger.batch(gsap.utils.toArray<HTMLElement>(".faq__item").filter((el) => el.getBoundingClientRect().top > window.innerHeight), {
        start: "top 92%",
        once: true,
        onEnter: (rows) => gsap.fromTo(rows, { y: 28, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: SETTLE, stagger: 0.08, clearProps: "all" }),
      });
      return () => splits.forEach((s) => s.revert());
    });

    // Depth needs room: a phone gets the words and the answers, not the tilts.
    mm.add("(prefers-reduced-motion: no-preference) and (min-width: 1024px)", () => {
      // The resume lay back as the hero left; the window stands up in its place.
      gsap.fromTo(
        "#fit .app",
        { rotateX: 26, y: 60, scale: 0.94, transformPerspective: 1600, transformOrigin: "50% 100%" },
        { rotateX: 0, y: 0, scale: 1, ease: "power2.out", scrollTrigger: { trigger: "#fit", start: "top 95%", end: "top 25%", scrub: 0.6 } },
      );
      // The dark band opens to the edges of the page.
      gsap.fromTo(
        "#skills",
        { clipPath: "inset(0% 7% 0% 7% round 48px)" },
        { clipPath: "inset(0% 0% 0% 0% round 0px)", ease: "power1.inOut", scrollTrigger: { trigger: "#skills", start: "top 90%", end: "top 10%", scrub: 0.4 } },
      );
      // The draft and the question swing in from the side they stand on.
      const swing = (target: string, section: string, from: number) =>
        gsap.fromTo(
          target,
          { rotateY: from, x: -from * 5, transformPerspective: 1600, transformOrigin: from < 0 ? "100% 50%" : "0% 50%" },
          { rotateY: 0, x: 0, ease: "power2.out", scrollTrigger: { trigger: section, start: "top 90%", end: "top 20%", scrub: 0.6 } },
        );
      swing(".lens-stage", "#drafts", -16);
      swing("#interview .mic", "#interview", 16);
    });

    // The name at the foot: its letters rise out of the line as the page ends, then step up under the pointer.
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const word = document.querySelector<HTMLElement>(".close__word");
      if (!word) return;
      const split = SplitText.create(word, { type: "chars", charsClass: "close__letter", aria: "none" });
      gsap.fromTo(split.chars, { yPercent: 105 }, { yPercent: 0, ease: "power2.out", stagger: 0.12, scrollTrigger: { trigger: ".closing", start: "top 55%", end: "top 5%", scrub: 0.6 } });
      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => split.revert();
      const lift = split.chars.map((c) => gsap.quickTo(c, "y", { duration: 0.5, ease: SETTLE }));
      const move = (e: PointerEvent) => {
        split.chars.forEach((c, i) => {
          const r = c.getBoundingClientRect();
          const near = Math.max(0, 1 - Math.abs(e.clientX - (r.left + r.width / 2)) / (r.width * 1.6));
          lift[i](-near * near * r.height * 0.16);
        });
      };
      const leave = () => lift.forEach((l) => l(0));
      word.addEventListener("pointermove", move);
      word.addEventListener("pointerleave", leave);
      return () => {
        word.removeEventListener("pointermove", move);
        word.removeEventListener("pointerleave", leave);
        split.revert();
      };
    });
    return () => mm.revert();
  }, []);
  return null;
}
