"use client";

import { useRef } from "react";

/** Leans its child toward the pointer; springs back on leave (CSS handles the easing). */
export function Tilt({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const el = ref.current!;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--tx", `${((e.clientY - r.top) / r.height - 0.5) * -8}deg`);
    el.style.setProperty("--ty", `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`);
  };
  const leave = () => {
    ref.current?.style.setProperty("--tx", "0deg");
    ref.current?.style.setProperty("--ty", "0deg");
  };
  return (
    <div ref={ref} className={className} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  );
}
