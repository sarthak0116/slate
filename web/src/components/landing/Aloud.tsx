"use client";

import { useRef } from "react";
import { useVoice } from "@/lib/useVoice";
import { clock, exampleFrames, measure, speechSpan } from "@/lib/voice";
import { Trace } from "../voice/Trace";
import { Perched } from "./Perched";
import { Stick } from "./Stick";
import { useWritten } from "./useWritten";

const EXAMPLE = exampleFrames();

/** The microphone check, on the board: Chalk asks, and the visitor's voice is drawn across the whole screen. */
export function Aloud() {
  const root = useRef<HTMLElement>(null);
  useWritten(root);
  const voice = useVoice();
  const example = useRef(EXAMPLE);
  const live = voice.state === "live";
  const done = voice.state === "done";
  const fresh = !live && !done;
  const m = done ? measure(voice.frames.current, "") : null;
  const span = done ? speechSpan(voice.frames.current) : null;
  return (
    <section className="aloud" id="interview" aria-labelledby="aloud-h" ref={root}>
      <div className="ln-wrap aloud__top">
        <h2 id="aloud-h">Practise the interview out loud</h2>
        <p>Slate asks questions for the job you want, scores each answer out of 5 and tells you what to fix. What you found hard comes back first next time.</p>
      </div>
      <div className="ln-wrap aloud__ask">
        <Perched mood={live ? "listening" : voice.state === "denied" || voice.state === "unsupported" ? "missing" : done ? "backed" : "idle"} frames={live ? voice.frames : undefined} joy={done && String(voice.seconds)} />
        <div>
          <p className="aloud__q">Tell me about something you built, and why you built it that way.</p>
          <div className="aloud__do">
            <button type="button" className="sl-btn" disabled={voice.state === "asking"} onClick={() => (live ? voice.stop() : void voice.start())}>
              {live ? "Stop" : voice.state === "asking" ? "Waiting for your microphone…" : done ? "Try again" : "Answer out loud"}
            </button>
            <p role="status">
              {live && clock(voice.seconds * 1000)}
              {voice.state === "idle" && "Nothing you say leaves this page."}
              {voice.state === "denied" && "Your browser is blocking the microphone for this page. Allow it in the address bar to try this."}
              {voice.state === "unsupported" && "Slate can’t find a microphone here."}
              {done && (m && span ? `You spoke for ${Math.round(span.ms / 1000)} seconds, and ${Math.round(m.pauseRatio * 100)}% of it was pauses.` : "That was too short to measure. Speak for a few seconds.")}
            </p>
          </div>
        </div>
      </div>
      <div className="ln-wrap"><Trace
        key={fresh ? "example" : "own"}
        frames={fresh ? example : voice.frames}
        replay={fresh}
        live={live}
        version={done ? 1 : 0}
        label={done ? "Your answer: strokes are speech, dots are pauses" : live ? "Your voice, as you speak" : "An example answer: strokes are speech, dots are pauses"}
      /></div>
      <Stick className="pen" />
    </section>
  );
}
