"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Trouble } from "@/components/app/Trouble";
import { ApiError, apiFetch } from "./api";
import { SmileContext, type Point } from "./smile";
import { createBrowserSupabase } from "./supabase/client";
import type { Goal } from "./welcome";

export type Me = {
  id: string;
  email: string | null;
  isAnonymous: boolean;
  /** False until Slate has met this person (components/welcome). */
  welcomed?: boolean;
  name?: string | null;
  goal?: Goal | null;
  /** The mouth they drew on Slate's face. */
  smile?: Point[] | null;
};
export type MeState = { state: "loading" } | { state: "ready"; me: Me; token: string } | { state: "error"; retry: () => void };

const MeContext = createContext<MeState>({ state: "loading" });
const UpdateMe = createContext<(me: Me) => void>(() => {});

/** Who the app thinks you are: the API's `/v1/me` for the session's current access token. */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<MeState>({ state: "loading" });

  useEffect(() => {
    const supabase = createBrowserSupabase();
    let token: string | null = null; // the session's current access token
    let userId: string | null = null;
    let refreshed = false; // a 401 has already been answered by a refresh, and its token is not yet confirmed

    const load = async (forToken: string) => {
      try {
        const me = await apiFetch<Me>("/v1/me", forToken);
        if (forToken !== token) return; // a newer session has taken over: this answer is stale
        refreshed = false;
        setState({ state: "ready", me, token: forToken });
      } catch (e) {
        if (forToken !== token) return;
        if (e instanceof ApiError && e.status === 401) {
          // The token may only be a moment ahead of the API's clock, or just expired: refresh once and ask again.
          // A new token reaches the auth listener below, which loads it; the same token is asked again here.
          if (!refreshed) {
            refreshed = true;
            const { data, error } = await supabase.auth.refreshSession();
            if (!error && data.session) {
              if (data.session.access_token === forToken) return load(forToken);
              return;
            }
          }
          // The API still refuses this session: end it in this tab, then a full load drops every client state.
          await supabase.auth.signOut({ scope: "local" });
          window.location.replace("/signin");
          return;
        }
        setState({
          state: "error",
          retry: () => {
            if (!token) return;
            setState({ state: "loading" });
            void load(token);
          },
        });
      }
    };

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const next = session?.access_token ?? null;
      if (next === token) return;
      token = next;
      // Another person (or nobody): drop the old answer at once, so it is never shown for them.
      if ((session?.user.id ?? null) !== userId) {
        userId = session?.user.id ?? null;
        setState({ state: "loading" });
      }
      if (!next) {
        // This tab has no session (it ended in another tab or page): sign in again. After a sign-out
        // here (SIGNED_OUT), whoever signed out decides where the tab goes.
        if (event === "INITIAL_SESSION") window.location.replace("/signin");
        return;
      }
      // Supabase asks that this callback not wait on its own calls, so the fetch starts after it returns.
      setTimeout(() => void load(next), 0);
    });

    return () => {
      token = null;
      data.subscription.unsubscribe();
    };
  }, []);

  const update = useCallback((me: Me) => setState((was) => (was.state === "ready" && was.me.id === me.id ? { ...was, me } : was)), []);

  return (
    <MeContext value={state}>
      <UpdateMe value={update}>
        <SmileContext value={(state.state === "ready" && state.me.smile) || null}>{children}</SmileContext>
      </UpdateMe>
    </MeContext>
  );
}

export function useMe(): MeState {
  return useContext(MeContext);
}

/** Puts in what the API has just answered about this person, without asking again. */
export function useUpdateMe(): (me: Me) => void {
  return useContext(UpdateMe);
}

/** The place's content, shown while `/v1/me` answers (each place shows its own loading state and nothing private
 *  until then); the server error and a retry if it can't. The place is always rendered, so Next can prerender it. */
export function MeGate({ children }: { children: React.ReactNode }) {
  const me = useMe();
  return (
    <>
      {me.state === "error" && <Trouble onRetry={me.retry}>Slate can&apos;t reach its server right now.</Trouble>}
      <div hidden={me.state === "error"}>{children}</div>
    </>
  );
}
