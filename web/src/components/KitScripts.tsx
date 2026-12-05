"use client";

import { useEffect } from "react";

let started = false;

function load(src: string) {
  return new Promise<void>((resolve) => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = src;
    s.onload = s.onerror = () => resolve();
    document.body.append(s);
  });
}

/** The taste-skill kit's behaviour (nav sheet, hero entrance, hover layer, card loops). It edits the
 *  DOM React rendered (classes, attributes, pause buttons), so it may only start once hydration is
 *  done: an effect runs after the hydrated tree commits. system.js first, then motion.js, as the kit
 *  requires. Once per document, also under Strict Mode's second effect run. */
export function KitScripts() {
  useEffect(() => {
    if (started) return;
    started = true;
    load("/assets/system.js").then(() => load("/assets/motion/motion.js"));
  }, []);
  return null;
}
