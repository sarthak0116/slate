"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import gsap from "gsap";
import { actorFor, nowSaid, onSaid, useChalkStyle, type Actor, type Mood, type Said } from "@/lib/chalk";
import { lessMotion } from "@/lib/grow";
import { curve, type Point } from "@/lib/smile";
import { useMedia } from "./gl/theme";

const DOZE_MS = 45_000;
const HOP_WITHIN_MS = 6_000;

/* ------------------------------------------------------------ the faces, drawn in chalk */
const Line = ({ d, w = 4.5, coral = false }: { d: string; w?: number; coral?: boolean }) => (
  <path className="chalk__line" pathLength={1} d={d} fill="none" stroke={coral ? "var(--coral)" : "var(--chalk)"} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
);
const Eye = ({ x, y, r = 6.5 }: { x: number; y: number; r?: number }) => <circle className="chalk__eye" cx={x} cy={y} r={r} fill="var(--chalk)" />;
const Shut = ({ x, y, up = false }: { x: number; y: number; up?: boolean }) => <Line d={`M${x - 7} ${y}q7 ${up ? -8 : 6} 14 0`} w={4.2} />;
const Bars = () =>
  [5, 10, 13, 9, 5].map((h, i) => <rect key={i} className="chalk__bar" x={37.5 + i * 10} y={74 - h} width={5} height={2 * h} rx={2.5} fill="var(--chalk)" />);
const Mouth = ({ x = 60, y, rx, ry }: { x?: number; y: number; rx: number; ry: number }) => <ellipse className="chalk__mouth" cx={x} cy={y} rx={rx} ry={ry} fill="var(--chalk)" />;
const Scan = ({ children }: { children: ReactNode }) => <g className="chalk__scan">{children}</g>;

