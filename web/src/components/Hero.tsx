"use client";

import { useCallback, useRef, useState } from "react";
import { SceneCanvas } from "./gl/SceneCanvas";
import { HeroScene, cardWords, newHeroInput, type HeroInput } from "./gl/HeroScene";
import { useMedia, usePalette } from "./gl/theme";
import { LightField } from "./LightField";

export function Hero() {
  const palette = usePalette();
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [choice, setPaused] = useState<boolean | null>(null);
  const paused = choice ?? reduced;
  const input = useRef<HeroInput>(newHeroInput());
  const [step, setStep] = useState(0);
  const onStep = useCallback((i: number) => setStep(i), []);

  // Stage input: any pointer movement or key hands control to the visitor; a horizontal drag
  // spins the ring (vertical drags still scroll the page, so touch-action stays pan-y).
  const drag = useRef<{ id: number; x: number; y: number; on: boolean } | null>(null);
  const touch = () => {
    input.current.last = performance.now();
  };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    touch();
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false };
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    touch();
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        d.on = true;
        input.current.dragging = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (Math.abs(dy) > 10) {
        drag.current = null; // a vertical gesture: let the page scroll
      }
      return;
    }
    input.current.dx += dx;
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    touch();
    if (drag.current?.on) e.currentTarget.releasePointerCapture?.(e.pointerId);
    drag.current = null;
    input.current.dragging = false;
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    touch();
    input.current.command = { rel: e.key === "ArrowRight" ? 1 : -1 };
  };

  return (
    <section className="hero hero--product" aria-labelledby="hero-h">
      <LightField page paused={paused} />
      <div className="wrap">
        <div className="hero-text hero__in">
          <div className="hero__head">
            <div>
              <h1 id="hero-h">Placement prep app for students</h1>
              <p className="hero__lead">
                Upload your resume. Slate shows the skills it proves and how you fit a role, then drafts
                applications checked for 4 kinds of claim: skills, years, grades and degrees.
              </p>
            </div>
            <div className="btn-row">
              <a className="btn btn--primary" href="/start">Start with your resume</a>
              <a className="btn btn--secondary" href="#skills">See the skill scan</a>
            </div>
          </div>
          <div
            className="hero__stage"
            tabIndex={0}
            aria-label="Slate's agents at work on an example resume. Use the left and right arrow keys to step through them."
            aria-describedby="hero-step"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={key}
          >
            <SceneCanvas product still={{ name: "hero", width: 1280, height: 536, narrow: "(max-width: 795px)" }} label="A resume with six glass cards circling it. Each card in turn comes forward and the resume shows its job: skills found, role match, a stopped claim, a draft waiting for approval, an interview follow-up and the next skill to learn.">
              {palette && <HeroScene palette={palette} paused={paused} reduced={reduced} input={input} onStep={onStep} />}
            </SceneCanvas>
            <p id="hero-step" className="sr-only" aria-live="polite">
              {cardWords(step)}
            </p>
            <button
              type="button"
              className="scene-pause"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setPaused(!paused)}
              aria-label={paused ? "Play the animation" : "Pause the animation"}
            >
              {paused ? (
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5v9l7-4.5z" fill="currentColor" /></svg>
              ) : (
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.5h2v9H3zM7 1.5h2v9H7z" fill="currentColor" /></svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
