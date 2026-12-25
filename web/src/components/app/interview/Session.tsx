"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { findNatural, useAloud, type Sound } from "@/lib/aloud";
import { ApiError, apiBlob, apiFetch } from "@/lib/api";
import {
  answeredTurns,
  sinceLast,
  soFar,
  topicName,
  type InterviewEnd,
  type InterviewFeedback,
  type InterviewListItem,
  type InterviewSession,
  type InterviewTurn,
  type Scored,
  type Way,
} from "@/lib/interview";
import type { DeliveryMetrics } from "@/lib/voice";
import { GOOD_SCORE, scoreMood, useChalkMood } from "@/lib/chalk";
import { useCamera } from "@/lib/useCamera";
import type { Talk } from "@/lib/useSpokenTurn";
import { Marked } from "../../Marks";
import { VoicePick } from "../../voice/VoicePick";
import { Cross, Rule, Tally, Tick } from "../Chalked";
import { Slate } from "../Slate";
import { InterviewSkeleton } from "./InterviewPlace";
import { SpokenAnswer, TypedAnswer } from "./Answer";
import { Call } from "./Call";
import { ConfirmDelete } from "./ConfirmDelete";
import { ScoreLine } from "./ScoreLine";

const WAYS: [Way, string][] = [["call", "Video call"], ["voice", "Out loud"], ["text", "In writing"]];
const JSON_POST = { method: "POST", headers: { "content-type": "application/json" } };

