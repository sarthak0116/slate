"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { Sound } from "@/lib/aloud";
import { topicName, type InterviewSession } from "@/lib/interview";
import type { Camera } from "@/lib/useCamera";
import { useSpokenTurn, type Talk } from "@/lib/useSpokenTurn";
import { clock, countWords, type DeliveryMetrics } from "@/lib/voice";
import { Picture } from "../../voice/Picture";
import { Trace } from "../../voice/Trace";
import { VoicePick } from "../../voice/VoicePick";
import { Slate } from "../Slate";
import { NO_WORDS, SpeechAsk, TypedAnswer } from "./Answer";

const NO_CAMERA = {
  denied: "Your browser is blocking the camera for this page. Allow it in the address bar to see yourself.",
  none: "Slate can’t find a camera here.",
};

type Question = NonNullable<InterviewSession["currentQuestion"]>;
type Props = {
  role: string;
  question: Question;
  /** How many questions the interview has. */
  count: number;
  sound: Sound;
  talk: Talk;
  onTalk: (talk: Talk) => void;
  camera: Camera;
  busy: boolean;
  error: string | null;
  onSend: (answer: string, metrics: DeliveryMetrics | null) => void;
  onEnd: () => void;
  head: React.RefObject<HTMLHeadingElement | null>;
};

/** The interview as a video call: Chalk is the interviewer, and the person's own camera is beside it. It asks, listens
 *  and goes on by itself, and the scores wait until the call has ended. The picture stays on this page. */
export function Call({ head, ...props }: Props) {
  const { camera, role } = props;
  // A browser neither speaks nor listens on a page nobody has touched, as after a reload.
  const [joined, setJoined] = useState(() => navigator.userActivation?.hasBeenActive ?? false);
  const [seconds, setSeconds] = useState(0);
  const open = useEffectEvent(() => void camera.start());
  useEffect(() => {
    if (!joined) return;
    const soon = setTimeout(open);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [joined]);

  if (!joined) {
    return (
      <Slate
        className="slab--half"
        mood="idle"
        write="join"
        say={
          <>
            <h1 className="h1--mid" ref={head} tabIndex={-1}>Your {role} call is still open</h1>
            <p className="slab__lead">It goes on from the question you were on.</p>
            <button type="button" className="sl-btn sl-btn--big" onClick={() => setJoined(true)}>Join the call</button>
          </>
        }
      />
    );
  }
  return (
    <div className="call">
      <Turn key={props.question.position} {...props} head={head} seconds={seconds} />
      <figure className="paper call__you">
        {camera.stream ? (
          <Picture stream={camera.stream} />
        ) : (
          <p role={camera.state in NO_CAMERA ? "alert" : undefined}>
            {camera.state === "denied" || camera.state === "none"
              ? NO_CAMERA[camera.state]
              : camera.state === "asking"
                ? "Waiting for your camera…"
                : "Your camera is off."}
          </p>
        )}
        <figcaption>Only you see this. It is not recorded, sent or scored.</figcaption>
      </figure>
    </div>
  );
}

function Turn({ question, count, sound, talk, onTalk, camera, busy, error, onSend, onEnd, head, seconds }: Props & { seconds: number }) {
  const lead = question.position === 0 ? "Hello, I am Slate. Let us start. " : question.isFollowUp ? "" : "Thank you. ";
  const turn = useSpokenTurn({ question: question.question, lead, sound, allowed: talk.allowed, handsFree: true, onSend });
  const { voice, aloud, speech, hears, live, left } = turn;
  const noMic = voice.state === "denied" || voice.state === "unsupported";
  const types = noMic || (speech.how !== "checking" && !hears);
  const hush = useEffectEvent(voice.stop);
  useEffect(() => {
    if (types && live) hush(); // nothing is listening, so the microphone goes off
  }, [types, live]);
  const said = countWords(voice.words) > 0;
  const stopped = voice.state === "done" && !busy; // it could not be sent, or ran to its limit

  const status = busy
    ? "Slate is thinking."
    : left !== null
      ? null
      : live && !types
        ? "Your turn. Stop talking for a while and your answer is sent."
        : aloud.speaking
          ? "Slate is asking."
          : types
            ? "Type your answer."
            : stopped
              ? "Your answer is not sent yet."
              : "One moment.";
  return (
    <>
      <Slate
        className="call__slate"
        mood={busy ? "reading" : error ? "missing" : "idle"}
        write={String(question.position)}
        say={
          <>
            <p className="iv__topic">
              Question {question.position + 1} of {count}, {topicName(question.topic)}
              {question.isFollowUp && ", a follow-up"}
            </p>
            <h1 className="h1--call" ref={head} tabIndex={-1}>{question.question}</h1>
            {question.why && <p className="iv__why">{question.why}</p>}
          </>
        }
      />
      <section className="paper call__words" aria-label="Your answer">
        {noMic && (
          <p className="is-bad" role="alert">
            {voice.state === "denied" ? "Your browser is blocking the microphone. Allow it in the address bar, or type." : "Slate can’t find a microphone here, so type your answer."}
          </p>
        )}
        {types ? (
          <>
            {!noMic && <SpeechAsk turn={turn} talk={talk} onTalk={onTalk} />}
            {speech.how === "none" && !noMic && <p>{NO_WORDS} Here, type them.</p>}
            <TypedAnswer busy={busy} onSend={onSend} />
          </>
        ) : (
          <>
            <Trace frames={voice.frames} live={live} version={voice.state === "done" ? 1 : 0} label={live ? "Your voice, as you speak" : "Your voice"} />
            <p className="call__said" aria-live="off">{voice.words || (live ? "Listening…" : "What you say shows here.")}</p>
          </>
        )}
      </section>
      <div className="call__bar">
        <div className="call__now">
          <span className="voice__clock">{clock(seconds * 1000)}</span>
          <p role="status">
            {status ?? <>Sending your answer in <b aria-hidden="true">{left}</b><span className="sr-only">a few seconds</span></>}
          </p>
          {error && <p className="is-bad" role="alert">{error}</p>}
        </div>
        <div className="call__acts">
          {left !== null && <button type="button" className="sl-btn sl-btn--ink" onClick={turn.notYet}>Not yet</button>}
          {left === null && said && (live || stopped) && <button type="button" className="sl-btn sl-btn--ink" onClick={turn.send}>Send now</button>}
          {!live && !busy && !types && !said && voice.state === "done" && <button type="button" className="sl-btn sl-btn--ink" onClick={turn.start}>Speak again</button>}
          <VoicePick aloud={aloud} />
          <button type="button" className="word" onClick={() => (camera.stream ? camera.stop() : void camera.start())} disabled={camera.state === "asking"}>
            {camera.stream ? "Turn camera off" : "Turn camera on"}
          </button>
          <button type="button" className="sl-btn sl-btn--line" onClick={onEnd} disabled={busy}>End call</button>
        </div>
      </div>
    </>
  );
}
