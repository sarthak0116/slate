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
  type InterviewListItem,
  type InterviewSession,
  type Mode,
} from "@/lib/interview";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { Marked } from "../../Marks";
import { MicCheck } from "../../voice/MicCheck";
import { AccountOnly } from "../AccountOnly";
import { Scribble } from "../Chalked";
import { shortDate } from "../ContextBar";
import { Slate } from "../Slate";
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
    <div className="iv" data-beside="">
      <Slate
        mood="idle"
        write="guest"
        say={
          <>
            <h1>Practise the interview</h1>
            <p className="slab__lead">
              Slate asks for the role you are aiming at, and you answer out loud or in writing. Each answer gets a score, what it
              did well and what to fix. Weak spots come back first next time, so sessions are kept with an account.
            </p>
            <AccountOnly action="Mock interviews" />
          </>
        }
      />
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

  const word = (on: boolean, label: string, onClick: () => void) => (
    <button key={label} type="button" className="word" aria-pressed={on} onClick={onClick}>
      {on ? <Marked by="circle">{label}</Marked> : label}
    </button>
  );
  return (
    <div className="iv" data-beside="">
      <Slate
        face="beside"
        mood={busy ? "reading" : error ? "missing" : "idle"}
        write={role}
        say={
          <>
            <h1 className="h1--iv">Ask me <Marked by="under">{role}</Marked> questions</h1>
            <p className="slab__lead">One at a time, for as long as you like. You end it when you have had enough.</p>
          </>
        }
      >
        <fieldset className="iv__pick" data-still>
          <legend>Role</legend>
          <div className="words">{INTERVIEW_ROLES.map((r) => word(r === role, r, () => setPicked(r)))}</div>
          {aim && (
            <p>
              {suggested === aim.title
                ? "Set from the role you are aiming at."
                : suggested
                ? `${suggested} is the closest set of questions to ${aim.title}.`
                : `There are no questions for ${aim.title} yet. Pick the closest role.`}
            </p>
          )}
        </fieldset>
        <fieldset className="iv__pick" data-still>
          <legend>I&apos;ll answer</legend>
          <div className="words">
            {word(mode === "text", "In writing", () => setMode("text"))}
            {word(mode === "voice", "Out loud", () => setMode("voice"))}
          </div>
          <p>
            {mode === "voice"
              ? "Your browser measures pace, pauses and filler words. Slate gets those numbers and your words as text, never the sound."
              : "Type your answer the way you would say it."}
          </p>
        </fieldset>
        {error && <p className="is-bad" role="alert">{error}</p>}
        <button type="button" className="sl-btn sl-btn--big" onClick={start} disabled={busy}>
          {busy ? "Getting your first question…" : "Start the interview"}
        </button>
      </Slate>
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
  if (list === "failed") return <p className="iv__side">Slate can&apos;t load your past sessions right now.</p>;
  if (list.length === 0) {
    return (
      <div className="iv__side">
        <h2>Your sessions</h2>
        <p>They will be listed here, with the score of each. Try your microphone while you wait.</p>
        <MicCheck />
      </div>
    );
  }
  const trends = progressByRole(list).filter((r) => r.scores.length > 1);
  return (
    <section className="iv__side" aria-labelledby="past-h">
      <h2 id="past-h">Your sessions</h2>
      {trends.map(({ role, scores }) => (
        <p key={role}>
          {role}: {scores[0].toFixed(1)} the first time, {scores[scores.length - 1].toFixed(1)} the last, over {scores.length}{" "}
          sessions.
        </p>
      ))}
      <ul className="past">
        {list.map((s, i) => (
          <li key={s.id} style={{ "--i": Math.min(i, 10) } as React.CSSProperties}>
            <Link href={`/app/interview?id=${s.id}`}>
              <b>{s.role}</b>
              <span>{s.mode === "voice" ? "Out loud" : "In writing"}, {shortDate(s.createdAt)}</span>
              <strong>
                {!s.ended ? <small>Still open</small> : s.averageScore === null ? <small>No answers</small> : <>{s.averageScore.toFixed(1)} <small>of 5</small></>}
              </strong>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function InterviewSkeleton() {
  return (
    <div className="iv" data-beside="" aria-busy="true" aria-label="Loading">
      <Slate mood="reading" write="loading" say={<Scribble />} />
    </div>
  );
}
