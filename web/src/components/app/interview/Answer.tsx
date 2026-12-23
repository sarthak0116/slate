"use client";

import { useState } from "react";
import type { Sound } from "@/lib/aloud";
import { useSpokenTurn, type SpokenTurn, type Talk } from "@/lib/useSpokenTurn";
import { downloadSpeech, MAX_ANSWER_MS } from "@/lib/useVoice";
import { clock, countWords, measure, type DeliveryMetrics } from "@/lib/voice";
import { Marked } from "../../Marks";
import { Trace } from "../../voice/Trace";
import { VoicePick } from "../../voice/VoicePick";

type Props = { busy: boolean; onSend: (answer: string, metrics: DeliveryMetrics | null) => void };

function AnswerBox({ text, onChange, onSend, label, busy }: {
  text: string;
  onChange: (text: string) => void;
  onSend: () => void;
  label: string;
  busy: boolean;
}) {
  const words = countWords(text);
  return (
    <form
      className="paper answer"
      onSubmit={(e) => {
        e.preventDefault();
        if (words > 0 && !busy) onSend();
      }}
    >
      <label htmlFor="iv-answer">{label}</label>
      <textarea
        id="iv-answer"
        value={text}
        maxLength={20_000}
        placeholder="Say what you did, how, and what came of it."
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="slab__row">
        <button type="submit" className="sl-btn sl-btn--ink" disabled={busy || words === 0}>{busy ? "Scoring…" : "Send answer"}</button>
        <span className="answer__count">
          {words} {words === 1 ? "word" : "words"}
          {words < 45 && ". A full answer runs past 45."}
        </span>
      </div>
    </form>
  );
}

export function TypedAnswer({ busy, onSend }: Props) {
  const [text, setText] = useState("");
  return <AnswerBox label="Your answer" text={text} onChange={setText} busy={busy} onSend={() => onSend(text, null)} />;
}

export const NO_WORDS = "This browser can’t turn speech into words. To speak your answers, open Slate in Chrome.";

/** How this browser can write down what is said, when that needs the person's say-so first. */
export function SpeechAsk({ turn, talk, onTalk }: { turn: SpokenTurn; talk: Talk; onTalk: (talk: Talk) => void }) {
  const [getting, setGetting] = useState<"no" | "busy" | "failed">("no");
  const { speech } = turn;
  if (speech.how === "download") {
    const download = async () => {
      setGetting("busy");
      if (await downloadSpeech(speech.lang)) turn.setSpeech({ how: "device", lang: speech.lang });
      else setGetting("failed");
    };
    return (
      <p className="bit__hint">
        Your browser can write down what you say without sending it anywhere, after one download.{" "}
        <button type="button" className="word" onClick={download} disabled={getting === "busy"}>
          {getting === "busy" ? "Downloading…" : getting === "failed" ? "Didn’t work. Try again" : "Download it"}
        </button>
      </p>
    );
  }
  if (speech.how !== "service") return null;
  return (
    <label className="allow">
      <input type="checkbox" checked={talk.allowed} onChange={(e) => onTalk({ ...talk, allowed: e.target.checked })} />
      <span>
        Write down what I say. This browser does it by sending the sound to its maker&rsquo;s speech service, not to Slate.
        Leave it off and nothing you say leaves this device: type your answer instead.
      </span>
    </label>
  );
}

/** Hear the question, speak, check the words, send. The words go to Slate as text with five numbers; the sound goes
 *  nowhere. Hands-free, the microphone opens once the question is read, and a long silence sends the answer. */
export function SpokenAnswer({ busy, onSend, question, sound, talk, onTalk }: Props & {
  question: string;
  sound: Sound;
  talk: Talk;
  onTalk: (talk: Talk) => void;
}) {
  const { handsFree } = talk;
  const turn = useSpokenTurn({ question, sound, allowed: talk.allowed, handsFree, onSend });
  const { voice, aloud, speech, hears, live, left } = turn;
  const [typed, setTyped] = useState<string | null>(null); // null until the person edits what was heard
  const text = typed ?? voice.words;
  const done = voice.state === "done";
  const noMic = voice.state === "denied" || voice.state === "unsupported";

  return (
    <div className="voice">
      {(live || done) && (
        <Trace
          frames={voice.frames}
          live={live}
          version={done ? 1 : 0}
          label={live ? "Your voice, as you speak" : "Your whole answer: strokes are speech, dots are pauses"}
        />
      )}
      {!live && !done && <SpeechAsk turn={turn} talk={talk} onTalk={onTalk} />}
      {speech.how === "none" && !live && !done && <p className="bit__hint">{NO_WORDS} Here you can record, then type what you said.</p>}
      <div className="slab__row">
        {live ? (
          <button type="button" className="sl-btn sl-btn--big" onClick={voice.stop}>Stop</button>
        ) : (
          <button
            type="button"
            className={done ? "sl-btn sl-btn--line" : "sl-btn sl-btn--big"}
            onClick={() => {
              setTyped(null);
              turn.start();
            }}
            disabled={busy || voice.state === "asking" || speech.how === "checking"}
          >
            {voice.state === "asking" ? "Waiting for your microphone…" : done ? "Record again" : "Start speaking"}
          </button>
        )}
        {(live || done) && <span className="voice__clock">{clock(voice.seconds * 1000)} of {clock(MAX_ANSWER_MS)}</span>}
        {!live && aloud.reader && (
          <button type="button" className="word" onClick={() => (aloud.speaking ? aloud.hush() : aloud.say(question, undefined, sound))}>
            {aloud.speaking ? "Stop reading" : "Read it again"}
          </button>
        )}
        {hears && !done && (
          <button
            type="button"
            className="word"
            aria-pressed={handsFree}
            onClick={() => {
              if (!handsFree) turn.myTurn();
              onTalk({ ...talk, handsFree: !handsFree });
            }}
          >
            {handsFree ? <Marked by="circle">Hands-free</Marked> : "Hands-free"}
          </button>
        )}
        <VoicePick aloud={aloud} />
      </div>

      {live && handsFree && hears && (
        <div className="slab__row due" role="status">
          {left === null ? (
            <p>Stop talking for a while and your answer is sent.</p>
          ) : (
            <>
              <p>Sending your answer in <b aria-hidden="true">{left}</b><span className="sr-only">a few seconds</span></p>
              <button type="button" className="sl-btn sl-btn--line" onClick={turn.notYet}>Not yet</button>
            </>
          )}
        </div>
      )}
      {live && <p className="heard" aria-live="off">{hears ? voice.words || "Listening…" : "Listening. You will type your answer after."}</p>}
      {noMic && (
        <p className="is-bad" role="alert">
          {voice.state === "denied"
            ? "Your browser is blocking the microphone for this page. Allow it in the address bar, or type your answer below."
            : "Slate can’t find a microphone here. You can type your answer below."}
        </p>
      )}
      {(done || noMic) && (
        <AnswerBox
          label={done && hears ? "What Slate heard. Fix anything it got wrong" : "Your answer, as text"}
          text={text}
          onChange={setTyped}
          busy={busy}
          // Without a recording this is a typed answer, and it carries no numbers.
          onSend={() => onSend(text, done ? measure(voice.frames.current, text) : null)}
        />
      )}
    </div>
  );
}
