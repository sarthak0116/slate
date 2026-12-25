"use client";

import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Mood } from "@/lib/chalk";
import { useJoy, usePet } from "@/lib/pet";
import { useMedia } from "../gl/theme";
import { PetFace } from "../Pet";
import { Stick } from "./Stick";
import { useWritten } from "./useWritten";

/** The page ends where it began, on the slate. */
export function Close() {
  const root = useRef<HTMLElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [mood, setMood] = useState<Mood>("idle");
  const face = useRef<HTMLButtonElement>(null);
  const hand = usePet(() => [face.current]);
  useWritten(root);
  useJoy(hand.cheer, mood === "backed" && "read to the end", 1500);
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const t = ScrollTrigger.create({ trigger: root.current, start: "top 45%", onToggle: (s) => setMood(s.isActive ? "backed" : "idle") });
    return () => t.kill();
  }, []);
  return (
    <footer className="close" id="contact" aria-labelledby="close-h" ref={root}>
      <div className="close__board">
        <div className="ln-wrap close__in">
          <div>
            <h2 id="close-h">That was one line. Check the rest.</h2>
            <p>Add your resume as a PDF or paste the text. You can start as a guest, with no sign-up.</p>
            <a className="sl-btn sl-btn--big" href="/start">Start with your resume</a>
          </div>
          <PetFace ref={face} hand={hand} mood={mood} still={reduced} />
        </div>
      </div>
      <div className="ln-wrap close__rail">
        <p>© 2026 Slate</p>
        <nav aria-label="Footer">
          <a href="#fit">Fit</a><a href="#drafts">Drafts</a><a href="#interview">Interview</a><a href="#promises">Promises</a><a href="#questions">Questions</a><a href="/signin">Sign in</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a>
        </nav>
      </div>
      <Stick className="pen" />
    </footer>
  );
}
