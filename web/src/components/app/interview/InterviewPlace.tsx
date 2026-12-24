"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { useAim } from "@/lib/aim";
import { ApiError, apiFetch } from "@/lib/api";
import {
  INTERVIEW_ROLES,
  progressByRole,
  startBody,
  type InterviewListItem,
  type InterviewSession,
  type Way,
} from "@/lib/interview";
import { useMe } from "@/lib/me";
import { usePinnedResume } from "@/lib/pinnedResume";
import { findSpeech } from "@/lib/useVoice";
import { MicCheck } from "../../voice/MicCheck";
import { AccountOnly } from "../AccountOnly";
import { Scribble } from "../Chalked";
import { shortDate } from "../ContextBar";
import { Slate } from "../Slate";
import { Marked } from "../../Marks";
import { NO_WORDS } from "./Answer";
import { ConfirmDelete } from "./ConfirmDelete";
import { ON_THE_LINE, ScoreLine } from "./ScoreLine";
import { Session } from "./Session";

/** The Interview place: one session (`?id=`), or the form that starts one beside the sessions so far. */
export function InterviewPlace() {
  const me = useMe();
  const params = useSearchParams();
  const id = params.get("id");
  const router = useRouter();
  // The session just started, so opening it needs no second request. Dropped once it is open: opened again, it has moved on.
  const [held, setHeld] = useState<InterviewSession | null>(null);

  if (me.state !== "ready") return <InterviewSkeleton />;
  if (me.me.isAnonymous) return <GuestInterview />;
  if (id) return <Session key={`${me.me.id}:${id}`} id={id} call={params.has("call")} token={me.token} initial={held?.id === id ? held : null} onOpened={() => setHeld(null)} />;
  return (
    <Setup
      key={me.me.id}
      token={me.token}
      onStarted={(s, call) => {
        setHeld(s);
        router.push(`/app/interview?id=${s.id}${call ? "&call=1" : ""}`);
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

const AIMED = "aimed"; // the job aimed at, among the roles by name

const WAYS: { way: Way; name: string; icon: string; what: string; start: string }[] = [
  {
    way: "call",
    name: "Video call",
    icon: "M3 7.5h11.5v9.5H3zM14.5 11l6-3.5v9l-6-3.5",
    what: "Slate asks aloud and listens, with your camera on. No video is recorded.",
    start: "Start the video call",
  },
  {
    way: "voice",
    name: "Out loud",
    icon: "M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3",
    what: "Speak one answer at a time, and check the words before you send them.",
    start: "Start the interview",
  },
  {
    way: "text",
    name: "In writing",
    icon: "M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5",
    what: "Type your answers. No camera or microphone.",
    start: "Start the interview",
  },
];

function Setup({ token, onStarted }: { token: string; onStarted: (s: InterviewSession, call: boolean) => void }) {
  const { aim } = useAim();
  const pinned = usePinnedResume();
  const [picked, setPicked] = useState<string | null>(null); // a role by name; null is the job aimed at
  const job = picked === null ? aim : null;
  const role = job?.title ?? picked ?? INTERVIEW_ROLES[0];
  const [noWords, setNoWords] = useState(false);
  useEffect(() => {
    let live = true;
    void findSpeech().then((s) => live && setNoWords(s.how === "none"));
    return () => {
      live = false;
    };
  }, []);
  const [way, setWay] = useState<Way>("call");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const session = await apiFetch<InterviewSession>("/v1/interview/mock", token, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(startBody(job, role, way === "text" ? "text" : "voice", pinned.state === "ready" ? pinned.pinnedId : null)),
      });
      onStarted(session, way === "call");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Slate couldn't start the interview.");
      setBusy(false);
    }
  };

  const { what, start: begin } = WAYS.find((w) => w.way === way)!;
  return (
    <div className="iv" data-beside="">
      <Slate
        face="beside"
        mood={busy ? "reading" : error ? "missing" : "idle"}
        write="setup"
        say={
          <>
            <h1 className="h1--iv">Practise the interview</h1>
            <div className="iv__role">
              <label htmlFor="iv-role">Role</label>
              <select id="iv-role" value={job ? AIMED : role} onChange={(e) => setPicked(e.target.value === AIMED ? null : e.target.value)} disabled={busy}>
                {aim && <option value={AIMED}>{aim.title}, {aim.company}</option>}
                {INTERVIEW_ROLES.map((r) => <option key={r}>{r}</option>)}
              </select>
              <p className="bit__hint">
                {job ? "The questions come from this job and your resume." : <>To practise for one real job, aim at it in <Link href="/app/roles">Roles</Link>.</>}
              </p>
            </div>
          </>
        }
      >
        <fieldset className="pick" disabled={busy}>
          <legend>How will you answer?</legend>
          <div className="pick__ways">
            {WAYS.map((w) => (
              <label key={w.way} className="pick__one">
                <input type="radio" name="way" checked={w.way === way} onChange={() => setWay(w.way)} />
                <svg viewBox="0 0 24 24" className="chk" aria-hidden="true"><path d={w.icon} /></svg>
                <span>{w.way === way ? <Marked by="under">{w.name}</Marked> : w.name}</span>
              </label>
            ))}
          </div>
          <p className="bit__hint" role="status">{what}</p>
          <p className="bit__hint">
            Ten questions. Google’s Gemini reads your answers to ask about what you said.
            {way !== "text" && " A voice service reads the questions aloud. Change the voice at any time."}
          </p>
        </fieldset>
        <div className="iv__start" data-still>
          {error && <p className="is-bad" role="alert">{error}</p>}
          {noWords && way !== "text" && <p className="bit__hint">{NO_WORDS} Here, Slate asks aloud and you type.</p>}
          <button type="button" className="sl-btn sl-btn--big" onClick={start} disabled={busy}>{busy ? "Getting your questions ready…" : begin}</button>
        </div>
      </Slate>
      <Past token={token} />
    </div>
  );
}

const SHOWN = 6;

function Past({ token }: { token: string }) {
  const [list, setList] = useState<InterviewListItem[] | null | "failed">(null);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<string | null>(null); // the session that may be deleted
  const [kept, setKept] = useState<string | null>(null); // so that its button has the focus again
  const [gone, setGone] = useState(false);
  const [over, setOver] = useState<string | null>(null); // the one pointed at in the list, for the line
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let live = true;
    apiFetch<InterviewListItem[]>("/v1/interview", token).then(
      (l) => live && setList(l.filter((s) => !s.ended || s.averageScore !== null)), // one ended unanswered says nothing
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
  const trends = progressByRole(list).filter((r) => r.sessions.length > 1);
  return (
    <section className="iv__side" aria-labelledby="past-h">
      <h2 id="past-h" ref={title} tabIndex={-1}>Your sessions</h2>
      <p className="sr-only" role="status">{gone && "Session deleted."}</p>
      {trends.map(({ role, sessions }, i) => {
        const [first, last] = [sessions[0], sessions[sessions.length - 1]].map((s) => s.averageScore.toFixed(1));
        return (
          <Fragment key={role}>
            <p>
              {role}: {first === last ? `${last} the first time and the last` : `${first} the first time, ${last} the last`}, over {sessions.length} sessions.
              {i === 0 && sessions.length > ON_THE_LINE && ` The line is the last ${ON_THE_LINE}.`}
            </p>
            {i === 0 && <ScoreLine sessions={sessions} over={over} />}
          </Fragment>
        );
      })}
      <ul className="past">
        {(all ? list : list.slice(0, SHOWN)).map((s, i) => (
          <li key={s.id} style={{ "--i": Math.min(i, 10) } as React.CSSProperties} onPointerEnter={() => setOver(s.id)} onPointerLeave={() => setOver(null)}>
            {asking === s.id ? (
              <ConfirmDelete
                id={s.id}
                token={token}
                onKeep={() => {
                  setAsking(null);
                  setKept(s.id);
                }}
                onDeleted={() => {
                  setAsking(null);
                  setGone(true);
                  setList(list.filter((other) => other.id !== s.id));
                  title.current?.focus();
                }}
              />
            ) : (
              <>
                <Link href={`/app/interview?id=${s.id}`}>
                  <b>{s.role}</b>
                  <span>{s.mode === "voice" ? "Out loud" : "In writing"}, {shortDate(s.createdAt)}</span>
                  <strong>
                    {!s.ended ? <small>Continue</small> : <>{s.averageScore!.toFixed(1)} <small>of 5</small></>}
                  </strong>
                </Link>
                <button
                  type="button"
                  className="past__bin"
                  aria-label={`Delete ${s.role}, ${shortDate(s.createdAt)}`}
                  autoFocus={kept === s.id}
                  onClick={() => {
                    setGone(false);
                    setAsking(s.id);
                  }}
                >
                  <svg viewBox="0 0 24 24" className="chk" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" /></svg>
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!all && list.length > SHOWN && <button type="button" className="word" onClick={() => setAll(true)}>Show all {list.length}</button>}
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
