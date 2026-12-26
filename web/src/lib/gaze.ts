import gsap from "gsap";

type Watcher = { x: gsap.QuickToFunc; y: gsap.QuickToFunc; near: number; reach: [number, number] };
const watchers = new Map<Element, Watcher>();

function look(e: PointerEvent) {
  // Every place is read before any eye moves: a read after a move makes the browser lay the page out again.
  const places = [...watchers].map(([el, w]) => ({ w, r: el.getBoundingClientRect() }));
  for (const { w, r } of places) {
    if (r.bottom < 0 || r.top > innerHeight) continue; // nobody sees these eyes
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const far = Math.max(w.near, Math.hypot(dx, dy));
    w.x((dx / far) * w.reach[0]);
    w.y((dy / far) * w.reach[1]);
  }
}

/** Eyes that follow the pointer: `gaze` moves up to `reach` px, less when the pointer is within `near` px of the middle of
 *  `el`. Gives back how to stop them. */
export function follow(el: Element, gaze: Element, { near, reach, duration, ease }: { near: number; reach: [number, number]; duration: number; ease: string }): () => void {
  if (!watchers.size) addEventListener("pointermove", look, { passive: true });
  watchers.set(el, { x: gsap.quickTo(gaze, "x", { duration, ease }), y: gsap.quickTo(gaze, "y", { duration, ease }), near, reach });
  return () => {
    watchers.delete(el);
    if (!watchers.size) removeEventListener("pointermove", look);
  };
}