export const FACES: Record<Actor, Record<Mood, ReactNode>> = {
  calm: {
    idle: <><Eye x={44} y={55} /><Eye x={76} y={55} /><Line d="M50 73q10 8 20 0" /></>,
    reading: <><Scan><Eye x={44} y={48} /><Eye x={76} y={48} /></Scan><Line d="M38 69h44" w={3.5} /><Line d="M38 80h28" w={3.5} /></>,
    backed: <><Eye x={43} y={46} /><Eye x={77} y={46} /><Line d="M49 70l8 9 16-18" w={6.5} /></>,
    missing: <><Line d="M38 43l10-3M82 43l-10-3" w={3.6} /><Eye x={44} y={55} /><Eye x={76} y={55} /><Line d="M51 76h18" coral /></>,
    listening: <><Eye x={44} y={44} /><Eye x={76} y={44} /><Bars /></>,
    speaking: <><Eye x={44} y={50} /><Eye x={76} y={50} /><Mouth y={74} rx={10} ry={8} /></>,
    waiting: <><Shut x={44} y={56} /><Shut x={76} y={56} /><Line d="M54 74q6 4 12 0" w={4} /></>,
    happy: <><Shut x={44} y={54} up /><Shut x={76} y={54} up /><Line d="M46 69q14 17 28 0" w={5} /></>,
    held: <><Eye x={44} y={50} r={8} /><Eye x={76} y={50} r={8} /><circle cx={60} cy={75} r={4.5} fill="var(--chalk)" /></>,
  },
  playful: {
    idle: <><Eye x={43} y={52} r={8} /><Eye x={77} y={52} r={8} /><path d="M48 68h24q-2 15-12 15t-12-15z" fill="var(--chalk)" /></>,
    reading: <><Scan><Eye x={44} y={46} r={8} /><Eye x={76} y={46} r={8} /></Scan><Line d="M36 68h48" w={3.5} /><Line d="M36 78h34" w={3.5} /><Line d="M36 87h20" w={3.5} /></>,
    backed: <><Shut x={43} y={48} up /><Shut x={77} y={48} up /><Line d="M46 69l10 11 20-23" w={7.5} /></>,
    missing: <><Line d="M36 38l10-4M84 38l-10-4" w={3.6} /><Eye x={43} y={52} r={8.5} /><Eye x={77} y={52} r={8.5} /><ellipse cx={60} cy={77} rx={6} ry={8} fill="none" stroke="var(--coral)" strokeWidth={4.5} /></>,
    listening: <><Shut x={43} y={45} up /><Shut x={77} y={45} up /><Bars /></>,
    speaking: <><Eye x={43} y={48} r={8} /><Eye x={77} y={48} r={8} /><Mouth y={74} rx={13} ry={10} /></>,
    waiting: <><Eye x={43} y={50} r={8} /><Eye x={77} y={50} r={8} /><Line d="M47 75q4-6 8 0t8 0t8 0" w={4} /></>,
    happy: <><Shut x={43} y={50} up /><Shut x={77} y={50} up /><path d="M42 64h36q-3 22-18 22t-18-22z" fill="var(--chalk)" /><Line d="M28 62l4-5M34 63l4-5M82 63l4-5M88 62l4-5" w={2.6} /></>,
    held: <><Line d="M37 33l9-4M83 33l-9-4" w={3.6} /><Eye x={43} y={50} r={10} /><Eye x={77} y={50} r={10} /><ellipse cx={60} cy={77} rx={6} ry={7.5} fill="var(--chalk)" /></>,
  },
  cheeky: {
    idle: <><Line d="M69 40q8-6 15-1" w={3.8} /><Eye x={44} y={55} /><Eye x={76} y={54} /><Line d="M48 74q14 7 25-5" w={4.8} /></>,
    reading: <><Scan><Line d="M38 48h13" w={5} /><Eye x={76} y={48} /></Scan><Line d="M38 69h44" w={3.5} /><Line d="M38 80h28" w={3.5} /></>,
    backed: <><Eye x={43} y={47} /><Line d="M70 47h14" w={4.6} /><Line d="M47 70l9 9 19-19" w={6.8} /></>,
    missing: <><Line d="M36 45h16" w={3.8} /><Line d="M69 38q8-6 15-1" w={3.8} /><Eye x={50} y={54} r={6} /><Eye x={83} y={54} r={6} /><Line d="M50 77q10-7 21-1" w={4.8} coral /></>,
    listening: <><Line d="M69 34q8-5 15-1" w={3.6} /><Eye x={44} y={46} /><Eye x={76} y={45} /><Bars /></>,
    speaking: <><Line d="M69 37q8-6 15-1" w={3.8} /><Eye x={44} y={51} /><Eye x={76} y={50} /><Mouth x={63} y={74} rx={11} ry={8} /></>,
    waiting: <><Line d="M37 52h14M69 52h14" w={5} /><Line d="M50 74h17" w={4.6} /></>,
    happy: <><Shut x={43} y={51} up /><Eye x={77} y={50} r={7.5} /><Line d="M69 36q8-6 15-1" w={3.8} /><path d="M46 66l31-4q1 21-14 22-13 1-17-18z" fill="var(--chalk)" /></>,
    held: <><Line d="M37 40l11 3" w={3.8} /><Eye x={43} y={53} r={7} /><Eye x={77} y={49} r={9.5} /><Line d="M50 76q5-5 10 0t10 0" w={4.4} /></>,
  },
};

/* The two moods that smile, without their mouths. */
const EYES: Record<Actor, Partial<Record<Mood, ReactNode>>> = {
  calm: {
    idle: <><Eye x={44} y={55} /><Eye x={76} y={55} /></>,
    happy: <><Shut x={44} y={54} up /><Shut x={76} y={54} up /></>,
  },
  playful: {
    idle: <><Eye x={43} y={52} r={8} /><Eye x={77} y={52} r={8} /></>,
    happy: <><Shut x={43} y={52} up /><Shut x={77} y={52} up /></>,
  },
  cheeky: {
    idle: <><Line d="M69 40q8-6 15-1" w={3.8} /><Eye x={44} y={55} /><Eye x={76} y={54} /></>,
    happy: <><Shut x={43} y={51} up /><Eye x={77} y={50} r={7.5} /><Line d="M69 36q8-6 15-1" w={3.8} /></>,
  },
};

