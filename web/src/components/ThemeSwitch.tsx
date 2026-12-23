"use client";

import { useDarkTheme } from "./gl/theme";

/** Light and dark, remembered per browser. The first paint already has the right theme (layout boot). */
function useTheme(): [boolean, () => void] {
  const dark = useDarkTheme();
  const flip = () => {
    const next = !dark;
    const d = document.documentElement;
    const paint = () => {
      d.dataset.theme = next ? "dark" : "light";
      d.dataset.tone = next ? "dark" : "light";
    };
    try {
      localStorage.setItem("slate-theme", next ? "dark" : "light");
    } catch {}
    if (!document.startViewTransition) return paint();
    // The whole page in its new colours fades in over the old one (theme.css).
    d.classList.add("theme-fading");
    const done = () => d.classList.remove("theme-fading");
    document.startViewTransition(paint).finished.then(done, done);
  };
  return [dark, flip];
}

/** The same choice as a line of settings. */
export function ThemeToggle() {
  const [dark, flip] = useTheme();
  return (
    <button type="button" className="toggle" role="switch" aria-checked={dark} onClick={flip}>
      Dark theme
      <i aria-hidden="true" />
    </button>
  );
}

export function ThemeSwitch() {
  const [dark, flip] = useTheme();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className="theme-switch" onClick={flip} aria-label={label} title={label}>
      {dark ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z" />
        </svg>
      )}
    </button>
  );
}
