"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAim } from "@/lib/aim";
import { ApiError, apiFetch } from "@/lib/api";
import {
  closestRole,
  INTERVIEW_ROLES,
  progressByRole,
  scoreLabel,
  type InterviewListItem,
  type InterviewSession,
  type Mode,
} from "@/lib/interview";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { Chalk } from "../../Chalk";
import { MicCheck } from "../../voice/MicCheck";
import { RadioPills } from "../../RadioPills";
import { AccountOnly } from "../AccountOnly";
import { shortDate } from "../ContextBar";
import { Session } from "./Session";

/** The Interview place: one session (`?id=`), or the form that starts one beside the sessions so far. */
export function InterviewPlace() {
  const me = useMe();
  const id = useSearchParams().get("id");
  const router = useRouter();
  // The session just started, so opening it needs no second request.
  const [held, setHeld] = useState<InterviewSession | null>(null);

  if (me.state !== "ready") return <InterviewSkeleton />;
  if (me.me.isAnonymous) return <GuestInterview />;
  if (id) return <Session key={`${me.me.id}:${id}`} id={id} token={me.token} initial={held?.id === id ? held : null} />;
  return (
    <Setup
      key={me.me.id}
      token={me.token}
      onStarted={(s) => {
        setHeld(s);
        router.push(`/app/interview?id=${s.id}`);
      }}
    />
  );
}

/** A guest can't keep sessions, but can hear what one measures. */
function GuestInterview() {
  return (
    <div className="iv">
      <div className="iv__main">
        <h1 className="t-h2">Interview</h1>
        <p className="place__text">
          Practise for the role you are aiming at, out loud or in writing. Each answer gets a score, what it did well and
          what to fix. Weak spots come back first next time, so sessions are kept with an account.
        </p>
        <AccountOnly action="Mock interviews" />
      </div>
      <MicCheck />
    </div>
  );
}

function Setup({ token, onStarted }: { token: string; onStarted: (s: InterviewSession) => void }) {
  const { aim } = useAim();
  const pinned = usePinnedResume();
  const suggested = closestRole(aim?.title);
  const [picked, setPicked] = useState<string | null>(null);
  const role = picked ?? suggested ?? INTERVIEW_ROLES[0];
  const [mode, setMode] = useState<Mode>("text");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const session = await apiFetch<InterviewSession>("/v1/interview/mock", token, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetRole: role, mode, resumeId: pinned.state === "ready" ? pinned.pinnedId : null }),
      });
      onStarted(session);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Slate couldn't start the interview.");
      setBusy(false);
    }
  };

  return (
    <div className="iv">
      <div className="iv__main">
        <div className="iv__who">
          <Chalk mood={busy ? "reading" : error ? "missing" : "idle"} />
          <h1 className="t-h2">Interview</h1>
        </div>
        <p className="place__text">One question at a time, for as long as you like. You end it when you have had enough.</p>
        <fieldset className="iv__set">
          <legend>Role</legend>
          <div className="chips__list">
            {INTERVIEW_ROLES.map((r) => (
              <button key={r} type="button" className="chip" aria-pressed={r === role} onClick={() => setPicked(r)}>
                {r}
              </button>
            ))}
          </div>
          {aim && (
            <p className="muted t-small">
              {suggested === aim.title
                ? "Set from the role you are aiming at."
                : suggested
                ? `${suggested} is the closest set of questions to ${aim.title}.`
                : `There are no questions for ${aim.title} yet. Pick the closest role.`}
            </p>
          )}
        </fieldset>
        <div className="iv__set">
          <p className="iv__legend">How you answer</p>
          <RadioPills
            legend="How you answer"
            options={[
              { value: "text", label: "In writing" },
              { value: "voice", label: "Out loud" },
            ]}
            value={mode}
            onChange={(v) => setMode(v as Mode)}
            className="iv__mode"
          />
          <p className="muted t-small">
            {mode === "voice"
              ? "Your browser measures pace, pauses and filler words. Slate gets those numbers and your words as text, never the sound."
              : "Type your answer the way you would say it."}
          </p>
        </div>
        {error && (
          <p className="role__error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn--primary" onClick={start} disabled={busy}>
          {busy ? "Getting your first question…" : "Start the interview"}
        </button>
      </div>
      <Past token={token} />
    </div>
  );
}

function Past({ token }: { token: string }) {
  const [list, setList] = useState<InterviewListItem[] | null | "failed">(null);
  useEffect(() => {
    let live = true;
    apiFetch<InterviewListItem[]>("/v1/interview", token).then(
      (l) => live && setList(l),
      () => live && setList("failed"),
    );
    return () => {
      live = false;
    };
  }, [token]);

  if (list === null) return <div className="iv__side" aria-busy="true" aria-label="Loading your sessions" />;
  if (list === "failed") return <p className="iv__side muted">Slate can&apos;t load your past sessions right now.</p>;
  if (list.length === 0) {
    return (
      <div className="iv__side iv__blank">
        <p className="muted">Your sessions will be listed here, with the score of each.</p>
      </div>
    );
  }
  const trends = progressByRole(list).filter((r) => r.scores.length > 1);
  return (
    <section className="iv__side" aria-labelledby="past-h">
      <h2 id="past-h" className="chips__h">
        Your sessions
      </h2>
      {trends.map(({ role, scores }) => (
        <p key={role} className="t-small">
          {role}: {scores[0].toFixed(1)} the first time, {scores[scores.length - 1].toFixed(1)} the last, over {scores.length}{" "}
          sessions.
        </p>
      ))}
      <ul className="drafts-list__rows">
        {list.map((s) => (
          <li key={s.id}>
            <Link className="drafts-list__row" href={`/app/interview?id=${s.id}`}>
              <span className="drafts-list__title">
                {s.role}
                <span className="muted">
                  {" "}
                  · {s.mode === "voice" ? "out loud" : "in writing"} · {shortDate(s.createdAt)}
                </span>
              </span>
              <span className="status">
                <i className={`dot ${s.ended ? "dot--ink" : "dot--wait"}`} aria-hidden="true" />
                {s.ended ? scoreLabel(s.averageScore) : "Still open"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function InterviewSkeleton() {
  return (
    <div className="iv" aria-busy="true" aria-label="Loading">
      <div className="iv__main" aria-hidden="true">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
      </div>
    </div>
  );
}
