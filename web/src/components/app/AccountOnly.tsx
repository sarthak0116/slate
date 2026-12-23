"use client";

import { useMe } from "@/lib/me";
import { useAccountMenu } from "./AccountMenu";

/** An account-only action: shown as is to accounts; a guest sees it named, with a lock that opens the account menu. */
export function AccountOnly({ action, children }: { action: string; children?: React.ReactNode }) {
  const me = useMe();
  const { openUpgrade } = useAccountMenu();
  if (me.state !== "ready") return null;
  if (!me.me.isAnonymous) return children;
  return (
    <button type="button" className="sl-btn sl-btn--ink lock" onClick={openUpgrade}>
      <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="6.25" width="9" height="6.25" rx="1.5" />
        <path d="M4.75 6.25V4.5a2.25 2.25 0 0 1 4.5 0v1.75" />
      </svg>
      {action}: Create an account to use this
    </button>
  );
}
