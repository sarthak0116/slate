"use client";

import { useEffect, useState } from "react";

/** Text that types itself out once (about 70 characters a second), for the agent's summary. Screen readers
 *  get the whole text at once; reduced motion shows it whole. */
export function TypedText({ text, type }: { text: string; type: boolean }) {
  const [shown, setShown] = useState(type ? 0 : text.length);

  useEffect(() => {
    if (!type) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setShown(text.length));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const n = Math.min(text.length, Math.floor((now - start) / 14));
      setShown(n);
      if (n < text.length) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [text, type]);

  const typing = shown < text.length;
  return (
    <p className="typed">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, shown)}
        {typing && <span className="typed__caret" />}
      </span>
    </p>
  );
}
