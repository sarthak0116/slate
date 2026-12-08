"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type Palette = {
  dark: boolean;
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  proved: string;
  missing: string;
  invBg: string;
  invInk: string;
  invMuted: string;
  fontText: string;
  fontDisplay: string;
};

function read(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    dark: document.documentElement.dataset.theme === "dark",
    bg: v("--p-bg"),
    surface: v("--p-surface"),
    ink: v("--p-ink"),
    muted: v("--p-muted"),
    accent: v("--p-accent"),
    proved: v("--sl-proved"),
    missing: v("--sl-missing"),
    invBg: v("--p-inv-bg"),
    invInk: v("--p-inv-ink"),
    invMuted: v("--p-inv-muted"),
    fontText: v("--font-funnel-sans") || "sans-serif",
    fontDisplay: v("--font-funnel-display") || "sans-serif",
  };
}

/** The page palette for WebGL materials. Re-reads when the theme flips and once fonts are ready,
 *  so canvas textures are drawn in the page's own faces and colours. */
export function usePalette(): Palette | null {
  const [p, setP] = useState<Palette | null>(null);
  useEffect(() => {
    let alive = true;
    document.fonts.ready.then(() => alive && setP(read()));
    const mo = new MutationObserver(() => setP(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      alive = false;
      mo.disconnect();
    };
  }, []);
  return p;
}

export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** A media query as state, without a render on mount (server renders `false`). */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The current theme as state (set on <html data-theme> by the boot script and the switch). */
export function useDarkTheme() {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => mo.disconnect();
    },
    () => document.documentElement.dataset.theme === "dark",
    () => false,
  );
}
