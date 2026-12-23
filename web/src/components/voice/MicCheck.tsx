"use client";

import { useEffect, useRef } from "react";
import { pageLight } from "@/components/gl/light";
import { useChalkMood } from "@/lib/chalk";
import { useVoice } from "@/lib/useVoice";
import { clock, exampleFrames, measure, speechSpan } from "@/lib/voice";
import { Chalk } from "../Chalk";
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
  // While it listens, the page listens too: the light and the strip under the section rise with the voice.
  const { frames } = voice;
  useChalkMood(live ? "listening" : null, frames);
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const read = () => {
      pageLight.voice = Math.max(0.02, Math.min(1, (frames.current.at(-1)?.level ?? 0) / 0.2));
      raf = requestAnimationFrame(read);
    };
    raf = requestAnimationFrame(read);
    return () => {
      cancelAnimationFrame(raf);
      pageLight.voice = 0;
    };
  }, [live, frames]);
  return (
    <div className="mic">
      <p className="mic__label">Try it. Nothing you say leaves this page.</p>
      <div className="perch">
        <p className="mic__q">{question}</p>
        <Chalk mood={voice.state === "denied" || voice.state === "unsupported" ? "missing" : "idle"} />
      </div>
      <Trace
        key={fresh ? "example" : "own"}
        frames={fresh ? example : voice.frames}
        replay={fresh}
        live={live}
        version={done ? 1 : 0}
        label={done ? "Your answer: strokes are speech, dots are pauses" : live ? "Your voice, as you speak" : "An example answer: strokes are speech, dots are pauses"}
      />
      <div className="voice__foot">
        <button
          type="button"
          className="btn btn--primary"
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
