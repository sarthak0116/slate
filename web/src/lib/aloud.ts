"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiFetch } from "./api";

type Reader = Pick<SpeechSynthesisVoice, "name" | "lang" | "localService" | "voiceURI">;

// Voices a Mac has for fun. Nobody practises an interview with them.
const JOKES =
  /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|eddy|flo|fred|good news|grandma|grandpa|jester|junior|kathy|organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i;
const BETTER = /premium|enhanced|natural|neural/i;
const langOf = (v: Reader) => v.lang.replace("_", "-");

/** This device's voices that can read a question, best first. Not the browser maker's online ones: a follow-up can quote
 *  the person's own answer, and Slate tells them of one speech service only. */
export function readers<V extends Reader>(voices: readonly V[], language: string): V[] {
  const rank = (v: V) => (langOf(v) === language ? 0 : langOf(v) === "en-IN" ? 2 : 4) + (BETTER.test(v.name) ? 0 : 1);
  const first = new Set<string>(); // a Mac can list one voice twice
  return voices
    .filter((v) => v.localService && /^en\b/.test(langOf(v)) && !JOKES.test(v.name) && !first.has(v.voiceURI) && first.add(v.voiceURI))
    .sort((a, b) => rank(a) - rank(b));
}

/* The browser's voices, which some browsers only have a moment after the page. */
const NONE: SpeechSynthesisVoice[] = [];
let voices = NONE;
const load = () => (voices = readers(speechSynthesis.getVoices(), navigator.language));
function onVoices(changed: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  const again = () => {
    load();
    changed();
  };
  speechSynthesis.addEventListener("voiceschanged", again);
  return () => speechSynthesis.removeEventListener("voiceschanged", again);
}
const nowVoices = () => (voices.length || !("speechSynthesis" in window) ? voices : load().length ? voices : (voices = NONE));

/* The one picked, or "off", kept per browser like the theme. */
const KEY = "slate-voice";
const CHANGED = "slate:voice-changed";
let memory: string | null = null; // when storage is blocked, the choice lasts for this page only
function stored(): string | null {
  if (memory) return memory;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function onPick(changed: () => void) {
  addEventListener(CHANGED, changed);
  return () => removeEventListener(CHANGED, changed);
}
export function pickVoice(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    memory = id;
  }
  dispatchEvent(new Event(CHANGED));
}

/* The natural voices the server has, by name: undefined until it has answered. */
const HEARD = "slate:natural-voice";
let natural: string[] | undefined;
const NO_NAMES: string[] = [];
function setNatural(names: string[]) {
  natural = names;
  dispatchEvent(new Event(HEARD));
}
function onNatural(changed: () => void) {
  addEventListener(HEARD, changed);
  return () => removeEventListener(HEARD, changed);
}
export async function findNatural(token: string) {
  if (natural?.length) return; // with none, it asks again next time: the server may have been out of reach
  setNatural(await apiFetch<{ voices: string[] }>("/v1/speech", token).then((r) => r.voices, () => NO_NAMES));
}

/** A natural voice as a reader is this and its name, so that it is never mistaken for a voice of the device. */
export const NATURAL = "natural:";
/** Fetches Slate's words in the natural voice of this name. */
export type Sound = (voice: string) => Promise<Blob>;
// What is being said. Held here, because Chrome drops the end of an utterance nothing points at.
let current: { stop: () => void } | null = null;
let last: { words: string; reader: string; url: string } | null = null; // so that hearing it again costs nothing

export type Aloud = {
  voices: SpeechSynthesisVoice[];
  /** The natural voices, by name. */
  natural: string[];
  /** Who reads: NATURAL and a name, a voice of this device, null for nobody, undefined while that is being found out. */
  reader: string | null | undefined;
  speaking: boolean;
  /** The natural voice that could not be had just now, so that the device's own reads. */
  failed: string | null;
  /** Reads the words, then calls `then` if they were read to the end. `sound` is for when a natural voice reads. */
  say: (words: string, then?: () => void, sound?: Sound) => void;
  hush: () => void;
};

/** Reads Slate's words aloud: in a natural voice, or in one of this device's own when that is picked or it fails. */
export function useAloud(): Aloud {
  const all = useSyncExternalStore(onVoices, nowVoices, () => NONE);
  const picked = useSyncExternalStore(onPick, stored, () => null);
  const names = useSyncExternalStore(onNatural, () => natural, () => undefined);
  const own = all.find((v) => v.voiceURI === picked);
  const voice = own ?? all[0] ?? null;
  const name = names?.find((n) => NATURAL + n === picked) ?? names?.[0];
  const reader =
    picked === "off" ? null : own ? own.voiceURI : names === undefined ? undefined : name ? NATURAL + name : (voice?.voiceURI ?? null);
  const [speaking, setSpeaking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const hush = useCallback(() => {
    current?.stop();
    current = null;
    setSpeaking(false);
  }, []);
  const say = useCallback<Aloud["say"]>(
    (words, then, sound) => {
      hush();
      if (!reader) return;
      const me = { stop: () => {} };
      current = me;
      const began = () => current === me && setSpeaking(true);
      const over = (whole: boolean) => {
        if (current !== me) return; // something else is being said by now
        current = null;
        setSpeaking(false);
        if (whole) then?.();
      };
      const withDevice = () => {
        if (current !== me) return;
        if (!voice) return over(true); // nobody can read it, but it can be read on the page
        const u = new SpeechSynthesisUtterance(words);
        u.voice = voice;
        u.lang = voice.lang;
        u.onstart = began;
        u.onend = () => over(true);
        u.onerror = () => over(false); // a browser says nothing on a page nobody has touched yet
        me.stop = () => speechSynthesis.cancel();
        speechSynthesis.speak(u);
      };
      if (!reader.startsWith(NATURAL) || !sound) return withDevice();
      void (async () => {
        try {
          if (last?.words !== words || last.reader !== reader) {
            const name = reader.slice(NATURAL.length);
            const made = await sound(name).catch((e) => {
              setFailed(name);
              throw e;
            });
            setFailed(null);
            const url = URL.createObjectURL(made);
            if (last) URL.revokeObjectURL(last.url);
            last = { words, reader, url };
          }
          if (current !== me) return;
          const audio = new Audio(last.url);
          audio.onplaying = began;
          audio.onended = () => over(true);
          me.stop = () => audio.pause();
          await audio.play();
        } catch {
          withDevice();
        }
      })();
    },
    [voice, reader, hush],
  );
  useEffect(() => hush, [hush]);
  return { voices: all, natural: names ?? NO_NAMES, reader, speaking, failed: reader === NATURAL + failed ? failed : null, say, hush };
}
