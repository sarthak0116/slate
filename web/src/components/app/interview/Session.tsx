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
import { Chalk } from "../../Chalk";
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
    if (!moved.current) return;
    head.current?.focus({ preventScroll: true });
    head.current?.closest(".desk__body")?.scrollTo(0, 0);
  }, [step]);

  if (failed) {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>{failed}</p>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setFailed(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
          <Link className="btn btn--secondary" href="/app/interview">
            All sessions
          </Link>
        </div>
      </div>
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

  const Answer = session.mode === "voice" ? SpokenAnswer : TypedAnswer;
  return (
    <div className="iv">
      <div className="iv__main" key={step}>
        <div className="iv__bar">
          <p className="status">
            <i className={`dot ${reviewed ? "dot--ink" : "dot--wait"}`} aria-hidden="true" />
            {session.role} · {reviewed ? `Answer ${reviewed.position + 1}` : `Question ${question.position + 1}`}
          </p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={finish} disabled={busy}>
            End interview
          </button>
        </div>

        {reviewed ? (
          <div className="iv__review arrive">
            <div className="iv__who">
              <Chalk mood={scoreMood(reviewed.review!.score)} />
              <div>
                <h1 className="t-h2" ref={head} tabIndex={-1}>
                  {reviewed.review!.score} of 5
                </h1>
                <Ticks score={reviewed.review!.score} />
              </div>
            </div>
            <p className="t-lead">{reviewed.review!.feedback}</p>
            <Reasons turn={reviewed} />
            <div className="iv__fix">
              <p className="chips__h">Try this next time</p>
              <p>{reviewed.review!.improvements[0]}</p>
            </div>
            <Delivery turn={reviewed} />
            <button type="button" className="btn btn--primary" onClick={() => setReviewing(null)} disabled={busy}>
              {question.isFollowUp ? "Answer the follow-up" : "Next question"}
            </button>
          </div>
        ) : (
          <div className="iv__ask arrive">
            <div className="iv__who">
              <Chalk mood={busy ? "reading" : error ? "missing" : "idle"} />
              <div>
                <p className="iv__topic">
                  {topicName(question.topic)}
                  {question.isFollowUp && " · follow-up"}
                  {session.carriedWeakAreas.includes(question.topic) && " · a weak spot from last time"}
                </p>
                <h1 className="iv__question" ref={head} tabIndex={-1}>
                  {question.question}
                </h1>
              </div>
            </div>
            <Answer key={question.position} busy={busy} onSend={send} />
          </div>
        )}
        {error && (
          <p className="role__error" role="alert">
            {error}
          </p>
        )}
      </div>

      <aside className="iv__side" aria-label="So far">
        {past.length === 0 ? (
          <div className="iv__blank">
            <p className="muted">Your answers and their scores will stack up here.</p>
          </div>
        ) : (
          <>
            <h2 className="chips__h">So far</h2>
            <Turns turns={past} />
          </>
        )}
        <p className="fitcheck__note">{RULES_NOTE}</p>
      </aside>
    </div>
  );
}

/** Five strokes, as many filled as points. The number is always written beside it. */
function Ticks({ score }: { score: number }) {
  return (
    <span className="ticks" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} data-on={n <= Math.round(score) ? "" : undefined} style={{ "--n": n } as React.CSSProperties} />
      ))}
    </span>
  );
}

/** The API words each reason as met or not met; these are how the unmet ones begin. */
const UNMET = /^(?:Too short|Does not|Names no|Gives no|Brief)/;

function Reasons({ turn }: { turn: InterviewTurn }) {
  return (
    <ul className="iv__reasons">
      {turn.review!.reasons.map((r) => {
        const met = !UNMET.test(r);
        return (
          <li key={r}>
            <i className={`dot ${met ? "dot--ink" : "dot--wait"}`} aria-hidden="true" />
            <span className="sr-only">{met ? "Met: " : "Not met: "}</span>
            {r}
          </li>
        );
      })}
    </ul>
  );
}

function Delivery({ turn }: { turn: InterviewTurn }) {
  const m = turn.deliveryMetrics;
  if (!m || !turn.delivery) return null;
  return (
    <div className="iv__delivery">
      <Numbers metrics={m} />
      <p className="muted t-small">{turn.delivery.improvements.join(" ")}</p>
    </div>
  );
}

export function Numbers({ metrics: m }: { metrics: DeliveryMetrics }) {
  return (
    <dl className="iv__nums">
      <div>
        <dt>Words a minute</dt>
        <dd>{Math.round(m.wordsPerMinute)}</dd>
      </div>
      <div>
        <dt>Pauses</dt>
        <dd>{Math.round(m.pauseRatio * 100)}%</dd>
      </div>
      <div>
        <dt>Filler words</dt>
        <dd>{m.fillerWords}</dd>
      </div>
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
              <span className="turn__q">{t.question}</span>
              <span className="turn__score">{t.review!.score} of 5</span>
            </summary>
            <p className="turn__a">{t.answer}</p>
            <p className="muted">{t.review!.feedback}</p>
            <p className="muted">{t.review!.improvements[0]}</p>
            <Delivery turn={t} />
          </details>
        </li>
      ))}
    </ol>
  );
}

function Feedback({
  session,
  feedback: f,
  head,
}: {
  session: InterviewSession;
  feedback: InterviewFeedback;
  head: React.RefObject<HTMLHeadingElement | null>;
}) {
  const none = f.reviews.length === 0;
  return (
    <div className="iv arrive">
      <div className="iv__main">
        <Link className="draft__back" href="/app/interview">
          All sessions
        </Link>
        <div className="iv__who">
          <Chalk mood={none ? "idle" : scoreMood(f.averageScore)} />
          <h1 className="t-h2" ref={head} tabIndex={-1}>
            {session.role} interview
          </h1>
        </div>
        {none ? (
          <p className="place__text">You ended this one before answering, so there is nothing to score.</p>
        ) : (
          <>
            <p className="iv__average">
              {f.averageScore.toFixed(1)} <span className="muted">of 5, over {f.reviews.length} {f.reviews.length === 1 ? "answer" : "answers"}</span>
            </p>
            <Ticks score={f.averageScore} />
            {f.weakAreas.length > 0 && (
              <section className="iv__set" aria-labelledby="weak-h">
                <h2 id="weak-h" className="iv__legend">
                  Comes back first next time
                </h2>
                <ul className="chips__list">
                  {f.weakAreas.map((w) => (
                    <li key={w} className="chip chip--static">
                      {topicName(w)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Points id="fix-h" title="Work on" items={f.improvements} />
            <Points id="well-h" title="What worked" items={f.strengths} />
          </>
        )}
        <Link className="btn btn--primary" href="/app/interview">
          Practise again
        </Link>
      </div>
      <aside className="iv__side" aria-label="Your answers">
        {!none && (
          <>
            <h2 className="chips__h">Your answers</h2>
            <Turns turns={f.reviews} />
          </>
        )}
        <p className="fitcheck__note">{RULES_NOTE}</p>
      </aside>
    </div>
  );
}

function Points({ id, title, items }: { id: string; title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section className="iv__set" aria-labelledby={id}>
      <h2 id={id} className="iv__legend">
        {title}
      </h2>
      <ul className="iv__points">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </section>
  );
}
