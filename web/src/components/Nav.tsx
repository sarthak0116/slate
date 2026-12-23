import { ChalkMark } from "./Chalk";
import { ThemeSwitch } from "./ThemeSwitch";
import { NavLinks } from "./NavLinks";

/** nav-centre (dealt): the name left, four words in the middle, theme, sign-in and the main action right. */
export function Nav({ home = true }: { home?: boolean }) {
  return (
    <header className="nav nav--centre">
      <div className="wrap nav__bar">
        <a className="skip-link" href="#top">Skip to content</a>
        <a className="nav__logo" translate="no" href={home ? "#top" : "/"}>
          <ChalkMark />
          Slate
        </a>
        <NavLinks home={home} />
        <div className="nav__actions">
          <ThemeSwitch />
          <a className="nav__link" href="/signin">Sign in</a>
          <a className="btn btn--primary" href="/start">Start with your resume</a>
        </div>
        <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {home && <i className="nav__read" aria-hidden="true" />}
    </header>
  );
}
