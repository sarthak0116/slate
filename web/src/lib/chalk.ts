"use client";

import { useCallback, useEffect, useSyncExternalStore, type RefObject } from "react";
import type { Frame } from "./voice";

/** Chalk is Slate's mascot and its icon. The first seven moods are always something Slate is really doing. The last two
 *  answer the person's own hand (lib/pet.ts): happy when Chalk is pressed, held while it is dragged. */
export type Mood = "idle" | "reading" | "backed" | "missing" | "listening" | "speaking" | "waiting" | "happy" | "held";
export type Actor = "calm" | "playful" | "cheeky";
export type Style = "mix" | Actor;

export const STYLES: { id: Style; name: string; line: string }[] = [
  { id: "mix", name: "Mixed", line: "Playful with good news, gentle with bad." },
  { id: "calm", name: "Calm", line: "Small nods and slow blinks." },
  { id: "playful", name: "Playful", line: "Hops, and tosses its chalk when a claim checks out." },
  { id: "cheeky", name: "Cheeky", line: "Winks, and gives a side-eye to claims you can’t back." },
];

/** Who acts a mood. Mixed keeps the jokes away from bad news and from moments that need quiet. */
export function actorFor(style: Style, mood: Mood): Actor {
  if (style !== "mix") return style;
  return mood === "missing" || mood === "listening" || mood === "speaking" || mood === "waiting" ? "calm" : "playful";
}

export const readStyle = (raw: string | null): Style => STYLES.find((s) => s.id === raw)?.id ?? "mix";

/** From here on, out of 5, an interview went well. */
export const GOOD_SCORE = 3.5;

/** An interview score out of 5, as a mood. */
export const scoreMood = (score: number): Mood => (score >= GOOD_SCORE ? "backed" : score >= 2.5 ? "idle" : "missing");

/** The skills a role asks for, as a mood: all there, at least half there, or mostly not. */
export const matchMood = (have: number, missing: number): Mood =>
  missing === 0 && have > 0 ? "backed" : have >= missing ? "idle" : "missing";

const KEY = "slate-chalk";
const CHANGED = "slate:chalk-changed";
let memory: Style | null = null; // when storage is blocked, the choice lasts for this page only

function stored(): Style {
  if (memory) return memory;
  try {
    return readStyle(localStorage.getItem(KEY));
  } catch {
    return "mix";
  }
}

function subscribe(onChange: () => void) {
  addEventListener("storage", onChange); // another tab
  addEventListener(CHANGED, onChange); // this tab
  return () => {
    removeEventListener("storage", onChange);
    removeEventListener(CHANGED, onChange);
  };
}

/** The style picked in Settings, remembered per browser like the theme. */
export function useChalkStyle(): [Style, (style: Style) => void] {
  const style = useSyncExternalStore(subscribe, stored, () => "mix" as const);
  const set = useCallback((next: Style) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      memory = next;
    }
    dispatchEvent(new Event(CHANGED));
  }, []);
  return [style, set];
}

/* What parts of the page say is happening. The latest one wins over the mood of the place Chalk stands in. */
export type Said = { mood: Mood; frames?: RefObject<Frame[]> };
let said: Said[] = [];
const hearers = new Set<() => void>();
const tell = () => hearers.forEach((hear) => hear());

export const nowSaid = (): Said | null => said.at(-1) ?? null;
export function onSaid(hear: () => void): () => void {
  hearers.add(hear);
  return () => void hearers.delete(hear);
}

/** Tells the page's Chalk what is happening here, for as long as it is; null says nothing. With the frames of a live
 *  recording, the strokes on its face are the person's own voice. */
export function useChalkMood(mood: Mood | null, frames?: RefObject<Frame[]>) {
  useEffect(() => {
    if (!mood) return;
    const mine: Said = { mood, frames };
    said = [...said, mine];
    tell();
    return () => {
      said = said.filter((s) => s !== mine);
      tell();
    };
  }, [mood, frames]);
}
