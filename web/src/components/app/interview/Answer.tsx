"use client";

import { useEffect, useState } from "react";
import { downloadSpeech, findSpeech, MAX_ANSWER_MS, useVoice, type Speech } from "@/lib/useVoice";
import { useChalkMood } from "@/lib/chalk";
import { clock, countWords, measure, type DeliveryMetrics } from "@/lib/voice";
import { Trace } from "../../voice/Trace";

type Props = { busy: boolean; onSend: (answer: string, metrics: DeliveryMetrics | null) => void };

function AnswerBox({
  text,
  onChange,
  onSend,
  label,
  busy,
}: {
  text: string;
  onChange: (text: string) => void;
  onSend: () => void;
  label: string;
  busy: boolean;
}) {
  const words = countWords(text);
  return (
    <form
      className="iv__form"
      onSubmit={(e) => {
        e.preventDefault();
        if (words > 0 && !busy) onSend();
      }}
    >
      <label className="iv__legend" htmlFor="iv-answer">
        {label}
      </label>
      <textarea
        id="iv-answer"
        className="resume__text"
        value={text}
        maxLength={20_000}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="iv__send">
        <button type="submit" className="btn btn--primary" disabled={busy || words === 0}>
          {busy ? "Scoring…" : "Send answer"}
        </button>
        <span className="muted t-small">
          {words} {words === 1 ? "word" : "words"}
          {words < 45 && ". A full answer runs past 45"}
        </span>
      </div>
    </form>
  );
}

export function TypedAnswer({ busy, onSend }: Props) {
  const [text, setText] = useState("");
  return <AnswerBox label="Your answer" text={text} onChange={setText} busy={busy} onSend={() => onSend(text, null)} />;
}

/** Speak, check the words, send. The words go to Slate as text with five numbers; the sound goes nowhere. */
export function SpokenAnswer({ busy, onSend }: Props) {
  const voice = useVoice();
  const [speech, setSpeech] = useState<Speech>({ how: "checking" });
  const [allowed, setAllowed] = useState(false); // the browser maker's own speech service, only if the person says so
  const [getting, setGetting] = useState<"no" | "busy" | "failed">("no");
  const [typed, setTyped] = useState<string | null>(null); // null until the person edits what was heard

  useEffect(() => {
    let live = true;
    void findSpeech().then((s) => live && setSpeech(s));
    return () => {
      live = false;
    };
  }, []);

  const text = typed ?? voice.words;
  const start = () => {
    setTyped(null);
    const hear =
      speech.how === "device"
        ? { lang: speech.lang, onDevice: true }
        : speech.how === "service" && allowed
          ? { lang: "en-IN", onDevice: false }
          : null;
    void voice.start(hear);
  };
  const download = async (lang: string) => {
    setGetting("busy");
    if (await downloadSpeech(lang)) {
      setSpeech({ how: "device", lang });
      setGetting("no");
    } else setGetting("failed");
  };
  const live = voice.state === "live";
  useChalkMood(live ? "listening" : null, voice.frames);
  const hears = speech.how === "device" || (speech.how === "service" && allowed);

  return (
    <div className="iv__spoken">
      <div className="voice" data-live={live ? "" : undefined}>
        <Trace
          frames={voice.frames}
          live={live}
          version={voice.state === "done" ? 1 : 0}
          label={live ? "Your voice, as you speak" : voice.state === "done" ? "Your whole answer: strokes are speech, dots are pauses" : "Nothing recorded yet"}
        />
        <div className="voice__foot">
          {live ? (
            <button type="button" className="btn btn--primary" onClick={voice.stop}>
              Stop
            </button>
          ) : (
            <button
              type="button"
              className={voice.state === "done" ? "btn btn--secondary" : "btn btn--primary"}
              onClick={start}
              disabled={busy || voice.state === "asking" || speech.how === "checking"}
            >
              {voice.state === "asking" ? "Waiting for your microphone…" : voice.state === "done" ? "Record again" : "Start speaking"}
            </button>
          )}
          <span className="voice__clock">
            {clock(voice.seconds * 1000)} <span className="muted">of {clock(MAX_ANSWER_MS)}</span>
          </span>
        </div>
      </div>

      {(voice.state === "denied" || voice.state === "unsupported") && (
        <p className="role__error" role="alert">
          {voice.state === "denied"
            ? "Your browser is blocking the microphone for this page. Allow it in the address bar, or type your answer below."
            : "Slate can’t find a microphone here. You can type your answer below."}
        </p>
      )}

      {speech.how === "download" && (
        <p className="t-small">
          Your browser can write down what you say without sending it anywhere, after one download.{" "}
          <button type="button" className="linkish" onClick={() => download(speech.lang)} disabled={getting === "busy"}>
            {getting === "busy" ? "Downloading…" : getting === "failed" ? "Didn’t work. Try again" : "Download it"}
          </button>
        </p>
      )}
      {speech.how === "service" && (
        <label className="iv__allow">
          <input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} disabled={live} />
          <span>
            Write down what I say. This browser does it by sending the sound to its maker&rsquo;s speech service, not to Slate.
            Leave it off and nothing you say leaves this device: type your answer after you speak.
          </span>
        </label>
      )}

      {live ? (
        <p className="iv__heard" aria-live="off">
          {hears ? voice.words || "Listening…" : "Listening for pace and pauses. You will type your answer after."}
        </p>
      ) : (
        <AnswerBox
          label={voice.state === "done" && hears ? "What Slate heard. Fix anything it got wrong" : "Your answer, as text"}
          text={text}
          onChange={setTyped}
          busy={busy}
          // Without a recording this is a typed answer, and it carries no numbers.
          onSend={() => onSend(text, voice.state === "done" ? measure(voice.frames.current, text) : null)}
        />
      )}
    </div>
  );
}
