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

/** The taste-skill kit's behaviour (nav sheet, hover layer, card loops). It edits the DOM React rendered (classes,
 *  attributes, pause buttons), so it may only start once that DOM is hydrated. Each page renders it beside its own
 *  content for that reason: from the root layout it started before the page inside had hydrated, and React threw the
 *  page away and drew it again. system.js first, then motion.js, as the kit requires. Once per document, also under
 *  Strict Mode's second effect run. */
export function KitScripts() {
  useEffect(() => {
    if (started) return;
    started = true;
    load("/assets/system.js").then(() => load("/assets/motion/motion.js"));
  }, []);
  return null;
}
