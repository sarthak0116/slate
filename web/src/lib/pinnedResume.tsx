"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";
import { useMe } from "./me";
import { pickPinned, pinKey, type ResumeListItem } from "./resume";

export type PinnedState =
  | { state: "loading" }
  | { state: "error"; retry: () => void }
  | {
      state: "ready";
      list: ResumeListItem[];
      pinnedId: string | null;
      pin: (id: string) => void;
      /** Reloads the version list; pins `pinId` once it is in the list (after a new resume or a review). */
      refresh: (pinId?: string) => Promise<void>;
      token: string;
      userId: string;
    };

type Loaded = { userId: string; list: ResumeListItem[]; pinnedId: string | null } | { userId: string; failed: true };

const PinnedContext = createContext<PinnedState>({ state: "loading" });

function readStored(userId: string): string | null {
  try {
    return localStorage.getItem(pinKey(userId));
  } catch {
    return null; // storage blocked: fall back to the newest version
  }
}

function writeStored(userId: string, id: string | null) {
  try {
    if (id) localStorage.setItem(pinKey(userId), id);
    else localStorage.removeItem(pinKey(userId));
  } catch {
    // storage blocked: the pin lasts for this page only
  }
}

/** The resume version pinned for the whole app, and the person's version list (`GET /v1/resumes`). */
export function PinnedResumeProvider({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const userId = me.state === "ready" ? me.me.id : null;
  const token = me.state === "ready" ? me.token : null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // The newest token for requests, and the person and request they must still match when they answer.
  const tokenRef = useRef(token);
  const userRef = useRef(userId);
  const seq = useRef(0);
  useEffect(() => {
    tokenRef.current = token;
    userRef.current = userId;
  }, [token, userId]);

  const load = useCallback(async (forUser: string, pinId?: string) => {
    const mine = ++seq.current;
    const fresh = () => mine === seq.current && userRef.current === forUser;
    const forToken = tokenRef.current;
    if (!forToken) return;
    // Pin the new version before asking for the list, so a retry after a failed load still lands on it.
    if (pinId) writeStored(forUser, pinId);
    try {
      const list = await apiFetch<ResumeListItem[]>("/v1/resumes", forToken);
      if (!fresh()) return; // a newer load, or another person, has taken over
      const pinnedId = pickPinned(list, readStored(forUser));
      writeStored(forUser, pinnedId);
      setLoaded({ userId: forUser, list, pinnedId });
    } catch {
      if (!fresh()) return;
      setLoaded({ userId: forUser, failed: true });
    }
  }, []);

  useEffect(() => {
    if (userId) void load(userId);
  }, [userId, load]);

  const pin = useCallback((id: string) => {
    setLoaded((prev) => {
      if (!prev || "failed" in prev || !prev.list.some((r) => r.id === id)) return prev;
      writeStored(prev.userId, id);
      return { ...prev, pinnedId: id };
    });
  }, []);

  let value: PinnedState = { state: "loading" };
  // An answer for anyone but the current person is never shown.
  if (userId && token && loaded?.userId === userId) {
    if ("failed" in loaded) {
      value = { state: "error", retry: () => void load(userId) };
    } else {
      value = {
        state: "ready",
        list: loaded.list,
        pinnedId: loaded.pinnedId,
        pin,
        refresh: (pinId?: string) => load(userId, pinId),
        token,
        userId,
      };
    }
  }

  return <PinnedContext value={value}>{children}</PinnedContext>;
}

export function usePinnedResume(): PinnedState {
  return useContext(PinnedContext);
}
