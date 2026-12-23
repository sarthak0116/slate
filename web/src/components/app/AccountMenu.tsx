"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { authMessage } from "@/lib/authErrors";
import { useGrow } from "@/lib/grow";
import { useMe } from "@/lib/me";
import { forgetAims } from "@/lib/aim";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { actorFor, STYLES, useChalkStyle, type Mood, type Style } from "@/lib/chalk";
import { ChalkFigure } from "../Chalk";
import { ThemeSwitch } from "../ThemeSwitch";

type MenuState = {
  open: boolean;
  /** `from` is what was pressed to open it: the menu grows out of it and shrinks back into it. */
  setOpen: (open: boolean, from?: Element) => void;
  /** Opens the menu on its "Create an account" view (what a lock asks for), out of the button pressed. */
  openUpgrade: (e: React.MouseEvent<HTMLElement>) => void;
  trigger: React.RefObject<Element | null>;
  upgrading: boolean;
  setUpgrading: (upgrading: boolean) => void;
  /** The address a code was sent to, kept here so closing the menu doesn't lose the code step. */
  pendingEmail: string;
  setPendingEmail: (email: string) => void;
};

const MenuContext = createContext<MenuState>({
  open: false,
  setOpen: () => {},
  openUpgrade: () => {},
  trigger: { current: null },
  upgrading: false,
  setUpgrading: () => {},
  pendingEmail: "",
  setPendingEmail: () => {},
});

/** Lets other parts of the shell (a lock) open the account menu. */
export function AccountMenuProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpenState] = useState(false);
  const [upgrading, setUpgrading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const trigger = useRef<Element | null>(null);
  const setOpen = (next: boolean, from?: Element) => {
    if (from) trigger.current = from;
    setOpenState(next);
    // The menu opens on its first view, unless a code is waiting to be entered. It keeps its view while it closes.
    if (next) setUpgrading(pendingEmail !== "");
  };
  const openUpgrade = (e: React.MouseEvent<HTMLElement>) => {
    trigger.current = e.currentTarget;
    setUpgrading(true);
    setOpenState(true);
  };
  return <MenuContext value={{ open, setOpen, openUpgrade, trigger, upgrading, setUpgrading, pendingEmail, setPendingEmail }}>{children}</MenuContext>;
}

export function useAccountMenu(): MenuState {
  return useContext(MenuContext);
}

/** The slim bar's account button and its menu: who you are (from `/v1/me`) and, on a phone, the theme. */
export function AccountMenu() {
  const me = useMe();
  const { open, setOpen, trigger, upgrading, setUpgrading } = useAccountMenu();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const mounted = useGrow(open, panel, trigger);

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
        onClick={(e) => setOpen(!open, open ? undefined : e.currentTarget)}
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
      <section id="account-menu" className="menu" aria-label="Account menu" ref={panel} tabIndex={-1} hidden={!mounted} inert={!open}>
        {!mounted ? null : upgrading && guest ? (
          <Upgrade onBack={() => setUpgrading(false)} />
        ) : (
          <Rows name={name} id={me.me.id} onUpgrade={guest ? () => setUpgrading(true) : undefined} />
        )}
      </section>
    </div>
  );
}

/** The menu's first view, and Settings behind it. It opens on the rows every time, as this goes with the panel. */
function Rows({ name, id, onUpgrade }: { name: string; id: string; onUpgrade?: () => void }) {
  const [settings, setSettings] = useState(false);
  if (settings) return <Settings onBack={() => setSettings(false)} />;
  return (
    <>
      <div className="menu__who">
        <p className="menu__name">{name}</p>
        <p className="menu__id">ID {id}</p>
      </div>
      {onUpgrade && (
        <button type="button" className="menu__row" onClick={onUpgrade}>
          Create an account
        </button>
      )}
      <button type="button" className="menu__row" onClick={() => setSettings(true)}>
        Settings
      </button>
      <div className="menu__row menu__theme">
        Theme
        <ThemeSwitch />
      </div>
      <button type="button" className="menu__row" onClick={signOut}>
        Sign out
      </button>
    </>
  );
}

const AUDITION: Mood[] = ["backed", "missing", "idle"];

