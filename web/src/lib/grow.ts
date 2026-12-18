import { useLayoutEffect, useState, type RefObject } from "react";

/** The motion rules in numbers; theme.css has the same four as --enter, --exit, --ease-out and --ease-in. */
export const ENTER_MS = 240;
export const EXIT_MS = 120;
export const EASE_OUT = "cubic-bezier(.2, .8, .2, 1)";
export const EASE_IN = "cubic-bezier(.4, 0, 1, 1)";

type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;

export const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The scale and transform-origin (px from the box's corner) that draw `box` inside `trigger`, centred on it. */
export function growth(box: Rect, trigger: Rect): { scale: number; x: number; y: number } {
  const scale = Math.min(trigger.width / box.width, trigger.height / box.height, 0.95);
  const origin = (start: number, size: number, from: number, fromSize: number) =>
    (from + fromSize / 2 - start - (scale * size) / 2) / (1 - scale);
  return {
    scale,
    x: origin(box.left, box.width, trigger.left, trigger.width),
    y: origin(box.top, box.height, trigger.top, trigger.height),
  };
}

/** What each grown element came from: the trigger itself, and where it was in case it has left the page. */
const sources = new WeakMap<HTMLElement, { trigger: Element | null; offset: Rect }>();

const rectOf = (el: Element): Rect => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
};

/** Runs one way or the other from wherever the element is now. False when a later run replaced this one. */
function run(el: HTMLElement, way: "in" | "out", from: (box: Rect) => Rect): Promise<boolean> {
  const fade = lessMotion();
  const last = el.getAnimations().find((a) => a.id === "grow");
  const style = getComputedStyle(el);
  const now = last && (fade ? { opacity: style.opacity } : { transform: style.transform });
  last?.cancel();

  const { scale, x, y } = growth(rectOf(el), from(rectOf(el)));
  el.style.transformOrigin = `${x}px ${y}px`;
  const small = fade ? { opacity: 0 } : { transform: `scale(${scale})` };
  const full = fade ? { opacity: 1 } : { transform: "scale(1)" };
  const animation = el.animate(way === "in" ? [now ?? small, full] : [now ?? full, small], {
    id: "grow",
    duration: way === "in" && !fade ? ENTER_MS : EXIT_MS,
    easing: way === "in" ? EASE_OUT : EASE_IN,
    fill: way === "in" ? "none" : "forwards", // stays shrunk until it is taken away
  });
  return animation.finished.then(
    () => true,
    () => false,
  );
}

/** Scales `el` up out of what opened it (a plain short fade under reduced motion). */
export function growIn(el: HTMLElement, trigger: Element | Rect): Promise<boolean> {
  return run(el, "in", (box) => {
    const t = trigger instanceof Element ? rectOf(trigger) : trigger;
    sources.set(el, {
      trigger: trigger instanceof Element ? trigger : null,
      offset: { ...t, left: t.left - box.left, top: t.top - box.top },
    });
    return t;
  });
}

/** Scales `el` back down into what it grew out of. Take it off the page once this resolves true. */
export function shrinkOut(el: HTMLElement): Promise<boolean> {
  return run(el, "out", (box) => {
    const source = sources.get(el);
    if (!source) return box;
    if (source.trigger?.isConnected) return rectOf(source.trigger);
    return { ...source.offset, left: source.offset.left + box.left, top: source.offset.top + box.top };
  });
}

/** A panel that grows out of `trigger` when `open` turns true, and stays `mounted` until it has shrunk back. */
export function useGrow(open: boolean, panel: RefObject<HTMLElement | null>, trigger: RefObject<Element | null>): boolean {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!mounted || !el) return;
    if (open) {
      void growIn(el, trigger.current ?? el);
      return;
    }
    let live = true;
    void shrinkOut(el).then((done) => {
      if (live && done) setMounted(false);
    });
    return () => {
      live = false;
    };
  }, [open, mounted, panel, trigger]);

  return mounted;
}
