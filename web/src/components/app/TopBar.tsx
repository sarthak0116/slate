import Link from "next/link";
import { ThemeSwitch } from "../ThemeSwitch";
import { AccountMenu } from "./AccountMenu";

/** The slim bar: the name on the left, the theme and the account on the right. No place words.
 *  `account={false}` is the sign-in page's bar: the name and the theme switch only. */
export function TopBar({ account = true }: { account?: boolean }) {
  return (
    <header className="bar" data-solo={account ? undefined : ""}>
      <div className="wrap bar__in">
        <a className="skip-link" href="#place">Skip to content</a>
        <Link className="nav__logo" translate="no" href="/app">
          <span className="mark" data-mark="dots" aria-hidden="true" />
          Slate
        </Link>
        <div className="bar__actions">
          <ThemeSwitch />
          {account && <AccountMenu />}
        </div>
      </div>
    </header>
  );
}
