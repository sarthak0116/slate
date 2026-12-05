"use client";

import { useLayoutEffect, useRef } from "react";

type Option = { value: string; label: string };

/** Radio group whose thumb springs to the checked option. */
export function Segmented({
  name,
  legend,
  options,
  value,
  onChange,
}: {
  name: string;
  legend: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const root = useRef<HTMLFieldSetElement>(null);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const place = () => {
      const checked = el.querySelector<HTMLLabelElement>("label:has(input:checked)");
      if (!checked) return;
      el.style.setProperty("--x", `${checked.offsetLeft}px`);
      el.style.setProperty("--y", `${checked.offsetTop}px`);
      el.style.setProperty("--w", `${checked.offsetWidth}px`);
      el.style.setProperty("--h", `${checked.offsetHeight}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  return (
    <fieldset ref={root} className="seg">
      <legend className="sr-only">{legend}</legend>
      <span className="seg-thumb" aria-hidden="true" />
      {options.map((o) => (
        <label key={o.value}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
