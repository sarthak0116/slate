"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";
import { useMe } from "./me";
import { pickPinned, pinKey, type Resume, type ResumeListItem } from "./resume";
import { createResumeCache, type ResumeCache } from "./resumeCache";
import { createBrowserSupabase } from "./supabase/client";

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
      /** Versions already fetched for this person (they never change). */
      cache: ResumeCache;
      /** One version: from the cache, a request already on its way, or a new request. */
      fetchResume: (id: string) => Promise<Resume>;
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
  const [cache] = useState(createResumeCache);
  const inflight = useRef(new Map<string, Promise<Resume>>()); // "user:id" -> request on its way
  const getResume = useCallback(
    (forUser: string, id: string, forToken: string): Promise<Resume> => {
      const hit = cache.get(forUser, id);
      if (hit) return Promise.resolve(hit);
      const key = `${forUser}:${id}`;
      let request = inflight.current.get(key);
      if (!request) {
        request = apiFetch<Resume>(`/v1/resumes/${id}`, forToken).then((r) => {
          cache.put(forUser, r);
          return r;
        });
        request.finally(() => inflight.current.delete(key)).catch(() => {});
        inflight.current.set(key, request);
      }
      return request;
    },
    [cache],
  );
  const [earlyMissed, setEarlyMissed] = useState(0); // the early load failed: load again with /v1/me's token

  // The newest token for requests, and the person and request they must still match when they answer.
  const tokenRef = useRef(token);
  const userRef = useRef(userId);
  const seq = useRef(0);
  const startedFor = useRef<string | null>(null); // whose list the newest load asks for
  useEffect(() => {
    tokenRef.current = token;
    userRef.current = userId;
  }, [token, userId]);

  const load = useCallback(async (forUser: string, pinId?: string, early?: string) => {
    const mine = ++seq.current;
    startedFor.current = forUser;
    // Before /v1/me answers there is no person to compare with yet; the value below stays hidden until it does.
    const fresh = () => mine === seq.current && (userRef.current ?? forUser) === forUser;
    const forToken = early ?? tokenRef.current;
    if (!forToken) return;
    // Pin the new version before asking for the list, so a retry after a failed load still lands on it.
    if (pinId) writeStored(forUser, pinId);
    // The version pinned last time is most likely the one shown: fetch it alongside the list.
    const likely = readStored(forUser);
    if (likely) getResume(forUser, likely, forToken).catch(() => {}); // gone or unreachable: the page asks again
    try {
      const list = await apiFetch<ResumeListItem[]>("/v1/resumes", forToken);
      if (!fresh()) return; // a newer load, or another person, has taken over
      const pinnedId = pickPinned(list, readStored(forUser));
      writeStored(forUser, pinnedId);
      setLoaded({ userId: forUser, list, pinnedId });
    } catch {
      if (!fresh()) return;
      if (early) {
        // The session's token may be a moment from refreshing: ask again with /v1/me's token, once it has one.
        startedFor.current = null;
        setEarlyMissed((n) => n + 1);
        return;
      }
      setLoaded({ userId: forUser, failed: true });
    }
  }, [getResume]);

  // Ask for the list with the session's own token, alongside /v1/me instead of after it.
  useEffect(() => {
    void createBrowserSupabase()
      .auth.getSession()
      .then(({ data }) => {
        const session = data.session;
        if (session && startedFor.current === null) void load(session.user.id, undefined, session.access_token);
      });
  }, [load]);

  useEffect(() => {
    if (userId && startedFor.current !== userId) void load(userId);
  }, [userId, load, earlyMissed]);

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
        cache,
        fetchResume: (id: string) => getResume(userId, id, token),
      };
    }
  }

  return <PinnedContext value={value}>{children}</PinnedContext>;
}

export function usePinnedResume(): PinnedState {
  return useContext(PinnedContext);
}
