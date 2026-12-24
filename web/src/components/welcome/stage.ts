import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import { curve, PLAIN, type Point } from "@/lib/smile";

type XY = [number, number];
type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

const clamp = gsap.utils.clamp;
const middle = (r: Box): XY => [r.left + r.width / 2, r.top + r.height / 2];

/** What moves on the welcome's slate. Everything here runs on elements React never styles itself. */
export type Parts = {
  root: HTMLElement;
  /** The slate: its frame, and the board in it. */
  slate: HTMLElement;
  rim: HTMLElement;
  board: HTMLElement;
  stick: HTMLElement;
  duster: HTMLElement;
  /** What carries the face about. The face itself is moved by the hand on it (lib/pet.ts). */
  seat: HTMLElement;
  face: SVGSVGElement;
};

export type Stage = ReturnType<typeof makeStage>;

/** The chalk, the duster and the slate itself: what each does on the welcome. A promise given back settles once, when the
 *  move is over or something else has taken its place. */
export function makeStage(el: Parts) {
  const still = lessMotion();
  const { root, slate, rim, board, stick, duster, seat, face } = el;
  const part = <T extends SVGElement = SVGElement>(name: string) => face.querySelector<T>(`.wl__${name}`)!;
  const [gaze, eyes, lips, mouth, bite] = [part("gaze"), part("eyes"), part("lips"), part<SVGPathElement>("mouth"), part("bite")];

  let writing = false;
  let ink: gsap.core.Timeline | null = null;
  let demo: gsap.core.Timeline | null = null;
  let look: () => XY | null = () => null;
  const going: gsap.core.Animation[] = [];
  const bits = new Set<HTMLElement>();

  /* ---------------------------------------------- places on the screen */
  /** Where the chalk's tip or the duster's middle is when it lies on the ledge. */
  const home = (it: HTMLElement): XY => {
    const r = slate.getBoundingClientRect();
    return [r.left + it.offsetLeft + (it === stick ? it.offsetWidth : it.offsetWidth / 2), r.top + it.offsetTop + it.offsetHeight / 2];
  };
  const scaleOf = (r: Box) => r.width / 74;
  const toFace = (x: number, y: number): Point => {
    const r = face.getBoundingClientRect();
    return [(x - r.left) / scaleOf(r) + 23, (y - r.top) / scaleOf(r) + 23];
  };
  const fromFace = ([x, y]: Point): XY => {
    const r = face.getBoundingClientRect();
    return [(x - 23) * scaleOf(r) + r.left, (y - 23) * scaleOf(r) + r.top];
  };
  const tip = (): XY => {
    const [x, y] = home(stick);
    return [x + Number(gsap.getProperty(stick, "x")), y + Number(gsap.getProperty(stick, "y"))];
  };
  const held = ([x, y]: XY, more: gsap.TweenVars = {}): gsap.TweenVars => {
    const [hx, hy] = home(stick);
    return { x: x - hx, y: y - hy, rotation: 130, ...more };
  };
  const putBack = () => void gsap.to(stick, { x: 0, y: 0, rotation: 0, duration: still ? 0 : 0.6, ease: "power3.inOut", overwrite: true });

  /** Crumbs of chalk, or scraps of paper. */
  const crumbs = ([x, y]: XY, count = 3, spread = 26, paper = false) => {
    if (still) return;
    for (let i = 0; i < count; i++) {
      const bit = document.createElement("i");
      const size = gsap.utils.random(paper ? 6 : 2.5, paper ? 13 : 6);
      bit.className = "wl__bit";
      bit.dataset.of = paper ? "paper" : "chalk";
      bit.ariaHidden = "true";
      root.append(bit);
      bits.add(bit);
      gsap.fromTo(
        bit,
        { x, y, width: size, height: size, opacity: 0.95 },
        {
          x: x + gsap.utils.random(-spread, spread),
          y: y + gsap.utils.random(40, 150),
          rotation: gsap.utils.random(-200, 200),
          opacity: 0,
          duration: gsap.utils.random(0.6, 1.1),
          ease: "power1.in",
          onComplete() {
            bits.delete(bit);
            bit.remove();
          },
        },
      );
    }
  };

  /* ---------------------------------------------- the chalk writes */
  /** The headline as the lines it wraps into, each its own element. The heading is thrown away with its words, so React
   *  never meets what is done to it here. */
  const linesOf = (h: HTMLElement): HTMLElement[] => {
    const words = (h.textContent ?? "").split(" ");
    h.setAttribute("aria-label", words.join(" "));
    const spans = words.map((word) => {
      const s = document.createElement("span");
      s.style.display = "inline-block";
      s.textContent = word;
      return s;
    });
    h.replaceChildren(...spans.flatMap((s, i) => (i ? [document.createTextNode(" "), s] : [s])));
    const lines: string[][] = [];
    let top = NaN;
    spans.forEach((s, i) => {
      if (!(Math.abs(s.offsetTop - top) <= 4)) {
        lines.push([]);
        top = s.offsetTop;
      }
      lines[lines.length - 1].push(words[i]);
    });
    const out = lines.map((line) => {
      const s = document.createElement("span");
      s.className = "wl__line";
      s.ariaHidden = "true";
      s.textContent = line.join(" ");
      return s;
    });
    h.replaceChildren(...out);
    return out;
  };

  const finish = () => {
    ink?.progress(1);
    ink = null;
  };

  /** Writes the headline, uncovering each line by a soft edge under the chalk, then lets the rest rise. */
  const write = (h: HTMLElement, rest: Element[] = []) =>
    new Promise<void>((done) => {
      finish();
      demo?.kill();
      if (still) {
        putBack();
        return done();
      }
      const cover = (line: HTMLElement, x: number) => {
        line.style.maskImage = `linear-gradient(90deg, #000 ${x - 26}px, transparent ${x + 10}px)`;
      };
      const lines = linesOf(h).map((line) => {
        const r = line.getBoundingClientRect();
        cover(line, -20);
        return { line, x: r.left, y: r.top + r.height * 0.52, w: r.width, h: r.height };
      });
      const [hx, hy] = home(stick);
      const at = (x: number, y: number) => gsap.set(stick, { x: x - hx, y: y - hy });
      const t = gsap.timeline();
      ink = t;
      writing = true;
      gsap.killTweensOf(stick);
      if (rest.length) gsap.set(rest, { opacity: 0, y: 18 });
      t.to(stick, held([lines[0].x, lines[0].y], { duration: 0.42, ease: "power3.inOut" }), 0);
      lines.forEach((l, i) => {
        if (i) {
          const from = lines[i - 1];
          const s = { v: 0 };
          t.to(s, {
            v: 1,
            duration: 0.22,
            ease: "sine.inOut",
            onUpdate: () => at(from.x + from.w + (l.x - from.x - from.w) * s.v, from.y + (l.y - from.y) * s.v - Math.sin(s.v * Math.PI) * l.h * 0.22),
          });
        }
        const p = { v: 0 };
        const turns = Math.max(2, Math.round(l.w / 150));
        t.to(p, {
          v: 1,
          duration: clamp(0.32, 0.75, l.w / 900),
          ease: "sine.inOut",
          onUpdate() {
            const x = p.v * l.w;
            cover(l.line, x + (p.v === 1 ? 60 : 0));
            at(l.x + x, l.y + Math.sin(p.v * Math.PI * 2 * turns) * l.h * 0.09 * Math.sin(p.v * Math.PI));
          },
          onComplete() {
            l.line.style.maskImage = "";
            crumbs([l.x + l.w, l.y], 2);
          },
        });
      });
      // It says the words as they are written.
      if (mouth.getAttribute("d")) {
        const times = Math.max(1, Math.round(t.duration() / 0.13) - 3) | 1;
        t.fromTo(lips, { scaleY: 0.72, svgOrigin: "60 74" }, { scaleY: 1.08, duration: 0.13, repeat: times, yoyo: true, ease: "sine.inOut" }, 0.3);
      }
      const end = t.duration();
      if (rest.length) t.to(rest, { opacity: 1, y: 0, duration: 0.5, stagger: 0.07, ease: "power3.out", clearProps: "opacity,transform" }, end * 0.72);
      let over = false; // a finished timeline can run its callbacks again when its tweens are killed
      t.add(() => {
        if (over) return;
        over = true;
        writing = false;
        gsap.to(lips, { scaleY: 1, duration: 0.2 });
        putBack();
        done();
      }, end);
    });

  /** The duster takes words off the slate: left to right going on (1), right to left going back (-1). */
  const wipe = (it: HTMLElement, way: 1 | -1) =>
    new Promise<void>((done) => {
      finish();
      if (still) return done();
      const parts = it.matches("h1") ? [...it.children, it] : [...it.querySelectorAll("h1 > *, p, button, .wl__row:not([data-wait]), .paper")];
      const rects = parts.map((p) => p.getBoundingClientRect()).filter((r) => r.width && r.height);
      if (!rects.length) return done();
      const left = Math.min(...rects.map((r) => r.left)) - 30;
      const right = Math.max(...rects.map((r) => r.right)) + 30;
      const [top, bottom] = [Math.min(...rects.map((r) => r.top)), Math.max(...rects.map((r) => r.bottom))];
      const own = it.getBoundingClientRect();
      const [hx, hy] = home(duster);
      const y = (top + bottom) / 2;
      const size = clamp(0.8, 1.9, (bottom - top) / (duster.offsetWidth * 1.25));
      const sweep = Math.max(0, (bottom - top) / 2 - (duster.offsetWidth * size) / 2);
      const x = (v: number) => (way > 0 ? left + (right - left) * v : right - (right - left) * v);
      const p = { v: 0 };
      gsap.killTweensOf(duster);
      gsap
        .timeline()
        .to(duster, { x: x(0) - hx, y: y - hy, rotation: 90, scale: size, duration: 0.26, ease: "power2.inOut" })
        .to(p, {
          v: 1,
          duration: clamp(0.3, 0.46, (right - left) / 1900),
          ease: "sine.inOut",
          onUpdate() {
            const at = x(p.v) - own.left;
            it.style.maskImage = way > 0 ? `linear-gradient(90deg, transparent ${at - 8}px, #000 ${at + 26}px)` : `linear-gradient(90deg, #000 ${at - 26}px, transparent ${at + 8}px)`;
            gsap.set(duster, { x: x(p.v) - hx, y: y - hy + Math.sin(p.v * Math.PI * 3) * sweep });
          },
          onComplete() {
            crumbs([x(1), bottom], 4, 50);
            // Whoever asked puts the next words up before the browser paints, so the old ones never show again.
            done();
            queueMicrotask(() => void (it.style.maskImage = ""));
          },
        })
        .to(duster, { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.5, ease: "power3.inOut" });
    });

  /* ---------------------------------------------- the face */
  /** Runs `change`, then takes the face from where it stood to where that has put it. */
  const carry = (change: () => void) => {
    const was = seat.getBoundingClientRect();
    change();
    gsap.killTweensOf(seat);
    gsap.set(seat, { clearProps: "transform" });
    const now = seat.getBoundingClientRect();
    if (still || !was.width || Math.abs(was.width - now.width) + Math.abs(was.top - now.top) + Math.abs(was.left - now.left) < 2) return;
    const [[wx, wy], [nx, ny]] = [middle(was), middle(now)];
    gsap.fromTo(seat, { x: wx - nx, y: wy - ny, scale: was.width / now.width }, { x: 0, y: 0, scale: 1, duration: 0.7, ease: "expo.out", clearProps: "transform" });
  };

  /** The slate opens: chalk draws two eyes, and they look about. */
  const arrive = () =>
    new Promise<void>((done) => {
      if (still) return done();
      const both = [...eyes.children];
      gsap.set(both, { scale: 0, transformOrigin: "50% 50%" });
      const t = gsap.timeline({ delay: 0.35 });
      going.push(t);
      both.forEach((eye, i) => {
        const [cx, cy] = fromFace([i ? 77 : 43, 52]);
        const r = scaleOf(face.getBoundingClientRect()) * 5;
        const p = { v: 0 };
        t.to(stick, held([cx + r, cy], { duration: i ? 0.24 : 0.6, ease: "power3.inOut" }))
          .to(p, {
            v: 1,
            duration: 0.34,
            ease: "none",
            onUpdate: () => void gsap.set(stick, held([cx + Math.cos(p.v * 4 * Math.PI) * r, cy + Math.sin(p.v * 4 * Math.PI) * r])),
            onComplete: () => crumbs([cx, cy + r]),
          })
          .to(eye, { scale: 1, duration: 0.36, ease: "back.out(2)" }, "<");
      });
      t.to(stick, { x: 0, y: 0, rotation: 0, duration: 0.6, ease: "power3.inOut" })
        .to(eyes, { keyframes: { scaleY: [1, 0.08, 1, 0.08, 1] }, svgOrigin: "60 52", duration: 0.5 }, "<.1")
        .to(gaze, { x: -5, duration: 0.26, ease: "power3.out" }, "<.35")
        .to(gaze, { x: 5, duration: 0.34, ease: "power3.inOut", delay: 0.12 })
        .to(gaze, { x: 0, duration: 0.26, ease: "power3.out", delay: 0.12 })
        .add(done);
    });

  /** It watches the chalk while that writes, else whatever `look` says, and blinks. Once it has arrived. */
  const wake = (at: () => XY | null) => {
    look = at;
    if (still) return;
    const x = gsap.quickTo(gaze, "x", { duration: 0.32, ease: "power3.out" });
    const y = gsap.quickTo(gaze, "y", { duration: 0.32, ease: "power3.out" });
    gsap.ticker.add(watch);
    function watch(_: number, __: number, frame: number) {
      if (frame % 3) return;
      const to = writing ? tip() : look();
      const [cx, cy] = middle(face.getBoundingClientRect());
      x(to ? clamp(-5, 5, (to[0] - cx) / 60) : 0);
      y(to ? clamp(-3.5, 4, (to[1] - cy) / 70) : 0);
    }
    stopWatching = () => gsap.ticker.remove(watch);
    going.push(gsap.timeline({ repeat: -1, delay: 4, repeatDelay: 3.4 }).to(eyes, { scaleY: 0.08, svgOrigin: "60 52", duration: 0.08 }).to(eyes, { scaleY: 1, duration: 0.13 }));
  };
  let stopWatching = () => {};

  /** Traces the missing smile, over and over, until somebody draws. */
  const suggest = () => {
    if (still) return;
    demo?.kill();
    const p = { v: 0 };
    demo = gsap
      .timeline({ repeat: -1, repeatDelay: 2.6, delay: 1.6 })
      .add(() => void gsap.to(stick, held(fromFace(PLAIN[0]), { duration: 0.5, ease: "power3.inOut" })))
      .to(p, { v: 1, duration: 0.95, delay: 0.55, ease: "sine.inOut", onUpdate: () => void gsap.set(stick, held(fromFace(PLAIN[Math.round(p.v * 20)]))) });
  };

  /** The chalk goes where the pointer is. */
  const follow = (to: XY) => {
    demo?.kill();
    gsap.to(stick, held(to, { duration: 0.14, ease: "power2.out", overwrite: "auto" }));
  };

  const sketch = (points: Point[]) => mouth.setAttribute("d", curve(points));

  /** The stroke just drawn slides into its place on the face. */
  const settle = (from: Point[], to: Point[]) =>
    new Promise<void>((done) => {
      putBack();
      if (still) return done();
      const t = { v: 0 };
      gsap.to(t, {
        v: 1,
        duration: 0.62,
        ease: "back.inOut(1.3)",
        onUpdate: () => sketch(from.map((q, i) => [q[0] + (to[i][0] - q[0]) * t.v, q[1] + (to[i][1] - q[1]) * t.v])),
        onComplete: done,
      });
    });

  /** The chalk draws the smile by itself. */
  const smile = () =>
    new Promise<void>((done) => {
      finish();
      demo?.kill();
      if (still) return done();
      const p = { v: 0 };
      gsap
        .timeline({
          onComplete() {
            putBack();
            done();
          },
        })
        .to(stick, held(fromFace(PLAIN[0]), { duration: 0.4, ease: "power3.inOut", overwrite: "auto" }))
        .to(p, {
          v: 1,
          duration: 0.55,
          ease: "sine.inOut",
          onUpdate() {
            const k = Math.max(2, Math.round(p.v * 20));
            sketch(PLAIN.slice(0, k + 1));
            gsap.set(stick, held(fromFace(PLAIN[k])));
          },
        });
    });

  /* ---------------------------------------------- it takes the resume */
  const gape = (open: boolean) => {
    gsap.killTweensOf(bite);
    if (still) return;
    gsap.to(bite, { opacity: open ? 1 : 0, scale: open ? 1 : 0.3, svgOrigin: "60 76", duration: 0.2, ease: open ? "back.out(2.4)" : "power2.in" });
    gsap.to(lips, { opacity: open ? 0 : 1, duration: 0.12 });
  };

  /** The paper goes up, into the mouth, and is chewed. */
  const eat = (paper: HTMLElement) =>
    new Promise<void>((done) => {
      finish();
      if (still) return done();
      gape(true);
      const from = paper.getBoundingClientRect();
      const at = fromFace([60, 76]);
      const [px, py] = middle(from);
      gsap
        .timeline({
          onComplete() {
            gape(false);
            done();
          },
        })
        .to(paper, { y: "-=26", rotation: -5, scale: 0.92, duration: 0.22, ease: "power2.out" })
        .to(paper, {
          x: at[0] - px,
          y: at[1] - py,
          scale: 0.05,
          rotation: 18,
          duration: 0.5,
          ease: "power3.in",
          onComplete() {
            paper.style.visibility = "hidden";
            crumbs(at, 8, 70, true);
          },
        })
        .to(bite, { scaleY: 0.16, svgOrigin: "60 76", duration: 0.1, ease: "power2.in" })
        .to(seat, { scaleY: 0.95, scaleX: 1.03, transformOrigin: "50% 100%", duration: 0.1 }, "<")
        .to(bite, { keyframes: { scaleY: [0.16, 0.75, 0.16, 0.6, 0.16], easeEach: "sine.inOut" }, duration: 0.62, onStart: () => void gsap.delayedCall(0.3, () => crumbs(at, 4, 50, true)) })
        .to(seat, { keyframes: { scaleY: [0.95, 1.02, 0.96, 1.01, 1], scaleX: [1.03, 0.99, 1.02, 1, 1], easeEach: "sine.inOut" }, duration: 0.62, clearProps: "transform,transformOrigin" }, "<");
    });

  /* ---------------------------------------------- the page was Slate all along */
  /** How big Slate is once the whole of it shows, and where it stands. */
  const figure = () => {
    const low = innerHeight < 720;
    const s = Math.min(360, innerHeight * (low ? 0.35 : 0.4), innerWidth * 0.7);
    return { left: (innerWidth - s * 1.06) / 2, top: Math.max(26, innerHeight * (low ? 0.05 : 0.085)), width: s * 1.06, height: s, k: s / 360 };
  };
  /** The slate the size of the screen becomes Slate, whole. Gives back where the words under it start. */
  const shrink = (duration = 1.05) => {
    const { k, ...box } = figure();
    const to = (it: Element, vars: gsap.TweenVars) => (still || !duration ? gsap.set(it, vars) : gsap.to(it, { ...vars, duration, ease: "power3.inOut", overwrite: "auto" }));
    to(slate, { ...box, paddingTop: 16 * k, paddingLeft: 16 * k, paddingRight: 16 * k, paddingBottom: 38 * k });
    to(rim, { borderRadius: 72 * k });
    to(board, { borderRadius: 54 * k, padding: 0 });
    to(seat, { width: 172 * k });
    to(stick, { right: 44 * k, bottom: 13 * k, width: 54 * k, height: 12 * k, x: 0, y: 0, rotation: 0 });
    to(duster, { right: 112 * k, bottom: 12 * k, width: 66 * k, height: 17 * k, x: 0, y: 0, rotation: 0, scale: 1 });
    return box.top + box.height + 46;
  };
  const stand = (feet: Element[], words: Element[]) =>
    new Promise<void>((done) => {
      if (still) return done();
      gsap.from(feet, { scaleY: 0, transformOrigin: "50% 0", duration: 0.4, delay: 0.95, ease: "back.out(3)", clearProps: "transform" });
      gsap.from(words, { opacity: 0, y: 46, duration: 0.6, stagger: 0.09, delay: 0.82, ease: "back.out(1.5)", clearProps: "opacity,transform" });
      gsap.delayedCall(1.08, done);
    });

  /** The words go, before the app comes. */
  const leave = (words: Element[]) =>
    new Promise<void>((done) => {
      if (still) return done();
      gsap.to(words, { opacity: 0, y: -20, duration: 0.24, stagger: 0.04, ease: "power2.in", onComplete: done });
    });

  return {
    still,
    write,
    wipe,
    finish,
    carry,
    arrive,
    wake,
    suggest,
    follow,
    sketch,
    settle,
    smile,
    gape,
    eat,
    shrink,
    stand,
    leave,
    crumbs,
    toFace,
    isWriting: () => writing,
    stop() {
      stopWatching();
      ink?.kill();
      demo?.kill();
      going.forEach((g) => g.kill());
      bits.forEach((b) => b.remove());
      const all = [slate, rim, board, stick, duster, seat, gaze, eyes, ...eyes.children, lips, bite];
      gsap.killTweensOf(all);
      gsap.set(all, { clearProps: "all" });
    },
  };
}
