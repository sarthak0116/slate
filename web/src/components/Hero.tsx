"use client";

import { Fragment, useCallback, useRef, useState } from "react";
import type { Mood } from "@/lib/chalk";
import { Chalk } from "./Chalk";
import { SceneCanvas } from "./gl/SceneCanvas";
import { HERO_BLEED, HeroScene, cardWords, newHeroInput, type HeroInput } from "./gl/HeroScene";
import { useMedia, usePalette } from "./gl/theme";
import { LightField } from "./LightField";

/** The six agents' work in one sentence, in the order of the scene's cards: each part is underlined while its card
 *  works, and pointing at a part calls its card. */
const JOBS = [
  "finds the skills it proves",
  "matches them to a role",
  "stops claims it can’t back",
  "drafts for your approval",
  "runs a mock interview",
  "plans what to learn",
];

/** What Chalk does while each card works: the card's own job. */
const MOODS: Mood[] = ["reading", "backed", "missing", "waiting", "listening", "idle"];

export function Hero() {
  const palette = usePalette();
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [choice, setPaused] = useState<boolean | null>(null);
  const paused = choice ?? reduced;
  const input = useRef<HeroInput>(newHeroInput());
  const [step, setStep] = useState(0);
  const onStep = useCallback((i: number) => setStep(i), []);

  const show = (i: number) => {
    input.current.command = { to: i, hold: 4000 };
  };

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
              <h1 id="hero-h">
                {/* Each word rises out of its own line on the first paint (CSS, so it never waits for a script). */}
                {"Placement prep app for students".split(" ").map((w, i) => (
                  <Fragment key={w}>
                    {i > 0 && " "}
                    <span className="word"><span style={{ "--i": i } as React.CSSProperties}>{w}</span></span>
                  </Fragment>
                ))}
              </h1>
              <p className="hero__lead">
                Upload your resume. Slate{" "}
                {JOBS.map((job, i) => (
                  <Fragment key={job}>
                    {i > 0 && (i === JOBS.length - 1 ? " and " : ", ")}
                    <span className="job" data-on={i === step || undefined} onPointerEnter={() => show(i)} onPointerDown={() => show(i)}>{job}</span>
                  </Fragment>
                ))}
                .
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
            <SceneCanvas product bleed={HERO_BLEED} still={{ name: "hero", width: 1280, height: 536, narrow: "(max-width: 795px)" }} label="A resume with six glass cards circling it. Each card in turn comes forward and the resume shows its job: skills found, role match, a stopped claim, a draft waiting for approval, an interview follow-up and the next skill to learn.">
              {palette && <HeroScene palette={palette} paused={paused} reduced={reduced} input={input} onStep={onStep} />}
            </SceneCanvas>
            <p id="hero-step" className="sr-only" aria-live="polite">
              {cardWords(step)}
            </p>
            <Chalk mood={MOODS[step]} still={paused} roams={false} className="hero__chalk" />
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
