"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

/** The board can be drawn on. A mouse or a pen leaves chalk; a finger still scrolls the page. */
export function Draw() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const duster = useRef<HTMLSpanElement>(null);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio);
    let last: { x: number; y: number } | null = null;
    let wide = 0;
    const size = () => {
      if (Math.abs(el.clientWidth - wide) < 2) return; // while the slate shrinks, what is drawn stays
      wide = el.clientWidth;
      el.width = el.clientWidth * dpr;
      el.height = el.clientHeight * dpr;
      setDrawn(false);
    };
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr };
    };
    const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
      ctx.strokeStyle = getComputedStyle(el).color;
      ctx.lineWidth = 7 * dpr;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button) return;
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
    size();
    addEventListener("resize", size);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      removeEventListener("resize", size);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

  const wipe = () => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const [w, h] = [el.clientWidth, el.clientHeight];
    const tall = duster.current!.offsetHeight;
    const rows = Math.ceil(h / (tall * 0.8));
    const o = { p: 0 };
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.set(duster.current, { autoAlpha: still ? 0 : 1 });
    gsap.to(o, {
      p: rows,
      duration: still ? 0 : Math.min(1.5, 0.22 * rows),
      ease: "none",
      onUpdate: () => {
        const row = Math.min(rows - 1, Math.floor(o.p));
        const across = row % 2 ? 1 - (o.p - row) : o.p - row;
        gsap.set(duster.current, { x: across * (w - 120), y: row * tall * 0.8 });
        ctx.clearRect(0, 0, el.width, (row * tall * 0.8 * el.height) / h);
      },
      onComplete: () => {
        ctx.clearRect(0, 0, el.width, el.height);
        gsap.set(duster.current, { autoAlpha: 0 });
        setDrawn(false);
      },
    });
  };

  return (
    <>
      <canvas ref={canvas} className="draw" aria-hidden="true" />
      <span ref={duster} className="duster" aria-hidden="true" />
      <p className="draw__hint">{drawn ? <button type="button" onClick={wipe}>Wipe the slate clean</button> : "It’s a slate. You can draw on it."}</p>
    </>
  );
}
