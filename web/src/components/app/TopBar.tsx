import Link from "next/link";
import { ChalkMark } from "../Chalk";
import { ThemeSwitch } from "../ThemeSwitch";
import { AccountMenu } from "./AccountMenu";
import { ContextBar } from "./ContextBar";
import { Places } from "./Places";

/** The sand rail: the name, the five places, the resume and the role in use, the theme and the account.
 *  `account={false}` is the sign-in page's rail: the name and the theme switch only. */
export function TopBar({ account = true }: { account?: boolean }) {
  return (
    <header className="rail" data-solo={account ? undefined : ""}>
      <div className="rail__row">
        <a className="skip-link" href="#place">Skip to content</a>
        <Link className="nav__logo rail__name" translate="no" href="/app">
          <ChalkMark />
          <span>Slate</span>
        </Link>
        {account && <Places />}
        {account && <ContextBar />}
        <div className="rail__end">
          <ThemeSwitch />
          {account && <AccountMenu />}
        </div>
      </div>
    </header>
  );
}
