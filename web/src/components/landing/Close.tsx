"use client";

import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Mood } from "@/lib/chalk";
import { useMedia } from "../gl/theme";
import { Face } from "./Face";

/** The page ends where it began, on the slate. */
export function Close() {
  const root = useRef<HTMLElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [mood, setMood] = useState<Mood>("idle");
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
            <a className="ln-btn ln-btn--big" href="/start">Start with your resume</a>
          </div>
          <Face actor="playful" mood={mood} still={reduced} />
        </div>
      </div>
      <div className="ln-wrap close__rail">
        <p>© 2026 Slate</p>
        <nav aria-label="Footer">
          <a href="#fit">Fit</a><a href="#drafts">Drafts</a><a href="#interview">Interview</a><a href="#promises">Promises</a><a href="#questions">Questions</a><a href="/signin">Sign in</a>
        </nav>
      </div>
    </footer>
  );
}