/** The face for a mood that smiles, with the smile somebody drew when they met Slate (components/welcome). */
export const ownFace = (actor: Actor, mood: Mood, smile: Point[]): ReactNode =>
  EYES[actor][mood] && <>{EYES[actor][mood]}<Line d={curve(smile)} w={5} /></>;

/* ------------------------------------------------------------ the acting */
/** The strokes of a listening face: the person's own voice, the newest reading on the right, or without one a steady
 *  murmur. Gives back how to stop them. */
export function moveBars(bars: NodeListOf<SVGElement>, frames: Said["frames"]): () => void {
  if (!bars.length) return () => {};
  if (!frames) {
    const murmur = gsap.fromTo(bars, { scaleY: 0.3, transformOrigin: "50% 50%" }, { scaleY: 1.1, duration: 0.32, stagger: { each: 0.09, repeat: -1, yoyo: true }, ease: "sine.inOut" });
    return () => murmur.kill();
  }
  gsap.set(bars, { transformOrigin: "50% 50%" });
  const hear = () => bars.forEach((bar, i) => gsap.set(bar, { scaleY: 0.2 + 1.1 * Math.min(1, (frames.current.at(i - 5)?.level ?? 0) / 0.15) }));
  gsap.ticker.add(hear);
  return () => gsap.ticker.remove(hear);
}

/** A mouth opening and closing, unevenly as speech does, for as long as Slate is reading aloud. */
export function moveMouth(mouth: NodeListOf<SVGElement>): () => void {
  if (!mouth.length) return () => {};
  const talk = gsap.fromTo(
    mouth,
    { scaleY: 0.25, transformOrigin: "50% 50%" },
    { keyframes: { scaleY: [0.25, 1, 0.5, 0.9, 0.2, 0.75, 0.35, 1.1, 0.25], scaleX: [1, 0.86, 1, 0.9, 1.06, 0.92, 1, 0.82, 1], easeEach: "sine.inOut" }, duration: 1.25, repeat: -1, ease: "none" },
  );
  return () => talk.kill();
}

