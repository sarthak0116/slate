"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import { revealOrder, type Resume } from "@/lib/resume";
import { shownName } from "./Skills";

const MOST = 24;

/** The skills while the resume is read: as the reading reaches a line, the words marked on it fly from the paper to the
 *  slate and turn to chalk. Decorative: what was found is told in full once the reading ends. */
export function Caught({ resume, lines, at }: { resume: Resume; lines: string[]; at: number }) {
  const list = useRef<HTMLUListElement>(null);
  const caught = useRef(0);
  const words = revealOrder(resume)
    .flatMap((name) => resume.skills.filter((s) => s.skill === name && s.line !== null))
    .slice(0, MOST);
  const n = words.filter((s) => s.line! <= at).length;

  useLayoutEffect(() => {
    const items = [...list.current!.children] as HTMLElement[];
    const flying = items.slice(caught.current, n);
    caught.current = n;
    for (const el of flying) {
      el.style.visibility = "visible";
      if (lessMotion()) continue;
      const row = document.querySelector(`.resume__paper [data-line="${el.dataset.from}"]`);
      const word = [...(row?.querySelectorAll("mark") ?? [])].find((m) => m.textContent?.toLowerCase() === el.textContent?.toLowerCase()) ?? row;
      if (!word) continue;
      const [from, to] = [word.getBoundingClientRect(), el.getBoundingClientRect()];
      const top = Math.min(from.top, innerHeight); // a line further down than the window: from its edge
      const board = list.current!.closest(".slab")!.querySelector(".slab__board")!;
      const ink = getComputedStyle(word).color;
      gsap
        .timeline({
          // Ink until it is over the board, chalk from there.
          onUpdate() {
            const [now, area] = [el.getBoundingClientRect(), board.getBoundingClientRect()];
            el.style.color = now.left > area.left && now.right < area.right && now.top > area.top && now.bottom < area.bottom ? "" : ink;
          },
          onComplete: () => gsap.set(el, { clearProps: "transform,color,zIndex" }),
        })
        .fromTo(el, { x: from.left - to.left, scale: from.height / to.height, transformOrigin: "0 0", zIndex: 3 }, { x: 0, scale: 1, duration: 0.62, ease: "power2.inOut" }, 0)
        .fromTo(el, { y: top - to.top }, { y: 0, duration: 0.62, ease: "back.in(1.3)" }, 0)
        .fromTo(el, { rotation: 0 }, { keyframes: { rotation: [0, -7, 4, 0] }, duration: 0.8 }, 0);
    }
  }, [n]);

  return (
    <ul className="caught" ref={list} data-still="" aria-hidden="true">
      {words.map((s) => <li key={s.skill} data-from={s.line}>{shownName(s, lines)}</li>)}
    </ul>
  );
}