/** One session: a question, the answer, its review, then the next question. Ended, it is the feedback. */
export function Session({ id, token, initial, call, onOpened }: {
  id: string;
  token: string;
  /** The session, when it was started just now. */
  initial: InterviewSession | null;
  call: boolean;
  onOpened: () => void;
}) {
  const [session, setSession] = useState<InterviewSession | null>(initial);
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [history, setHistory] = useState<Scored[]>([]); // this one and those before it for the role, once it is scored
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The turn whose review is on the desk; null while a question is.
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [talk, setTalk] = useState<Talk>({ allowed: false, handsFree: false });
  const [picked, setPicked] = useState<Way | null>(null); // how to answer, once it is changed here
  const camera = useCamera();
  useEffect(() => {
    void findNatural(token);
  }, [token]);
  const head = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const end = useCallback(async () => {
    // Ending an ended session changes nothing: it answers with the same feedback again.
    const r = await apiFetch<InterviewEnd>(`/v1/interview/${id}/end`, token, { method: "POST" });
    const list = await apiFetch<InterviewListItem[]>("/v1/interview", token).catch(() => []); // the score can stand alone
    setHistory(soFar(list, id));
    setSession(r.session);
    setFeedback(r.feedback);
  }, [id, token]);

  const opened = useEffectEvent(onOpened);
  useEffect(() => opened(), []);

  const [given] = useState(initial !== null);
  const held = given && attempt === 0;
  useEffect(() => {
    if (held) return;
    let live = true;
    apiFetch<InterviewSession>(`/v1/interview/${id}`, token)
      .then(async (s) => {
        if (!live) return;
        setSession(s);
        if (s.ended) await end();
      })
      .catch((e) => live && setFailed(e instanceof ApiError ? e.message : "Slate can't load this interview."));
    return () => {
      live = false;
    };
    // A new token (about hourly) is no reason to load the session again and drop what is on the desk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt, held]);

  // Each step starts at its heading, for the eye and for a screen reader. Not on the first paint.
  const step = feedback ? "feedback" : `${reviewing}:${session?.currentQuestion?.position}`;
  useEffect(() => {
    window.scrollTo(0, 0);
    if (moved.current) head.current?.focus({ preventScroll: true });
  }, [step]);

  if (failed) {
    return (
      <Slate
        mood="missing"
        className="slab--half"
        say={
          <>
            <h1>This interview didn&apos;t open</h1>
            <p className="slab__lead" role="alert">{failed}</p>
            <div className="slab__row">
              <button
                type="button"
                className="sl-btn"
                onClick={() => {
                  setFailed(null);
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </button>
              <Link className="sl-btn sl-btn--line" href="/app/interview">All sessions</Link>
            </div>
          </>
        }
      />
    );
  }
  // The last answer ends the interview, and its review is still on the desk.
  if (!session || (session.ended && !feedback && reviewing === null)) return <InterviewSkeleton />;
  if (feedback) return <Feedback session={session} feedback={feedback} history={history} head={head} token={token} />;

  const question = session.currentQuestion;
  const way = picked ?? (call ? "call" : session.mode);
  const onCall = way === "call";
  const past = answeredTurns(session);
  const reviewed = reviewing === null ? null : session.turns[reviewing];

  const hangUp = async () => {
    await end();
    camera.stop();
  };
  const send = async (answer: string, deliveryMetrics: DeliveryMetrics | null) => {
    if (!question) return;
    setBusy(true);
    setError(null);
    try {
      const next = await apiFetch<InterviewSession>(`/v1/interview/${id}/answer`, token, {
        ...JSON_POST,
        body: JSON.stringify({ answer, position: question.position, deliveryMetrics }),
      });
      moved.current = true;
      if (onCall && next.ended) await hangUp();
      else {
        setSession(next);
        if (!onCall) setReviewing(question.position); // on a call, the scores wait until it has ended
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Slate couldn't score that answer. It is still here: try again.");
      if (e instanceof ApiError && e.code === "turn_answered") setAttempt((n) => n + 1); // answered in another tab
    } finally {
      setBusy(false);
    }
  };
  const finish = async () => {
    setBusy(true);
    setError(null);
    moved.current = true;
    try {
      await hangUp();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Slate couldn't end the interview. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const leave = <button type="button" className="word" onClick={finish} disabled={busy}>End interview</button>;
  const speak = (position: number, part: "question" | "call" | "review"): Sound => (voice) =>
    apiBlob(`/v1/interview/${id}/speech`, token, { ...JSON_POST, body: JSON.stringify({ position, part, voice }) });
  const trouble = error && <p className="is-bad" role="alert">{error}</p>;

  const next = () => (question ? setReviewing(null) : void finish());

  if (onCall && question) {
    return (
      <Call role={session.role} question={question} count={session.questionCount} sound={speak(question.position, "call")} talk={talk} onTalk={setTalk} camera={camera} busy={busy} error={error} onSend={send} onEnd={finish} head={head} />
    );
  }

  if (reviewed) {
    const { score, feedback: said, improvements } = reviewed.review!;
    return (
      <div className="iv" data-beside="" key={step}>
        <Slate
          face="beside"
          mood={scoreMood(score)}
          joy={score >= GOOD_SCORE && step}
          write={step}
          say={
            <>
              <div className="points">
                <h1 ref={head} tabIndex={-1}>{score} of 5</h1>
                <Tally of={5} got={Math.round(score)} />
              </div>
              <p className="slab__lead">{said}</p>
            </>
          }
        >
          {talk.handsFree && !busy && (
            <GoOn say={`${score} out of 5. ${said} Next time: ${improvements[0]}`} sound={speak(reviewed.position, "review")} last={!question} onNext={next} />
          )}
          <Reasons turn={reviewed} />
          <Rule />
          <section className="bit">
            <h2>Try this next time</h2>
            <p className="next">{improvements[0]}</p>
            {reviewed.delivery && <p className="bit__hint">{reviewed.delivery.improvements.join(" ")}</p>}
          </section>
          {trouble}
          <div className="slab__row">
            <button type="button" className="sl-btn" onClick={next} disabled={busy}>
              {!question ? "See your result" : question.isFollowUp ? "Answer the follow-up" : "Next question"}
            </button>
            {question && leave}
          </div>
          <p className="bit__hint">Scored by fixed rules.</p>
        </Slate>
        <div className="iv__side">
          <article className="paper told" aria-label="Your answer">
            <h2>{reviewed.question}</h2>
            <p className="told__a">{reviewed.answer}</p>
            {reviewed.deliveryMetrics && <Numbers metrics={reviewed.deliveryMetrics} />}
          </article>
          {past.length > 1 && <h2>Before that</h2>}
          {past.length > 1 && <Turns turns={past.slice(1)} />}
        </div>
      </div>
    );
  }

  if (!question) return <InterviewSkeleton />;
  return (
    <div className="iv iv--live" key={step}>
      <Slate
        face="beside"
        mood={busy ? "reading" : error ? "missing" : "idle"}
        write={step}
        say={
          <>
            <p className="iv__topic">
              Question {question.position + 1} of {session.questionCount}, {topicName(question.topic)}
              {question.isFollowUp && ", a follow-up"}
              {session.carriedWeakAreas.includes(question.topic) && ", a weak spot from last time"}
              {question.why && `. ${question.why}`}
            </p>
            <h1 className="h1--ask" ref={head} tabIndex={-1}>{question.question}</h1>
          </>
        }
      >
        {way === "voice" ? (
          <SpokenAnswer key={question.position} busy={busy} onSend={send} question={question.question} sound={speak(question.position, "question")} talk={talk} onTalk={setTalk} />
        ) : (
          <TypedAnswer key={question.position} busy={busy} onSend={send} />
        )}
        {trouble}
        <div className="iv__foot" data-still>
          <div className="words" role="group" aria-label="How to answer">
            {WAYS.map(([w, label]) => (
              <button key={w} type="button" className="word" aria-pressed={w === way} onClick={() => setPicked(w)} disabled={busy}>
                {w === way ? <Marked by="circle">{label}</Marked> : label}
              </button>
            ))}
          </div>
          {leave}
        </div>
      </Slate>
      {past.length > 0 && (
        <div className="iv__side">
          <h2>So far</h2>
          <Turns turns={past} />
        </div>
      )}
    </div>
  );
}

const STAY_S = 6;

/** Hands-free: the review is read aloud, then the next question comes by itself unless the person stays. */
function GoOn({ say, sound, last, onNext }: { say: string; sound: Sound; last: boolean; onNext: () => void }) {
  const aloud = useAloud();
  const { reader } = aloud;
  const [after, setLeft] = useState<number | null>(null);
  const left = after ?? (reader ? null : 2 * STAY_S); // with nobody reading, longer to read it
  const [stay, setStay] = useState(false);
  useChalkMood(aloud.speaking ? "speaking" : null);

  const read = useEffectEvent(() => aloud.say(say, () => setLeft(STAY_S), sound));
  useEffect(() => {
    if (!reader) return;
    const breath = setTimeout(read, 400);
    return () => clearTimeout(breath);
  }, [reader]);

  const next = useEffectEvent(onNext);
  useEffect(() => {
    if (left === null || stay) return;
    const timer = setTimeout(() => (left > 1 ? setLeft(left - 1) : next()), 1000);
    return () => clearTimeout(timer);
  }, [left, stay]);

  if (stay) return null;
  return (
    <div className="slab__row due" role="status">
      <p>
        {left === null ? (last ? "Your result comes after this." : "The next question comes after this.") : <>{last ? "Your result" : "Next question"} in <b aria-hidden="true">{left}</b><span className="sr-only">a few seconds</span></>}
      </p>
      <button
        type="button"
        className="sl-btn sl-btn--line"
        onClick={() => {
          aloud.hush();
          setStay(true);
        }}
      >
        Stay here
      </button>
      <VoicePick aloud={aloud} />
    </div>
  );
}

/** The API words each reason as met or not met; these are how the unmet ones begin. */
const UNMET = /^(?:Too short|Does not|Names no|Gives no|Brief)/;

function Reasons({ turn }: { turn: InterviewTurn }) {
  return (
    <ul className="reasons">
      {turn.review!.reasons.map((r) => {
        const met = !UNMET.test(r);
        return (
          <li key={r}>
            {met ? <Tick /> : <Cross />}
            <span>
              <span className="sr-only">{met ? "Met: " : "Not met: "}</span>
              {r}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Numbers({ metrics: m }: { metrics: DeliveryMetrics }) {
  return (
    <dl className="nums">
      <div><dt>Words a minute</dt><dd>{Math.round(m.wordsPerMinute)}</dd></div>
      <div><dt>Pauses</dt><dd>{Math.round(m.pauseRatio * 100)}%</dd></div>
      <div><dt>Filler words</dt><dd>{m.fillerWords}</dd></div>
    </dl>
  );
}

function Turns({ turns }: { turns: InterviewTurn[] }) {
  return (
    <ol className="turns">
      {turns.map((t) => (
        <li key={t.position}>
          <details className="turn">
            <summary>
              <span>{t.question}</span>
              <span>{t.review!.score} of 5</span>
            </summary>
            <p className="told__a">{t.answer}</p>
            <p>{t.review!.feedback} {t.review!.improvements[0]}</p>
            {t.deliveryMetrics && <Numbers metrics={t.deliveryMetrics} />}
            {t.delivery && <p>{t.delivery.improvements.join(" ")}</p>}
          </details>
        </li>
      ))}
    </ol>
  );
}

function Feedback({ session, feedback: f, history, head, token }: {
  session: InterviewSession;
  feedback: InterviewFeedback;
  history: Scored[];
  head: React.RefObject<HTMLHeadingElement | null>;
  token: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const none = f.reviews.length === 0;
  const points = (title: string, items: string[]) =>
    items.length > 0 && (
      <section className="bit">
        <h2>{title}</h2>
        <ul className="ideas">{items.map((i) => <li key={i}>{i}</li>)}</ul>
      </section>
    );
  return (
    <div className="iv" data-beside={none ? undefined : ""}>
      <Slate
        face="beside"
        className={none ? "slab--half" : ""}
        mood={none ? "idle" : scoreMood(f.averageScore)}
        joy={f.averageScore >= GOOD_SCORE && session.id}
        write="feedback"
        say={
          <>
            <h1 className="h1--mid" ref={head} tabIndex={-1}>{session.role} interview</h1>
            {none ? (
              <p className="slab__lead">You ended this one before answering, so there is nothing to score.</p>
            ) : (
              <div className="points">
                <p className="score"><b>{f.averageScore.toFixed(1)}</b> of 5, over {f.reviews.length} {f.reviews.length === 1 ? "answer" : "answers"}</p>
                <Tally of={5} got={Math.round(f.averageScore)} />
              </div>
            )}
          </>
        }
      >
        {!none && history.length > 0 && (
          <section className="bit">
            <h2 className="since">{sinceLast(history.map((s) => s.averageScore)) ?? "Your first for this role"}</h2>
            {history.length === 1 && <p className="bit__hint">The next one draws a line from here.</p>}
            <ScoreLine sessions={history} circled={session.id} />
          </section>
        )}
        {f.weakAreas.length > 0 && (
          <section className="bit">
            <h2>Comes back first next time</h2>
            <ul className="words said">{f.weakAreas.map((w) => <li key={w}>{topicName(w)}</li>)}</ul>
          </section>
        )}
        {!none && points("Work on", f.improvements.filter((i) => !i.startsWith("Keep practising")))}
        {!none && points("What worked", f.strengths)}
        {asking ? (
          <ConfirmDelete id={session.id} token={token} onKeep={() => setAsking(false)} onDeleted={() => router.replace("/app/interview")} />
        ) : (
          <div className="slab__row">
            <Link className="sl-btn" href="/app/interview">Practise again</Link>
            <button type="button" className="word" onClick={() => setAsking(true)}>Delete session</button>
          </div>
        )}
        {!none && (
          <p className="bit__hint">
            Scored by fixed rules. They check what an answer contains, not how deep or how true it is.
            {session.coachMode === "mixed" && " Google’s Gemini wrote some of the questions."}
          </p>
        )}
      </Slate>
      {!none && (
        <section className="iv__side" aria-labelledby="answers-h">
          <h2 id="answers-h">Your answers</h2>
          <Turns turns={f.reviews} />
        </section>
      )}
    </div>
  );
}
