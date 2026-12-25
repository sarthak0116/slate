import Link from "next/link";
import type { ReactNode } from "react";
import { ChalkMark } from "../Chalk";
import { ThemeSwitch } from "../ThemeSwitch";

/** The sand rail: the name, the five places, the resume and the role in use, the theme and the account.
 *  Without an `account` it is the sign-in page's rail: the name and the theme switch only, and none of the app's code. */
export function TopBar({ children, account }: { children?: ReactNode; account?: ReactNode }) {
  return (
    <header className="rail" data-solo={account ? undefined : ""}>
      <div className="rail__row">
        <a className="skip-link" href="#place">Skip to content</a>
        <Link className="nav__logo rail__name" translate="no" href="/app">
          <ChalkMark />
          <span>Slate</span>
        </Link>
        {children}
        <div className="rail__end">
          <ThemeSwitch />
          {account}
        </div>
      </div>
    </header>
  );
}
