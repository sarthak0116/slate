"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { aimKey, readAim, type Aim } from "./desk";
import { useMe } from "./me";

const CHANGED = "slate:aim-changed";
let memory: Record<string, string | null> = {}; // when storage is blocked, the aim lasts for this page only

function read(key: string | null): string | null {
  if (!key) return null;
  if (key in memory) return memory[key];
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  addEventListener("storage", onChange); // another tab
  addEventListener(CHANGED, onChange); // this tab
  return () => {
    removeEventListener("storage", onChange);
    removeEventListener(CHANGED, onChange);
  };
}

/** The role this person is aiming at, shared by the context line, Home, Roles and Interview. */
export function useAim(): { aim: Aim | null; setAim: (aim: Aim | null) => void } {
  const me = useMe();
  const key = me.state === "ready" ? aimKey(me.me.id) : null;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const aim = useMemo(() => readAim(raw), [raw]);
  const setAim = useCallback(
    (next: Aim | null) => {
      if (!key) return;
      const value = next && JSON.stringify({ kind: next.kind, id: next.id, title: next.title, company: next.company });
      try {
        if (value) localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      } catch {
        memory[key] = value;
      }
      dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return { aim, setAim };
}

/** Signing out leaves no trace of the role on a shared computer. */
export function forgetAims() {
  memory = {};
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("slate:aim:")) localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was kept
  }
}
