"use client";

import { useEffect, useRef, type RefObject } from "react";
import { lessMotion } from "@/lib/grow";
import { traceBars, type Frame } from "@/lib/voice";

const BAR = 3;
const GAP = 3;
const REPLAY_MS = 3200;

/** The voice drawn as a strip: one stroke a slice, a dot where there was silence. While `live` it grows from the
 *  left and then runs on; once done, the whole answer fits the width. The pauses are what it is for. */
export function Trace({ frames, live, label, version = 0, replay = false }: {
  frames: RefObject<Frame[]>;
  live: boolean;
  label: string;
  version?: number;
  /** Draw it once from left to right when it first comes into view. */
  replay?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    let raf = 0;
    let done = replay ? 0 : 1; // how much of the strip is drawn
    let ink = "";
    let bars: number[] = [];
    let of: Frame[] | null = null; // the readings `bars` are of, once these no longer change
    let count = 0;
    let h = 0; // its height, measured when all of it is drawn: asking for it on every frame lays the page out each time
    /** Strokes `from` up to `to`, in place of whatever is drawn there. */
    const strokes = (from: number, to: number) => {
      ctx.clearRect(from * (BAR + GAP) - GAP / 2, 0, (to - from) * (BAR + GAP), h);
      for (let i = from; i < to; i++) {
        const level = i < bars.length * done ? bars[i] : 0;
        const tall = Math.max(BAR, level * h);
        ctx.globalAlpha = i < bars.length * done ? (level < 0.08 ? 0.45 : 1) : 0.18;
        ctx.beginPath();
        ctx.roundRect(i * (BAR + GAP), (h - tall) / 2, BAR, tall, BAR / 2);
        ctx.fill();
      }
    };
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio);
      const w = el.clientWidth;
      h = el.clientHeight;
      if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ink ||= getComputedStyle(el).color;
      const fit = Math.floor((w + GAP) / (BAR + GAP));
      const all = frames.current;
      if (live) {
        // A stroke is two readings (a tenth of a second) and the newest stay in view.
        const shown = all.slice(Math.max(0, all.length - (all.length % 2) - fit * 2));
        bars = traceBars(shown, Math.min(fit, Math.ceil(shown.length / 2)));
      } else if (of !== all || count !== fit) {
        bars = traceBars(all, fit);
        [of, count] = [all, fit];
      }
      strokes(0, fit);
    };
    const tick = () => {
      draw();
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || done > 0) return;
        const began = performance.now();
        const run = (now: number) => {
          const was = done;
          done = lessMotion() ? 1 : Math.min(1, Math.max(0.001, (now - began) / REPLAY_MS));
          strokes(Math.floor(bars.length * was), Math.ceil(bars.length * done)); // only those reached since
          if (done < 1) raf = requestAnimationFrame(run);
        };
        raf = requestAnimationFrame(run);
      },
      { threshold: 0.6 },
    );
    if (replay) io.observe(el);
    if (live) tick();
    else draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    const mo = new MutationObserver(() => {
      ink = "";
      draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
    };
  }, [frames, live, version, replay]);

  return <canvas ref={canvas} className="trace" role="img" aria-label={label} />;
}
