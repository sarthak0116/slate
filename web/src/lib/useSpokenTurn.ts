"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useAloud, type Aloud, type Sound } from "./aloud";
import { useChalkMood } from "./chalk";
import { findSpeech, useVoice, type Speech, type Voice } from "./useVoice";
import { countWords, measure, sendsIn, type DeliveryMetrics } from "./voice";

/** How the person wants to talk to Slate, kept from one question to the next. */
export type Talk = {
  /** The browser maker's own speech service may hear the answer: only if the person says so. */
  allowed: boolean;
  handsFree: boolean;
};

export type SpokenTurn = {
  voice: Voice;
  aloud: Aloud;
  speech: Speech;
  setSpeech: (speech: Speech) => void;
  /** Whether what is said is being written down. */
  hears: boolean;
  live: boolean;
  /** Hands-free: seconds until the answer is sent, null while the person is talking. */
  left: number | null;
  start: () => void;
  /** Sends what was heard. */
  send: () => void;
  notYet: () => void;
  /** The question needs no more reading, so hands-free may listen. */
  myTurn: () => void;
};

/** One spoken question: it is read aloud, then the microphone hears the answer. Hands-free, it opens by itself and a long
 *  silence sends the answer. Give it a new `key` for every question. */
export function useSpokenTurn({ question, lead = "", sound, allowed, handsFree, onSend }: {
  question: string;
  /** Said before the question, and not shown. */
  lead?: string;
  /** All of it in the natural voice. */
  sound: Sound;
  allowed: boolean;
  handsFree: boolean;
  onSend: (answer: string, metrics: DeliveryMetrics | null) => void;
}): SpokenTurn {
  const voice = useVoice();
  const aloud = useAloud();
  const [speech, setSpeech] = useState<Speech>({ how: "checking" });
  const [read, setRead] = useState(false); // the question has been read, so it is the person's turn
  const [left, setLeft] = useState<number | null>(null);
  const [held, setHeld] = useState(-1); // when the person last said not yet

  useEffect(() => {
    let live = true;
    void findSpeech().then((s) => live && setSpeech(s));
    return () => {
      live = false;
    };
  }, []);

  const hears = speech.how === "device" || (speech.how === "service" && allowed);
  const live = voice.state === "live";
  useChalkMood(live ? "listening" : aloud.speaking ? "speaking" : null, live ? voice.frames : undefined);

  const start = () => {
    aloud.hush(); // or it would be recorded too
    setLeft(null);
    setHeld(-1);
    const onFail = () => setSpeech({ how: "none" });
    void voice.start(!hears ? null : speech.how === "device" ? { lang: speech.lang, onDevice: true, onFail } : { lang: "en-IN", onDevice: false, onFail });
  };
  const send = () => {
    const frames = voice.frames.current;
    if (live) voice.stop();
    setLeft(null);
    onSend(voice.words, measure(frames, voice.words));
  };

  // The question is read when it comes, and again in a voice that has just been picked.
  const { reader } = aloud;
  const say = useEffectEvent(() => {
    if (voice.state === "idle") aloud.say(lead + question, () => setRead(true), sound);
  });
  useEffect(() => {
    if (!reader) return;
    const breath = setTimeout(say, 400); // as the chalk starts writing it
    return () => clearTimeout(breath);
  }, [question, reader]);

  const open = useEffectEvent(() => {
    if (voice.state === "idle") start();
  });
  const mayOpen = handsFree && hears && (read || reader === null);
  useEffect(() => {
    if (!mayOpen) return;
    const breath = setTimeout(open, 300); // so the end of the question is not recorded
    return () => clearTimeout(breath);
  }, [mayOpen]);

  const look = useEffectEvent(() => {
    const frames = voice.frames.current;
    const due = handsFree && hears && countWords(voice.words) > 0 ? sendsIn(frames, held) : null;
    if (due === 0) send();
    else setLeft(due);
  });
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(look, 250);
    return () => clearInterval(timer);
  }, [live]);

  return {
    voice, aloud, speech, setSpeech, hears, live, left, start, send,
    notYet: () => {
      setHeld(voice.frames.current.at(-1)?.at ?? -1);
      setLeft(null);
    },
    myTurn: () => {
      if (!aloud.speaking) setRead(true); // it was read already, or never will be
    },
  };
}
