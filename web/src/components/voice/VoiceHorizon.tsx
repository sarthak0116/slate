"use client";

import { useEffect, useRef } from "react";
import { pageLight } from "@/components/gl/light";
import { lessMotion } from "@/lib/grow";
import { exampleFrames } from "@/lib/voice";

const STEP = 12; // px from one stroke to the next
const EXAMPLE = exampleFrames().map((f) => f.level / 0.22);

/** A voice laid along the foot of the interview section, edge to edge. It moves only when something moves it: the
 *  page scrolling, the pointer passing over, or the visitor's own voice, which runs outwards from the middle. */
export function VoiceHorizon() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = lessMotion();
    const said: number[] = []; // the visitor's last levels, newest first
    let shown: number[] = [];
    let raf = 0;
    let w = 0;
    let h = 0;
    let ink = "";
    let px = -1e4;

    const draw = () => {
      const n = Math.ceil(w / STEP) + 1;
      const speaking = pageLight.voice > 0;
      if (speaking) said.unshift(pageLight.voice);
      else if (said.length) said.pop();
      if (said.length > n) said.length = n;
      const shift = still ? 0 : (window.innerHeight - el.getBoundingClientRect().top) / 14;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < n; i++) {
        const x = i * STEP;
        const out = Math.round(Math.abs(x - w / 2) / STEP);
        const at = (((i * 1.7 + shift) % EXAMPLE.length) + EXAMPLE.length) % EXAMPLE.length;
        const a = EXAMPLE[Math.floor(at)];
        const rest = (a + (EXAMPLE[(Math.floor(at) + 1) % EXAMPLE.length] - a) * (at % 1)) * 0.34;
        const near = Math.max(0, 1 - Math.abs(x - px) / 150);
        const target = said.length ? (said[out] ?? 0) : rest + near * near * 0.5;
        const now = still ? target : (shown[i] ?? target) + (target - (shown[i] ?? target)) * 0.2;
        shown[i] = now;
        const len = Math.max(0, Math.min(1, now)) * (h - 8);
        ctx.globalAlpha = 0.2 + 0.5 * Math.min(1, now);
        ctx.beginPath();
        ctx.moveTo(x, h - 2);
        ctx.lineTo(x, h - 2 - len);
        ctx.stroke();
      }
    };
    const tick = () => {
      draw();
      raf = requestAnimationFrame(tick);
    };
    const look = () => {
      ink = getComputedStyle(el).color;
      draw();
    };
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      shown = [];
      look();
    });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting && !still) raf = requestAnimationFrame(tick);
    });
    io.observe(el);
    const mo = new MutationObserver(look);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    // The strip lies under the section's words, so it listens to the section.
    const section = el.parentElement!;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "touch") px = e.clientX - el.getBoundingClientRect().left;
    };
    const leave = () => {
      px = -1e4;
    };
    section.addEventListener("pointermove", move);
    section.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      section.removeEventListener("pointermove", move);
      section.removeEventListener("pointerleave", leave);
    };
  }, []);

  return <canvas ref={canvas} className="voice-horizon" aria-hidden="true" />;
}
