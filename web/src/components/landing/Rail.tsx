"use client";

import { useState } from "react";
import { ChalkMark } from "../Chalk";
import { ThemeSwitch } from "../ThemeSwitch";

const LINKS = [["fit", "Fit"], ["drafts", "Drafts"], ["interview", "Interview"], ["questions", "Questions"]];

/** The slate's top rail, which stays as the page's header. */
export function Rail() {
  const [open, setOpen] = useState(false);
  return (
    <header className="rail" data-open={open || undefined}>
      <div className="ln-wrap rail__in">
        <a className="skip-link" href="#top">Skip to content</a>
        <a className="nav__logo rail__name" href="#top" translate="no"><ChalkMark />Slate</a>
        <nav id="rail-links" className="rail__links" aria-label="Main" onClick={(e) => (e.target as Element).closest("a") && setOpen(false)}>
          {LINKS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          <a className="rail__signin" href="/signin">Sign in</a>
          <span className="rail__theme"><ThemeSwitch /></span>
        </nav>
        <div className="rail__do">
          <ThemeSwitch />
          <a className="rail__wide" href="/signin">Sign in</a>
          <a className="ln-btn ln-btn--rail" href="/start">Start with your resume</a>
          <button type="button" className="rail__menu" aria-expanded={open} aria-controls="rail-links" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
        </div>
      </div>
    </header>
  );
}