/** Plays a mood once, then holds it. Only reading, listening and speaking go on, because the work they show goes on. */
function perform(svg: SVGSVGElement, actor: Actor, mood: Mood, frames: Said["frames"]): () => void {
  const $ = (name: string) => svg.querySelectorAll<SVGElement>(`.chalk__${name}`);
  const [all, head, stick, face, shadow, foot] = ["all", "head", "stick", "face", "shadow", "foot"].map((n) => $(n)[0]);
  gsap.set([all, head], { svgOrigin: "60 113" });
  gsap.set(stick, { svgOrigin: "100 24" });
  gsap.set(shadow, { svgOrigin: "60 117" });
  gsap.set(foot, { svgOrigin: "77 100" });

  // Back to standing from wherever the last mood left it, then into the new one.
  const tl = gsap.timeline();
  const at = 0.18;
  tl.to([all, head, stick, face, shadow, foot], { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, duration: at, ease: "power2.out" }, 0);
  if ($("line").length) {
    tl.fromTo($("line"), { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: actor === "calm" ? 0.6 : 0.4, stagger: 0.1, ease: "power2.out" }, 0);
  }

  const hop = (height: number, when = at) => {
    const t = gsap.timeline();
    t.to(all, { scaleY: 0.88, scaleX: 1.08, duration: 0.13, ease: "power2.in" })
      .to(all, { y: -height, scaleY: 1.06, scaleX: 0.96, duration: 0.24, ease: "power2.out" })
      .to(shadow, { scaleX: 0.6, duration: 0.24 }, "<")
      .to(all, { y: 0, duration: 0.2, ease: "power2.in" })
      .to(shadow, { scaleX: 1, duration: 0.2 }, "<")
      .to(all, { scaleY: 0.9, scaleX: 1.07, duration: 0.09 })
      .to(all, { scaleY: 1, scaleX: 1, duration: 0.2, ease: "power2.out" });
    tl.add(t, when);
  };
  const lean = (rotation: number, duration: number, more: gsap.TweenVars = {}) => tl.to(head, { rotation, duration, ease: "power2.out", ...more }, at);
  /** Side to side, `times` over, then back to rest. */
  const sway = (angle: number, duration: number, times: number) =>
    tl.to(head, { keyframes: { rotation: [0, ...Array.from({ length: times }, (_, i) => (i % 2 ? angle : -angle)), 0], ease: "none", easeEach: "sine.inOut" }, duration: duration * (times + 1) }, at);

  /** Lifted off its feet: they kick, and there is no shadow under it. */
  const dangle = () => {
    tl.to(shadow, { scaleX: 0, duration: 0.15 }, 0).to(foot, { rotation: -26, duration: 0.14, repeat: -1, yoyo: true, ease: "sine.inOut" }, 0);
  };

  const act: Record<Actor, Record<Mood, () => void>> = {
    calm: {
      idle: () => sway(1.6, 1.2, 2),
      reading: () => lean(-3, 0.8),
      backed: () => {
        tl.to(all, { scaleY: 0.95, duration: 0.25, ease: "sine.inOut", yoyo: true, repeat: 1 }, at);
        lean(3, 0.6);
      },
      missing: () => lean(8, 0.9),
      listening: () => lean(-6, 0.8),
      speaking: () => lean(3, 0.6),
      waiting: () => tl.to(all, { scaleY: 0.975, duration: 1.7, repeat: 3, yoyo: true, ease: "sine.inOut" }, at),
      happy: () => sway(3, 0.3, 4),
      held: dangle,
    },
    playful: {
      idle: () => {
        hop(12);
        sway(4, 0.5, 3);
      },
      reading: () => tl.fromTo(head, { rotation: -3 }, { rotation: 3, duration: 0.6, repeat: -1, yoyo: true, ease: "sine.inOut", immediateRender: false }, at),
      backed: () => {
        hop(18);
        tl.to(stick, { y: -18, x: 4, rotation: 360, duration: 0.42, ease: "power2.out" }, at + 0.13)
          .to(stick, { y: 0, x: 0, duration: 0.3, ease: "power2.in" }, at + 0.55)
          .set(stick, { rotation: 0 }, at + 0.85);
      },
      missing: () =>
        tl.to(all, { x: -8, rotation: -7, duration: 0.16, ease: "power3.out" }, at).to(all, { x: 0, rotation: 0, duration: 0.6, ease: "power2.inOut" }, at + 0.66),
      listening: () => tl.to(all, { y: -4, duration: 0.3, repeat: -1, yoyo: true, ease: "sine.out" }, at),
      speaking: () => tl.to(all, { y: -3, duration: 0.42, repeat: -1, yoyo: true, ease: "sine.inOut" }, at),
      waiting: () => {
        tl.to(face, { keyframes: { x: [0, -7, -7, 7, 7, 0], easeEach: "power2.inOut" }, duration: 1.8 }, at);
        hop(9, 2);
      },
      happy: () => sway(5, 0.16, 6),
      held: dangle,
    },
    cheeky: {
      idle: () => lean(-7, 0.5, { ease: "power3.out" }),
      reading: () => lean(5, 0.5, { y: 2, ease: "power3.out" }),
      backed: () => {
        lean(-8, 0.35, { ease: "power3.out" });
        tl.to(stick, { rotation: 360, duration: 0.7, ease: "power2.inOut" }, at).set(stick, { rotation: 0 }, at + 0.7);
      },
      missing: () => {
        lean(7, 0.6);
        tl.to(all, { x: -4, duration: 0.6, ease: "power2.out" }, at);
      },
      listening: () => lean(9, 0.5, { ease: "power3.out" }),
      speaking: () => lean(-5, 0.5, { ease: "power3.out" }),
      waiting: () => {
        lean(4, 0.5);
        tl.to(foot, { rotation: -20, duration: 0.13, repeat: 13, yoyo: true, repeatDelay: 0.16 }, at);
      },
      happy: () => sway(6, 0.22, 4),
      held: dangle,
    },
  };
  act[actor][mood]();

  const eyes = $("eye");
  const blink = eyes.length
    ? gsap
        .timeline({ delay: 1.2, repeat: -1, repeatDelay: 3.2 })
        .fromTo(eyes, { scaleY: 1, transformOrigin: "50% 50%" }, { scaleY: 0.08, duration: 0.08 })
        .to(eyes, { scaleY: 1, duration: 0.12 })
    : null;
  if (mood === "reading") tl.fromTo($("scan"), { x: -4, y: 3 }, { x: 5, y: 3, duration: actor === "calm" ? 1.1 : 0.6, repeat: -1, yoyo: true, ease: "sine.inOut" }, 0);

  const hush = moveBars($("bar"), frames);
  const close = moveMouth($("mouth"));
  return () => {
    tl.kill();
    blink?.kill();
    hush();
    close();
  };
}

