"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";

type Box = { left: number; top: number; right: number; bottom: number };

/** From 0 to 1, slow at both ends. */
const smooth = (t: number) => {
  const q = Math.min(1, Math.max(0, t));
  return q * q * (3 - 2 * q);
};
const TURN = 0.16; // the share of a row, at each end, in which the duster moves on to the next one

/** The board can be drawn on. A mouse or a pen leaves chalk; a finger still scrolls the page. */
export function Draw() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const duster = useRef<HTMLSpanElement>(null);
  const ink = useRef<Box | null>(null); // what the drawing covers, in the canvas's own pixels
  const wiping = useRef<gsap.core.Timeline | null>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio);
    let last: { x: number; y: number } | null = null;
    const size = () => {
      const [w, h] = [Math.round(el.clientWidth * dpr), Math.round(el.clientHeight * dpr)];
      if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    };
    // The slate takes its new size a moment after the window does, so it is measured when a line is begun.
    const resized = () => {
      ctx.clearRect(0, 0, el.width, el.height);
      ink.current = null;
      setDrawn(false);
    };
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * el.width) / r.width, y: ((e.clientY - r.top) * el.height) / r.height };
    };
    const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      ctx.strokeStyle = getComputedStyle(el).color;
      ctx.lineWidth = 7 * dpr;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const was = ink.current ?? { left: a.x, top: a.y, right: a.x, bottom: a.y };
      const half = ctx.lineWidth / 2 + 1;
      ink.current = {
        left: Math.min(was.left, a.x - half, b.x - half),
        top: Math.min(was.top, a.y - half, b.y - half),
        right: Math.max(was.right, a.x + half, b.x + half),
        bottom: Math.max(was.bottom, a.y + half, b.y + half),
      };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button) return;
      if (!ink.current) size(); // never under a drawing: it would go
      el.setPointerCapture(e.pointerId);
      last = at(e);
      line(last, last);
      setDrawn(true);
    };
    const up = () => void (last = null);
    const move = (e: PointerEvent) => {
      if (!last) return;
      if (!(e.buttons & 1)) return up(); // the button was let go where the page could not see it
      for (const p of e.getCoalescedEvents?.() ?? [e]) {
        const next = at(p);
        line(last, next);
        last = next;
      }
    };
    addEventListener("resize", resized);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      removeEventListener("resize", resized);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

  /** The duster goes back and forth over the drawing in one curve, and rubs out what is under it and nothing else. */
  const wipe = () => {
    wiping.current?.progress(1);
    const box = ink.current;
    if (!box) return;
    ink.current = null;
    setDrawn(false);
    const el = canvas.current!;
    const pad = duster.current!;
    const ctx = el.getContext("2d")!;
    const [sx, sy] = [el.width / el.clientWidth, el.height / el.clientHeight];
    const [wide, tall] = [pad.offsetWidth, pad.offsetHeight];
    const [w, h] = [(box.right - box.left) / sx, (box.bottom - box.top) / sy];
    const mid = { x: (box.left + box.right) / 2 / sx, y: (box.top + box.bottom) / 2 / sy };

    // Rows overlap a little. A row runs past the drawing at both ends, so the turns are made on clean slate.
    const pitch = tall * 0.9;
    const rows = Math.max(1, Math.ceil((h - tall * 0.95) / pitch) + 1);
    const reach = Math.max(40, (w - wide) / 2) / Math.cos(Math.PI * TURN);
    const place = (p: number) => {
      let row = 0;
      for (let turn = 1; turn < rows; turn++) row += smooth((p - turn + TURN) / (2 * TURN));
      return { x: mid.x - reach * Math.cos(Math.PI * p) - wide / 2, y: mid.y + (row - (rows - 1) / 2) * pitch - tall / 2 };
    };

    const at = { p: 0 };
    let rubbed = 0;
    const rub = () => {
      // In small steps, so a slow frame leaves no gap.
      for (; rubbed < at.p; rubbed = Math.min(at.p, rubbed + 0.02)) {
        const { x, y } = place(rubbed);
        ctx.clearRect(x * sx, y * sy, wide * sx, tall * sy);
      }
      const now = place(at.p);
      ctx.clearRect(now.x * sx, now.y * sy, wide * sx, tall * sy);
      gsap.set(pad, now);
    };
    const time = rows * (0.24 + reach / 3200);
    wiping.current = gsap
      .timeline()
      .set(pad, place(0))
      .fromTo(pad, { autoAlpha: 0, scale: 1.12 }, { autoAlpha: 1, scale: 1, duration: 0.16, ease: "power2.out" })
      .to(at, { p: rows, duration: time, ease: "none", onUpdate: rub }, "<")
      .to(pad, { autoAlpha: 0, scale: 1.12, duration: 0.18, ease: "power2.in" }, "-=0.04");
    if (lessMotion()) wiping.current.progress(1);
  };

  return (
    <>
      <div className="draw__area" aria-hidden="true">
        <canvas ref={canvas} className="draw" />
        <span ref={duster} className="duster" />
      </div>
      <p className="draw__hint">{drawn ? <button type="button" onClick={wipe}>Wipe the slate clean</button> : "It’s a slate. You can draw on it."}</p>
    </>
  );
}
