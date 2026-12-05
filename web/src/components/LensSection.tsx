"use client";

import { useCallback, useRef, useState } from "react";
import { SceneCanvas } from "./gl/SceneCanvas";
import { CLAIM_COUNT, LensScene, type Claim, type LensDrive, type LensPick, type LensPointer } from "./gl/LensScene";
import { useMedia, usePalette } from "./gl/theme";

const KEY_HOLD = 6000; // ms the director waits after an arrow key

export function LensSection() {
  const palette = usePalette();
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const pointer = useRef<LensPointer>({ x: 0, y: 0, active: false, last: -1e9 });
  const pick = useRef<LensPick>({ index: -1, until: 0 });
  const [claim, setClaim] = useState<Claim | null>(null);
  const [drive, setDrive] = useState<LensDrive>({ mode: "auto", index: -1 });
  const onRead = useCallback((c: Claim | null) => setClaim(c), []);
  const onDrive = useCallback((d: LensDrive) => setDrive(d), []);

  // Keyboard: arrow keys step the lens from claim to claim and pause the walk for 6 s.
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    pointer.current = { ...pointer.current, active: false };
    const from = pick.current.index >= 0 ? pick.current.index : Math.max(0, drive.index);
    pick.current = { index: (from + step + CLAIM_COUNT) % CLAIM_COUNT, until: performance.now() + KEY_HOLD };
  };

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    pointer.current = {
      x: ((e.clientX - r.left) / r.width) * 2 - 1,
      y: -(((e.clientY - r.top) / r.height) * 2 - 1),
      active: true,
      last: performance.now(),
    };
  };

  const tally = drive.mode === "tally";
  const state = tally ? "missing" : claim ? (claim.backed ? "backed" : "missing") : "idle";
  const who =
    drive.mode === "auto" && drive.index >= 0
      ? `Checking claim ${drive.index + 1} of ${CLAIM_COUNT}`
      : drive.mode === "user"
        ? "You’re checking"
        : null;

  return (
    <section className="section" id="drafts" aria-labelledby="drafts-h">
      <div className="wrap">
        <div className="section-head">
          <h2 id="drafts-h">The app checks every claim in your draft</h2>
        </div>
        <div className="grid lens-grid">
          <div className="span-5 lens-copy">
            <p className="t-lead">Move the lens across the draft. Slate checks each claim against your resume, and a draft with an unbacked claim cannot be approved.</p>
            <div className="lens-read" data-state={state} aria-live="polite">
              {who && <p>{who}</p>}
              {tally ? (
                <>
                  <p className="lens-read__verdict">
                    <i aria-hidden="true" />
                    3 backed, 2 not on your resume.
                  </p>
                  <p>This draft can&rsquo;t be approved yet.</p>
                </>
              ) : (
                <>
                  <p className="lens-read__verdict">
                    <i aria-hidden="true" />
                    {claim ? (claim.backed ? "Backed by your resume" : "Not on your resume") : "Move the lens over a claim"}
                  </p>
                  {claim && <q>{claim.text}</q>}
                  {claim && <p>{claim.note}</p>}
                </>
              )}
            </div>
          </div>
          <div
            className="span-7 lens-stage"
            onPointerMove={move}
            onPointerDown={move}
            onPointerLeave={() => (pointer.current = { ...pointer.current, active: false, last: performance.now() })}
            onKeyDown={key}
            tabIndex={0}
            aria-label="Draft under the lens. Use the arrow keys to move the lens from claim to claim."
          >
            <SceneCanvas still={{ name: "lens", width: 737, height: 554 }} label="A cover note draft under a glass lens. Claims the resume backs get a teal underline; claims it does not back get a red strike line.">
              {palette && <LensScene palette={palette} pointer={pointer} pick={pick} reduced={reduced} onRead={onRead} onDrive={onDrive} />}
            </SceneCanvas>
          </div>
        </div>
      </div>
    </section>
  );
}