/* Where the app's one Chalk last stood, so that it hops from there to where it stands next. */
let stood: { x: number; y: number; at: number } | null = null;

const footing = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width ? { x: r.left + r.width / 2, y: r.bottom, at: performance.now() } : null;
};

type FigureProps = {
  actor: Actor;
  mood: Mood;
  frames?: Said["frames"];
  /** Holds its pose, as under reduced motion. */
  still?: boolean;
  /** Hops here from where the page's Chalk last stood. */
  roams?: boolean;
  className?: string;
};

/** The body and the acting. Hidden from screen readers: whatever Chalk shows, the page also says in words. */
export function ChalkFigure({ actor, mood, frames, still = false, roams = false, className = "" }: FigureProps) {
  const svg = useRef<SVGSVGElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const quiet = reduced || still;

  useLayoutEffect(() => {
    const el = svg.current;
    if (quiet || !el) return;
    const stop = perform(el, actor, mood, frames);
    return () => {
      stop();
      // Told to hold still half way through a move, it goes back to a finished pose.
      el.querySelectorAll(".chalk__line").forEach((line) => gsap.set(line, { clearProps: "strokeDasharray,strokeDashoffset" }));
      el.querySelectorAll(".chalk__eye, .chalk__bar").forEach((part) => gsap.set(part, { scaleY: 1 }));
    };
  }, [actor, mood, frames, quiet]);

  useLayoutEffect(() => {
    const el = svg.current;
    if (!roams || !el) return;
    const here = footing(el);
    const from = stood && performance.now() - stood.at < HOP_WITHIN_MS ? stood : null;
    let entry: gsap.core.Timeline | null = null;
    if (here && !lessMotion()) {
      const dx = from ? from.x - here.x : 0;
      const dy = from ? from.y - here.y : 0;
      const far = Math.hypot(dx, dy);
      if (!from) {
        entry = gsap.timeline().fromTo(el, { scale: 0, transformOrigin: "50% 100%" }, { scale: 1, duration: 0.4, ease: "back.out(1.6)" });
      } else if (far > 40) {
        const time = Math.min(0.75, 0.4 + far / 2600);
        entry = gsap
          .timeline()
          .fromTo(el, { x: dx }, { x: 0, duration: time, ease: "none" }, 0)
          .fromTo(el, { y: dy }, { y: Math.min(0, dy) - 36, duration: time / 2, ease: "power2.out" }, 0)
          .to(el, { y: 0, duration: time / 2, ease: "power2.in" }, time / 2);
      }
    }
    return () => {
      entry?.kill();
      stood = footing(el) ?? stood;
      gsap.set(el, { clearProps: "transform" });
    };
  }, [roams]);

  // Its eyes follow the pointer.
  useEffect(() => {
    const el = svg.current;
    if (quiet || !el || !window.matchMedia("(hover: hover)").matches) return;
    const gaze = el.querySelector(".chalk__gaze");
    const x = gsap.quickTo(gaze, "x", { duration: 0.4, ease: "power2.out" });
    const y = gsap.quickTo(gaze, "y", { duration: 0.4, ease: "power2.out" });
    const look = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const far = Math.max(160, Math.hypot(dx, dy));
      x((dx / far) * 4);
      y((dy / far) * 3);
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => {
      window.removeEventListener("pointermove", look);
      gsap.killTweensOf(gaze);
    };
  }, [quiet]);

  const poke = () => {
    const el = svg.current;
    if (!quiet && el && !gsap.isTweening(el)) gsap.to(el, { y: -8, duration: 0.14, repeat: 1, yoyo: true, ease: "power2.out" });
  };

  return (
    <svg ref={svg} className={`chalk ${className}`.trim()} data-mood={mood} data-actor={actor} viewBox="0 0 120 118" aria-hidden="true" onPointerEnter={poke}>
      <ellipse className="chalk__shadow" cx="60" cy="117" rx="32" ry="3" fill="var(--shade)" />
      <g className="chalk__all">
        <path d="M43 100v13" stroke="var(--wood-2)" strokeWidth="9" strokeLinecap="round" />
        <path className="chalk__foot" d="M77 100v13" stroke="var(--wood-2)" strokeWidth="9" strokeLinecap="round" />
        <g className="chalk__head">
          <g className="chalk__stick">
            <g transform="rotate(24 100 24)">
              <rect x="95" y="-8" width="11" height="44" rx="4.5" fill="#fffdf6" />
              <rect x="95" y="10" width="11" height="26" rx="2" fill="var(--sl-proved)" />
            </g>
          </g>
          <rect x="12" y="12" width="96" height="96" rx="25" fill="var(--wood)" />
          <rect x="12" y="12" width="96" height="91" rx="25" fill="var(--sand)" />
          <rect x="23" y="23" width="74" height="70" rx="15" fill="var(--board)" />
          <path d="M31 33q22-7 44-5" stroke="#fff" strokeOpacity=".14" strokeWidth="5" strokeLinecap="round" fill="none" />
          <circle cx="60" cy="17.5" r="2.2" fill="var(--wood-2)" />
          <g className="chalk__gaze">
            <g className="chalk__face" key={`${actor}-${mood}`}>
              {FACES[actor][mood]}
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

/** What the page's Chalk shows: the latest thing said (useChalkMood), else the mood of the place. Left alone for a while
 *  with nothing going on, it dozes. */
export function useShownMood(mood: Mood): Said {
  const now = useSyncExternalStore(onSaid, nowSaid, () => null);
  const shown = now?.mood ?? mood;
  const [dozing, setDozing] = useState(false);
  useEffect(() => {
    if (shown !== "idle") return;
    let timer = setTimeout(() => setDozing(true), DOZE_MS);
    const wake = () => {
      setDozing(false);
      clearTimeout(timer);
      timer = setTimeout(() => setDozing(true), DOZE_MS);
    };
    const signs = ["pointermove", "keydown", "scroll"];
    signs.forEach((s) => addEventListener(s, wake, { passive: true, capture: true }));
    return () => {
      clearTimeout(timer);
      signs.forEach((s) => removeEventListener(s, wake, { capture: true }));
    };
  }, [shown]);
  return { mood: shown === "idle" && dozing ? "waiting" : shown, frames: now?.frames };
}

/** The whole mascot as the page's Chalk, in the pages from before the redesign. */
export function Chalk({ mood, className, still, roams = true }: { mood: Mood; className?: string; still?: boolean; roams?: boolean }) {
  const [style] = useChalkStyle();
  const shown = useShownMood(mood);
  return <ChalkFigure actor={actorFor(style, shown.mood)} mood={shown.mood} frames={shown.frames} still={still} roams={roams} className={className} />;
}

/** Slate's icon: Chalk's face, close up. The same drawing as src/app/icon.svg. */
export function ChalkMark() {
  return (
    <svg className="chalk-mark" viewBox="0 0 120 120" aria-hidden="true">
      <rect width="120" height="120" rx="29" fill="#e9d6b8" />
      <rect x="11" y="11" width="98" height="98" rx="20" fill="#1f5552" />
      <circle className="chalk-mark__eye" cx="43" cy="53" r="9.5" fill="#f7f2e6" />
      <circle className="chalk-mark__eye" cx="77" cy="53" r="9.5" fill="#f7f2e6" />
      <path d="M44 75q16 13 32 0" fill="none" stroke="#f7f2e6" strokeWidth="8.5" strokeLinecap="round" />
    </svg>
  );
}
