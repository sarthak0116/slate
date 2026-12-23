"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { detectPitch, rms, type Frame } from "./voice";

const READ_EVERY_MS = 50;
export const MAX_ANSWER_MS = 5 * 60_000;

/** The parts of the Web Speech API used here; TypeScript's DOM library does not have them yet. */
type Recognition = EventTarget & {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  start: (track?: MediaStreamTrack) => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
type Pack = { langs: string[]; processLocally: boolean };
type RecognitionClass = {
  new (): Recognition;
  available?: (o: Pack) => Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  install?: (o: Pack) => Promise<boolean>;
};

function recognitionClass(): RecognitionClass | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const languages = () => [...new Set([navigator.language, "en-IN", "en-US"].filter((l) => l.startsWith("en")))];

/** How this browser can turn speech into words.
 *  "device": on this machine, so no sound leaves it. "download": the same, after a one-time download.
 *  "service": only by sending the sound to the browser maker's own service, so Slate asks first. */
export type Speech = { how: "checking" | "none" | "service" } | { how: "device" | "download"; lang: string };

export async function findSpeech(): Promise<Speech> {
  const Cls = recognitionClass();
  if (!Cls) return { how: "none" };
  // Brave has the parts but blocks the service behind them, so they only ever fail.
  const service = "brave" in navigator ? "none" : "service";
  let download: string | null = null;
  if (Cls.available) {
    for (const lang of languages()) {
      const state = await Cls.available({ langs: [lang], processLocally: true }).catch(() => "unavailable");
      if (state === "available") return { how: "device", lang };
      if (state !== "unavailable") download ??= lang;
    }
  }
  return download && Cls.install ? { how: "download", lang: download } : { how: service };
}

export async function downloadSpeech(lang: string): Promise<boolean> {
  return (await recognitionClass()?.install?.({ langs: [lang], processLocally: true }).catch(() => false)) ?? false;
}

export type Voice = {
  state: "idle" | "asking" | "live" | "done" | "denied" | "unsupported";
  /** Every reading of the current or last recording. A ref, so 20 readings a second re-render nothing. */
  frames: RefObject<Frame[]>;
  seconds: number;
  /** What has been heard so far, when words are being recognised. */
  words: string;
  start: (words?: { lang: string; onDevice: boolean; onFail: () => void } | null) => Promise<void>;
  stop: () => void;
  reset: () => void;
};

/** The microphone, measured in the browser. The sound is read and dropped: never stored, never sent by Slate. */
export function useVoice(): Voice {
  const [state, setState] = useState<Voice["state"]>("idle");
  const [seconds, setSeconds] = useState(0);
  const [words, setWords] = useState("");
  const frames = useRef<Frame[]>([]);
  const close = useRef<(() => void) | null>(null);
  const attempt = useRef(0); // a permission answered after the person moved on is dropped

  const release = useCallback(() => {
    attempt.current += 1;
    close.current?.();
    close.current = null;
  }, []);
  useEffect(() => release, [release]);

  const stop = useCallback(() => {
    const was = close.current !== null;
    release();
    setState(was ? "done" : "idle");
  }, [release]);

  const reset = useCallback(() => {
    release();
    frames.current = [];
    setWords("");
    setSeconds(0);
    setState("idle");
  }, [release]);

  const start = useCallback<Voice["start"]>(
    async (hear = null) => {
      reset();
      const mine = attempt.current;
      if (!navigator.mediaDevices?.getUserMedia) return setState("unsupported");
      setState("asking");
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        if (mine === attempt.current) setState((e as DOMException).name === "NotFoundError" ? "unsupported" : "denied");
        return;
      }
      if (mine !== attempt.current) return stream.getTracks().forEach((t) => t.stop());

      const audio = new AudioContext();
      void audio.resume();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      audio.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const began = performance.now();
      const timer = setInterval(() => {
        const at = performance.now() - began;
        analyser.getFloatTimeDomainData(samples);
        frames.current.push({ at, level: rms(samples), pitch: detectPitch(samples, audio.sampleRate) });
        setSeconds(Math.floor(at / 1000));
        if (at >= MAX_ANSWER_MS) stop();
      }, READ_EVERY_MS);

      let live = true;
      let rec: Recognition | null = null;
      const Cls = hear ? recognitionClass() : null;
      if (hear && Cls) {
        let kept = ""; // the words of earlier runs: the browser ends a run by itself after a long pause
        let run = "";
        rec = new Cls();
        rec.lang = hear.lang;
        rec.continuous = true;
        rec.interimResults = true;
        if (hear.onDevice) rec.processLocally = true;
        rec.onresult = (e) => {
          run = Array.from(e.results, (r) => r[0].transcript.trim()).join(" ");
          if (live) setWords([kept, run].filter(Boolean).join(" "));
        };
        const listen = () => {
          try {
            rec!.start(stream.getAudioTracks()[0]);
          } catch {
            // it is already running, or refused: the answer can still be typed
          }
        };
        let refused = false;
        rec.onerror = (e) => {
          refused = !["no-speech", "aborted"].includes(e.error);
          if (refused && live) hear.onFail();
        };
        rec.onend = () => {
          kept = [kept, run].filter(Boolean).join(" ");
          run = "";
          if (live && !refused) listen();
        };
        listen();
      }

      close.current = () => {
        live = false;
        clearInterval(timer);
        rec?.abort();
        stream.getTracks().forEach((t) => t.stop());
        void audio.close();
      };
      setState("live");
    },
    [reset, stop],
  );

  return { state, frames, seconds, words, start, stop, reset };
}