/** How Chalk behaves, each style acted out: the one picked or pointed at plays a tick, a miss, then stands still. */
function Settings({ onBack }: { onBack: () => void }) {
  const [style, setStyle] = useChalkStyle();
  const [pointed, setPointed] = useState<Style | null>(null);
  const [step, setStep] = useState(0);
  const acting = pointed ?? style;
  const audition = (next: Style | null) => {
    setPointed(next);
    if ((next ?? style) !== acting) setStep(0);
  };
  useEffect(() => {
    if (step === AUDITION.length - 1) return;
    const timer = setTimeout(() => setStep(step + 1), 1900);
    return () => clearTimeout(timer);
  }, [step, acting]);

  return (
    <div className="menu__settings">
      <h2 className="menu__title">Settings</h2>
      <fieldset className="styles">
        <legend>How Chalk behaves</legend>
        {STYLES.map((s) => {
          const mood = s.id === acting ? AUDITION[step] : "idle";
          return (
            <label key={s.id} className="styles__row" onPointerEnter={() => audition(s.id)} onPointerLeave={() => audition(null)}>
              <input
                type="radio"
                name="chalk-style"
                className="sr-only"
                value={s.id}
                checked={s.id === style}
                autoFocus={s.id === style}
                onChange={() => {
                  setStyle(s.id);
                  setStep(0);
                }}
              />
              <ChalkFigure actor={actorFor(s.id, mood)} mood={mood} still={s.id !== acting} />
              <span>
                <span className="styles__name">{s.name}</span>
                <span className="styles__line">{s.line}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <button type="button" className="btn btn--secondary" onClick={onBack}>
        Back
      </button>
    </div>
  );
}

/** Ends the session, then a full load drops every client state (the shell's `/v1/me` answer, caches). */
async function signOut() {
  const auth = createBrowserSupabase().auth;
  // A failed global sign-out (network, 5xx) returns an error and keeps the session: end it in this browser anyway.
  const { error } = await auth.signOut();
  if (error) await auth.signOut({ scope: "local" });
  forgetAims();
  window.location.assign(window.location.origin); // not router.push: a full load is the point
}

/** A guest becomes an account with the same user id: an email code (`updateUser`, then `verifyOtp`) or Google (`linkIdentity`). */
function Upgrade({ onBack }: { onBack: () => void }) {
  const { setOpen, pendingEmail: email, setPendingEmail: setEmail } = useAccountMenu();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    if (email) {
      if (!/^\d{6}$/.test(String(f.get("code") || "").trim())) return setError("Write the 6-digit code from the email.");
    } else if (!/^\S+@\S+\.\S+$/.test(String(f.get("email") || ""))) {
      return setError("Write an email address with an @.");
    }
    setError("");
    setStatus("");
    setBusy(true);
    const supabase = createBrowserSupabase();
    if (!email) {
      const address = String(f.get("email")).trim();
      const { error } = await supabase.auth.updateUser({ email: address });
      setBusy(false);
      if (error) return setStatus(authMessage(error));
      return setEmail(address);
    }
    const { error: failed } = await supabase.auth.verifyOtp({ email, token: String(f.get("code")).trim(), type: "email_change" });
    setBusy(false);
    if (failed) return setStatus(authMessage(failed));
    setEmail("");
    setOpen(false); // the session's new token makes the shell ask `/v1/me` again: same id, no longer a guest
  };

  const google = async () => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    const { error } = await createBrowserSupabase().auth.linkIdentity({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    // On success the browser is already leaving for Google.
    if (error) {
      setBusy(false);
      setStatus(authMessage(error));
    }
  };

  const hint = error ? "upgrade-err" : email ? "upgrade-hint" : undefined;
  const name = email ? "code" : "email";
  return (
    <div className="menu__upgrade">
      <h2 className="menu__title">Create an account</h2>
      <p className="menu__note">Keep everything you have here, under the same ID.</p>
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={google}>
        Continue with Google
      </button>
      <p className="or">or with email</p>
      <form className="stack-4" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor={`upgrade-${name}`}>{email ? "6-digit code" : "Email"}</label>
          {email ? (
            <input key="code" id="upgrade-code" name="code" autoComplete="one-time-code" inputMode="numeric" maxLength={6} autoFocus aria-invalid={error ? true : undefined} aria-describedby={hint} />
          ) : (
            <input key="email" id="upgrade-email" name="email" type="email" autoComplete="email" inputMode="email" spellCheck={false} aria-invalid={error ? true : undefined} aria-describedby={hint} />
          )}
          {error ? (
            <span className="field__hint field__error" id="upgrade-err">{error}</span>
          ) : email ? (
            <span className="field__hint" id="upgrade-hint">We email the code to {email}.</span>
          ) : null}
        </div>
        <button type="submit" className="btn btn--primary" disabled={busy}>{email ? "Confirm" : "Email me a code"}</button>
        <button
          type="button"
          className="btn btn--secondary"
          disabled={busy}
          onClick={email ? () => { setEmail(""); setError(""); setStatus(""); } : onBack}
        >
          {email ? "Use a different email" : "Back"}
        </button>
        <p className="form__status" role="status">{status}</p>
      </form>
    </div>
  );
}
