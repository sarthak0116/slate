"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  answeredTurns,
  topicName,
  type InterviewEnd,
  type InterviewFeedback,
  type InterviewSession,
  type InterviewTurn,
} from "@/lib/interview";
import type { DeliveryMetrics } from "@/lib/voice";
import { scoreMood } from "@/lib/chalk";
import { Cross, Rule, Tally, Tick } from "../Chalked";
import { Slate } from "../Slate";
import { InterviewSkeleton } from "./InterviewPlace";
import { SpokenAnswer, TypedAnswer } from "./Answer";

const RULES_NOTE = "Scored by fixed rules. They check what an answer contains, not how deep or how true it is.";
const JSON_POST = { method: "POST", headers: { "content-type": "application/json" } };

/** One session: a question, the answer, its review, then the next question. Ended, it is the feedback. */
export function Session({ id, token, initial }: { id: string; token: string; initial: InterviewSession | null }) {
  const [session, setSession] = useState<InterviewSession | null>(initial);
  const [feedback, setFeedback] = useState<InterviewFeedback | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The turn whose review is on the desk; null while a question is.
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);
  const head = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const end = useCallback(async () => {
    // Ending an ended session changes nothing: it answers with the same feedback again.
    const r = await apiFetch<InterviewEnd>(`/v1/interview/${id}/end`, token, { method: "POST" });
    setSession(r.session);
    setFeedback(r.feedback);
  }, [id, token]);

  const held = initial !== null && attempt === 0;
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
  if (!session || (session.ended && !feedback)) return <InterviewSkeleton />;
  if (feedback) return <Feedback session={session} feedback={feedback} head={head} />;

  const question = session.currentQuestion!;
  const past = answeredTurns(session);
  const reviewed = reviewing === null ? null : session.turns[reviewing];

  const send = async (answer: string, deliveryMetrics: DeliveryMetrics | null) => {
    setBusy(true);
    setError(null);
    try {
      const next = await apiFetch<InterviewSession>(`/v1/interview/${id}/answer`, token, {
        ...JSON_POST,
        body: JSON.stringify({ answer, position: question.position, deliveryMetrics }),
      });
      moved.current = true;
      setSession(next);
      setReviewing(question.position);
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
      await end();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Slate couldn't end the interview. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const leave = <button type="button" className="word" onClick={finish} disabled={busy}>End interview</button>;
  const trouble = error && <p className="is-bad" role="alert">{error}</p>;

  if (reviewed) {
    const { score, feedback: said, improvements } = reviewed.review!;
    return (
      <div className="iv" data-beside="" key={step}>
        <Slate
          face="beside"
          mood={scoreMood(score)}
          joy={score >= 3.5 && step}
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
          <Reasons turn={reviewed} />
          <Rule />
          <section className="bit">
            <h2>Try this next time</h2>
            <p className="next">{improvements[0]}</p>
            {reviewed.delivery && <p className="bit__hint">{reviewed.delivery.improvements.join(" ")}</p>}
          </section>
          {trouble}
          <div className="slab__row">
            <button type="button" className="sl-btn" onClick={() => setReviewing(null)} disabled={busy}>
              {question.isFollowUp ? "Answer the follow-up" : "Next question"}
            </button>
            {leave}
          </div>
          <p className="bit__hint">{RULES_NOTE}</p>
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

  const Answer = session.mode === "voice" ? SpokenAnswer : TypedAnswer;
  return (
    <div className="iv iv--live" key={step}>
      <Slate
        face="beside"
        mood={busy ? "reading" : error ? "missing" : "idle"}
        write={step}
        say={
          <>
            <p className="iv__topic">
              Question {question.position + 1}, {topicName(question.topic)}
              {question.isFollowUp && ", a follow-up"}
              {session.carriedWeakAreas.includes(question.topic) && ", a weak spot from last time"}
            </p>
            <h1 className="h1--ask" ref={head} tabIndex={-1}>{question.question}</h1>
          </>
        }
      >
        <Answer key={question.position} busy={busy} onSend={send} />
        {trouble}
        {leave}
      </Slate>
      {past.length > 0 && (
        <section className="iv__side" aria-labelledby="sofar-h">
          <h2 id="sofar-h">So far</h2>
          <Turns turns={past} />
        </section>
      )}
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

function Feedback({ session, feedback: f, head }: {
  session: InterviewSession;
  feedback: InterviewFeedback;
  head: React.RefObject<HTMLHeadingElement | null>;
}) {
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
        joy={f.averageScore >= 3.5 && session.id}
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
        {f.weakAreas.length > 0 && (
          <section className="bit">
            <h2>Comes back first next time</h2>
            <ul className="words said">{f.weakAreas.map((w) => <li key={w}>{topicName(w)}</li>)}</ul>
          </section>
        )}
        {!none && points("Work on", f.improvements)}
        {!none && points("What worked", f.strengths)}
        <div className="slab__row">
          <Link className="sl-btn" href="/app/interview">Practise again</Link>
          <Link className="word" href="/app/interview">All sessions</Link>
        </div>
        {!none && <p className="bit__hint">{RULES_NOTE}</p>}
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
