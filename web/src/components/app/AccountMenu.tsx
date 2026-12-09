"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useMe } from "@/lib/me";
import { ThemeSwitch } from "../ThemeSwitch";

type MenuState = { open: boolean; setOpen: (open: boolean) => void };

const MenuContext = createContext<MenuState>({ open: false, setOpen: () => {} });

/** Lets other parts of the shell (a lock) open the account menu. */
export function AccountMenuProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <MenuContext value={{ open, setOpen }}>{children}</MenuContext>;
}

export function useAccountMenu(): MenuState {
  return useContext(MenuContext);
}

/** The slim bar's account button and its menu: who you are (from `/v1/me`) and, on a phone, the theme. */
export function AccountMenu() {
  const me = useMe();
  const { open, setOpen } = useAccountMenu();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, setOpen]);

  if (me.state !== "ready") return null;
  const guest = me.me.isAnonymous;
  const name = guest ? "Guest" : (me.me.email ?? "Account");

  return (
    <div className="account-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="account"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen(!open)}
      >
        <span className="account__face" data-guest={guest ? "" : undefined} aria-hidden="true">
          {guest ? "G" : name.charAt(0).toUpperCase()}
        </span>
        <span className="account__name">
          <span className="sr-only">Account: </span>
          {name}
        </span>
        <svg className="account__chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 4.5 6 7.5l3-3" />
        </svg>
      </button>
      <section id="account-menu" className="menu" aria-label="Account menu" ref={panel} tabIndex={-1} hidden={!open}>
        <div className="menu__who">
          <p className="menu__name">{name}</p>
          <p className="menu__id">ID {me.me.id}</p>
        </div>
        <div className="menu__row menu__theme">
          Theme
          <ThemeSwitch />
        </div>
      </section>
    </div>
  );
}
