"use client";

import { useLayoutEffect, useRef } from "react";

type Option = { value: string; label: string };

/** A single-choice group of real buttons (role="radio"), so focus lands on something visible.
 *  Arrow keys move the choice; the ink indicator travels to it on a damped spring. */
export function RadioPills({
  legend,
  options,
  value,
  onChange,
  className = "",
}: {
  name?: string;
  legend: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLButtonElement>('[aria-checked="true"]');
      if (!on) return;
      el.style.setProperty("--x", `${on.offsetLeft}px`);
      el.style.setProperty("--y", `${on.offsetTop}px`);
      el.style.setProperty("--w", `${on.offsetWidth}px`);
      el.style.setProperty("--h", `${on.offsetHeight}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  const move = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = options[(i + step + options.length) % options.length];
    onChange(next.value);
    root.current?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus();
  };

  return (
    <div ref={root} className={`roles ${className}`} role="radiogroup" aria-label={legend}>
      <span className="roles__thumb" aria-hidden="true" />
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-value={o.value}
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
