"use client";

import { useImperativeHandle, useRef, type Ref } from "react";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import { RubberStamp } from "../../RubberStamp";

export type StampHand = {
  /** Up over the page, while the approval is on its way. */
  lift: () => void;
  /** Down on it. Resolves as it touches the page, which is when the page is approved. */
  hit: () => Promise<void>;
  /** Set down again: it was not approved. */
  back: () => void;
};

const UP = { y: -104, rotation: -7, duration: 0.32, ease: "back.out(1.6)" };

/** Where a draft is approved: the stamp stands on the page until it is, and what is there after that is its ink. */
export function Stamp({ ref, approved, disabled, onPress }: { ref: Ref<StampHand>; approved: boolean; disabled: boolean; onPress: () => void }) {
  const ink = useRef<HTMLParagraphElement>(null);
  const stamp = useRef<HTMLButtonElement>(null);

  useImperativeHandle(ref, () => ({
    lift() {
      if (!lessMotion()) gsap.to(stamp.current, UP);
    },
    hit() {
      const [el, mark] = [stamp.current!, ink.current!];
      if (lessMotion()) return Promise.resolve();
      const y = mark.offsetTop + mark.offsetHeight / 2 + 12 - el.offsetTop - el.offsetHeight; // its foot in the middle of its ink
      return new Promise((touched) => {
        gsap
          .timeline({ defaults: { overwrite: "auto" } })
          .set(el, { visibility: "visible" }) // approved, it is put away (app.css), but not before it has left
          .to(el, UP)
          .to(el, { y, duration: 0.12, ease: "power4.in" })
          .add(() => touched())
          .to(el.closest(".paper"), { y: 7, duration: 0.05, repeat: 1, yoyo: true, clearProps: "transform" })
          .to(el, { scaleY: 0.93, transformOrigin: "50% 100%", duration: 0.08, repeat: 1, yoyo: true }, "<")
          .to(el, { y: -120, duration: 0.3, ease: "power2.out" }, "+=0.14")
          .to(el, { x: 520, rotation: 14, duration: 0.55, ease: "power2.in" }, "-=0.08") // behind the slate
          .set(el, { clearProps: "all" });
      });
    },
    back() {
      gsap.to(stamp.current, { y: 0, rotation: 0, duration: 0.5, ease: "bounce.out", clearProps: "transform" });
    },
  }), []);

  return (
    <div className="stand" data-approved={approved || undefined}>
      <p className="stand__ink" ref={ink} aria-hidden={!approved}>Approved <small>by you</small></p>
      <button type="button" className="stand__stamp" ref={stamp} onClick={onPress} disabled={disabled || approved} aria-label="Stamp this version as approved" tabIndex={-1}>
        <RubberStamp />
      </button>
    </div>
  );
}
