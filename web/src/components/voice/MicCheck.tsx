"use client";

import { useRef } from "react";
import { useChalkMood } from "@/lib/chalk";
import { useVoice } from "@/lib/useVoice";
import { clock, exampleFrames, measure, speechSpan } from "@/lib/voice";
import { Trace } from "./Trace";

const EXAMPLE = exampleFrames();

/** Try the microphone, no account needed: the same measuring a spoken interview answer gets, without the words.
 *  Nothing here makes a request. */
export function MicCheck({ question = "Tell me about something you built, and why you built it that way." }: { question?: string }) {
  const voice = useVoice();
  const live = voice.state === "live";
  const done = voice.state === "done";
  const example = useRef(EXAMPLE);
  const fresh = !live && !done; // nothing of the visitor's own to draw yet
  useChalkMood(live ? "listening" : null, voice.frames); // Chalk, on the slate beside it, listens too
  return (
    <div className="paper mic">
      <p className="mic__label">Try it. Nothing you say leaves this page.</p>
      <p className="mic__q">{question}</p>
      <Trace
        key={fresh ? "example" : "own"}
        frames={fresh ? example : voice.frames}
        replay={fresh}
        live={live}
        version={done ? 1 : 0}
        label={done ? "Your answer: strokes are speech, dots are pauses" : live ? "Your voice, as you speak" : "An example answer: strokes are speech, dots are pauses"}
      />
      <div className="slab__row">
        <button
          type="button"
          className="sl-btn sl-btn--ink"
          onClick={() => (live ? voice.stop() : void voice.start())}
          disabled={voice.state === "asking"}
        >
          {live ? "Stop" : voice.state === "asking" ? "Waiting for your microphone…" : done ? "Try again" : "Answer out loud"}
        </button>
        <span className="voice__clock">{clock(voice.seconds * 1000)}</span>
      </div>
      <p className="mic__result" role="status">
        {done && <Result frames={voice.frames.current} />}
        {voice.state === "idle" && "This one is an example. Strokes are speech and dots are pauses."}
        {voice.state === "denied" && "Your browser is blocking the microphone for this page. Allow it in the address bar to try this."}
        {voice.state === "unsupported" && "Slate can’t find a microphone here."}
      </p>
    </div>
  );
}

function Result({ frames }: { frames: Parameters<typeof measure>[0] }) {
  const m = measure(frames, "");
  const span = speechSpan(frames);
  if (!m || !span) return "That was too short to measure. Speak for a few seconds.";
  return (
    <>
      You spoke for <b>{Math.round(span.ms / 1000)} seconds</b>, <b>{Math.round(m.pauseRatio * 100)}%</b> of it pauses. In an interview
      Slate also counts your pace and filler words.
    </>
  );
}
