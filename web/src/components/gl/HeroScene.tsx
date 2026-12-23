"use client";
/* eslint-disable react-hooks/immutability --
   This scene is imperative three.js driven from useFrame: per-frame state lives on refs shared
   between the host, the rig and the cards, and is mutated in place on purpose so nothing
   re-renders at 60 fps. The React Compiler is not enabled for this app, so the rule is lint-only. */

import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { MeshTransmissionMaterial, PerspectiveCamera, RoundedBox, useFBO } from "@react-three/drei";
import { easing } from "maath";
import type { Palette } from "./theme";
import { LIGHT_GLSL, pageLight, UNIFORMS, type Light } from "./light";
import { canvasTexture, roundRect, wrap } from "./textures";
import { PERSON, RESUME_LINES } from "./resume";
import { Studio } from "./Lights";
import { useQuality } from "./SceneCanvas";

/* ------------------------------------------------------------------ content */

export const CARDS = [
  { status: "Reading your resume", title: "5 skills found", body: "Each one tied to the line it came from.", dot: "proved" },
  { status: "Matching", title: "Data Analyst: 3 of 4", body: "Missing: Statistics.", dot: "ink" },
  { status: "Claim check", title: "One line stopped", body: "“5 years of SQL” is not on the resume.", dot: "missing" },
  { status: "Waiting for you", title: "Draft ready to approve", body: "Nothing is sent before you approve it.", dot: "proved" },
  { status: "Mock interview", title: "Follow-up question", body: "How did you check the mess-cost numbers?", dot: "ink" },
  { status: "Roadmap", title: "Learn Statistics next", body: "The one gap for Data Analyst roles.", dot: "ink" },
] as const;

/** What the live text says for a card (the host shows it in an aria-live region). */
export const cardWords = (i: number) => `${CARDS[i].status}: ${CARDS[i].title}. ${CARDS[i].body}`;

const N = CARDS.length;
const STEP = 3.2; // seconds a card holds the spotlight
const LANDS = 0.45; // seconds into a step when its card arrives and the beat goes out
const RESUME_AFTER = 3000; // ms after the last input before the story continues
const HOLD_AFTER_CLICK = 6000; // ms a clicked card keeps the spotlight
const SPOT = 0.96; // ring angle of the spotlight: in front, right of the sheet, clear of its words

const PAPER_W = 2.3;
const PAPER_H = 3.0;
const TEX_W = 460;
const TEX_H = 600;
const CARD_W = 1.56;
const CARD_H = 0.84;

const FOV = 32; // degrees, over the stage's own height
/** The front card reaches past the stage, so the canvas does too and the lens widens by the same share. */
export const HERO_BLEED = { x: 0.06, y: 0.14 };
const WIDER = { x: 1 + 2 * HERO_BLEED.x, y: 1 + 2 * HERO_BLEED.y };


/* ------------------------------------------------------------------ input shared with the host */

export type HeroInput = {
  /** performance.now() of the last pointer, drag or key input on the stage */
  last: number;
  dragging: boolean;
  /** horizontal drag distance since the scene last read it, in CSS px */
  dx: number;
  /** a request from the host or a card: step relative to the current card, or to a card */
  command: { rel?: number; to?: number; hold?: number } | null;
};

export const newHeroInput = (): HeroInput => ({ last: -1e9, dragging: false, dx: 0, command: null });

/* ------------------------------------------------------------------ textures */

type Rect = { x: number; y: number; w: number; h: number }; // in texture px

/** Draws the resume and records where the words each card's job points at sit on it. */
function paperTexture(p: Palette) {
  const spots: Record<string, Rect> = {};
  const tex = canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = p.dark ? "#dfe3dc" : "#f8fafc";
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    const ink = "#141414";
    const muted = "#4a5068";
    let y = 56;
    ctx.fillStyle = muted;
    ctx.font = `500 12px ${p.fontText}`;
    ctx.textAlign = "right";
    ctx.fillText("Example resume", TEX_W - 36, 30);
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.font = `400 34px ${p.fontDisplay}`;
    ctx.fillText(PERSON.name, 36, y);
    y += 26;
    ctx.fillStyle = muted;
    ctx.font = `400 14px ${p.fontText}`;
    ctx.fillText(PERSON.line, 36, y);
    y += 22;
    const mark = (key: string, text: string, sub: string) => {
      // Case-insensitive: the skill "Communication" appears as "communication" in its line.
      const i = text.toLowerCase().indexOf(sub.toLowerCase());
      if (i < 0) return;
      const x = 36 + ctx.measureText(text.slice(0, i)).width;
      spots[key] = { x: x - 3, y: y - 15, w: ctx.measureText(sub).width + 6, h: 21 };
    };
    for (const line of RESUME_LINES) {
      if (line.kind === "head") {
        y += 22;
        ctx.fillStyle = muted;
        ctx.font = `500 13px ${p.fontText}`;
        ctx.fillText(line.text, 36, y);
        ctx.fillStyle = "rgba(20,20,20,.14)";
        ctx.fillRect(36, y + 8, TEX_W - 72, 1);
        y += 26;
        continue;
      }
      ctx.font = `400 15px ${p.fontText}`;
      for (const s of line.skills ?? []) {
        mark(s, line.text, s);
        const r = spots[s];
        if (!r) continue;
        ctx.fillStyle = "rgba(15,82,87,.12)";
        roundRect(ctx, r.x, r.y + 1, r.w, r.h - 2, 4);
        ctx.fill();
      }
      mark("months", line.text, "(3 months)");
      if (line.text.startsWith("Built a SQL")) mark("dashboard", line.text, line.text);
      if (line.text.startsWith("Python, SQL")) {
        const w = ctx.measureText(line.text).width;
        spots.skillsEnd = { x: 36 + w + 10, y: y - 15, w: 0, h: 21 };
      }
      ctx.fillStyle = ink;
      ctx.fillText(line.text, 36, y);
      y += 25;
    }
  }, 5);
  return { tex, spots };
}

function sheen(ctx: CanvasRenderingContext2D, p: Palette, W: number, H: number) {
  // Liquid-glass light: a soft sheen across the top (the rim highlight comes from the light).
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.6);
  g.addColorStop(0, p.dark ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.38)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  roundRect(ctx, 1.5, 1.5, W - 3, H - 3, 20);
  ctx.fillStyle = g;
  ctx.fill();
}

/** Card face. Words sit straight on the glass with a soft halo; the dot is drawn by the scene. */
function cardTexture(p: Palette, c: (typeof CARDS)[number], compact: boolean) {
  const W = 312;
  const H = 168;
  return canvasTexture(W, H, (ctx) => {
    sheen(ctx, p, W, H);
    const ink = p.dark ? "#e3e2da" : "#141414";
    const muted = p.dark ? "#b7bdb5" : "#3c4258";
    ctx.shadowColor = p.dark ? "rgba(8,12,11,.95)" : "rgba(255,255,255,.9)";
    ctx.shadowBlur = p.dark ? 12 : 8;
    if (compact) {
      ctx.fillStyle = muted;
      ctx.font = `500 24px ${p.fontText}`;
      ctx.fillText(c.status.split(" ")[0], 50, 52);
      ctx.fillStyle = ink;
      ctx.font = `400 36px ${p.fontDisplay}`;
      wrap(ctx, c.title, W - 40).slice(0, 2).forEach((l, i) => ctx.fillText(l, 20, 104 + i * 40));
      return;
    }
    ctx.fillStyle = muted;
    ctx.font = `500 13px ${p.fontText}`;
    ctx.fillText(c.status, 40, 35);
    ctx.fillStyle = ink;
    ctx.font = `400 22px ${p.fontDisplay}`;
    ctx.fillText(c.title, 20, 72);
    ctx.fillStyle = muted;
    ctx.font = `400 15px ${p.fontText}`;
    wrap(ctx, c.body, W - 40).slice(0, 2).forEach((l, i) => ctx.fillText(l, 20, 104 + i * 21));
  });
}

/** A rounded outline (solid or dashed) for marks on the sheet and the ghost pills. */
function outlineTexture(color: string, dashed: boolean, label = "", w = 200, h = 56) {
  return canvasTexture(w, h, (ctx) => {
    roundRect(ctx, 2, 2, w - 4, h - 4, Math.min(14, h / 2 - 2));
    if (dashed) ctx.setLineDash([7, 6]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (label) {
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = `500 ${Math.round(h * 0.42)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, w / 2, h / 2 + 1);
    }
  }, 3);
}

/** Dark mode's light behind the sheet: a soft sage and bone glow the glass cards can bend. */
function glowTexture() {
  // Square texture, circular falloff to zero at the edge: on a wide plane a soft ellipse that
  // fades out completely inside the stage.
  const W = 512;
  return canvasTexture(W, W, (ctx) => {
    const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    g.addColorStop(0, "rgba(227,226,218,.55)");
    g.addColorStop(0.35, "rgba(159,199,184,.38)");
    g.addColorStop(0.7, "rgba(159,199,184,.10)");
    g.addColorStop(1, "rgba(159,199,184,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, W);
  }, 1);
}

/** Texture px on the sheet to the sheet's local units. */
const onSheet = (r: Rect, ax = 0.5, ay = 0.5) =>
  new THREE.Vector3(((r.x + r.w * ax) / TEX_W - 0.5) * PAPER_W, (0.5 - (r.y + r.h * ay) / TEX_H) * PAPER_H, 0.017);

const smooth = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return c * c * (3 - 2 * c);
};
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/* ------------------------------------------------------------------ the director's state */

type Director = {
  spin: number; // current ring rotation
  target: number; // where the ring is heading
  vel: number; // drag coast velocity (rad/s)
  step: number; // the card in the spotlight
  stepT: number; // seconds into the current step
  holdUntil: number; // performance.now() until which a clicked card holds
  settling: boolean; // coasting after a drag, then settling on the nearest card
};

/** Ring rotation that puts card i in the spotlight, nearest to `from`. */
function spinFor(i: number, from: number) {
  const base = SPOT - (i / N) * Math.PI * 2;
  return from + wrapAngle(base - from);
}

/** The card nearest the spotlight for a ring rotation. */
function cardAt(spin: number) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.abs(wrapAngle(SPOT - ((i / N) * Math.PI * 2 + spin)));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ the light behind the glass */

/** The page's light (LightField), drawn behind the scene only while the glass takes its picture: the canvas itself
 *  is clear, so the page's own light shows round the sheet and, refracted, through the cards. */
function useBackdrop() {
  return useMemo(() => {
    const uniforms = Object.fromEntries([...UNIFORMS, "from", "span", "beat"].map((n) => [n, { value: null as unknown }]));
    for (const n of ["size", "pointer", "from", "span"]) uniforms[n].value = new THREE.Vector2();
    for (const n of ["base", "rim", "core", "lit", "ink", "beat"]) uniforms[n].value = new THREE.Vector3();
    for (const n of ["t", "fill", "strength"]) uniforms[n].value = 0;
    const material = new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }",
      // The picture is kept in linear light, as three keeps every render target.
      fragmentShader: `varying vec2 at; uniform vec2 from, span; ${LIGHT_GLSL}
        void main() { gl_FragColor = vec4(pow(light(from + at * span), vec3(2.2)), 1.); }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    mesh.visible = false;
    /** Reads the light as it is now, for the part of the field the canvas covers. */
    const read = (l: Light, canvas: HTMLCanvasElement) => {
      const box = canvas.getBoundingClientRect();
      (uniforms.from.value as THREE.Vector2).set(box.left, l.h - box.bottom);
      (uniforms.span.value as THREE.Vector2).set(box.width, box.height);
      (uniforms.size.value as THREE.Vector2).set(l.w, l.h);
      (uniforms.pointer.value as THREE.Vector2).set(l.x, l.y);
      (uniforms.beat.value as THREE.Vector3).set(l.beat.x, l.beat.y, l.beat.age);
      for (const n of ["base", "rim", "core", "lit", "ink"] as const) (uniforms[n].value as THREE.Vector3).fromArray(l[n]);
      for (const n of ["t", "fill", "strength"] as const) uniforms[n].value = l[n];
    };
    return { mesh, read };
  }, []);
}

/* ------------------------------------------------------------------ one glass card */

type CardProps = {
  index: number;
  tex: THREE.Texture;
  palette: Palette;
  buffer: THREE.Texture;
  dir: React.RefObject<Director>;
  appear: React.RefObject<number>;
  /** How far the page has scrolled the hero away (0-1). */
  gone: React.RefObject<number>;
  hovered: number | null;
  setHovered: React.Dispatch<React.SetStateAction<number | null>>;
  onPick: (i: number) => void;
  live: React.RefObject<boolean>;
  narrow: boolean;
  /** A phone stage wider than it is tall: the cards stand beside the sheet, not above and below it. */
  side: boolean;
  sheetRect: React.RefObject<THREE.Box2>;
  groups: React.RefObject<(THREE.Group | null)[]>;
};

const DOT = new THREE.Vector3((26 / 312 - 0.5) * CARD_W, (0.5 - 30 / 168) * CARD_H, 0.05);
const DOT_COMPACT = new THREE.Vector3((30 / 312 - 0.5) * CARD_W, (0.5 - 44 / 168) * CARD_H, 0.05);
const _v = new THREE.Vector3();

function OrbitCard({ index, tex, palette, buffer, dir, appear, gone, hovered, setHovered, onPick, live, narrow, side, sheetRect, groups }: CardProps) {
  const quality = useQuality();
  const group = useRef<THREE.Group>(null!);
  const lean = useRef<THREE.Group>(null!);
  const local = useRef(new THREE.Vector2());
  const face = useRef<THREE.Mesh>(null!);
  const faceMat = useRef<THREE.MeshBasicMaterial>(null!);
  const scrim = useRef<THREE.MeshBasicMaterial>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const ghost = useRef<THREE.MeshBasicMaterial>(null!);
  const wave = useRef<THREE.Group>(null!);
  const isHot = hovered === index;
  const ghostTex = useMemo(() => outlineTexture(palette.missing, true, "Statistics", 220, 56), [palette.missing]);
  const dotColor = CARDS[index].dot === "proved" ? palette.proved : CARDS[index].dot === "missing" ? palette.missing : palette.dark ? "#e3e2da" : "#141414";

  useFrame((state, dt) => {
    const d = dir.current;
    // The cards come out of the resume as the page opens, and go back into it as it scrolls away.
    const k = appear.current * (1 - gone.current);
    const active = d.step === index;
    let x: number;
    let y: number;
    let z: number;
    let s: number;

    if (side) {
      // Short phone stage: the spotlight card beside the sheet, the next one above it, the rest tucked behind.
      const rel = (index - d.step + N) % N;
      if (rel === 0) [x, y, z, s] = [1.5, -0.6, 0.3, 1.45];
      else if (rel === 1) [x, y, z, s] = [1.45, 1.1, -0.4, 1.2];
      else [x, y, z, s] = [-1.35, 0.1, -1.4, 0.6];
      x *= k;
    } else if (narrow) {
      // Phone: the spotlight card under the sheet, the next one above it, the rest tucked behind.
      const rel = (index - d.step + N) % N;
      if (rel === 0) [x, y, z, s] = [0, -1.27, 0.45, 0.82];
      else if (rel === 1) [x, y, z, s] = [0.2, 1.66, -0.25, 0.7];
      else [x, y, z, s] = [0, 0.4, -1.4, 0.45];
      x *= k;
    } else {
      const a = (index / N) * Math.PI * 2 + d.spin + gone.current * 1.9;
      const c = Math.cos(a);
      x = Math.sin(a) * 2.95 * k;
      // Leaving, the front of the ring slips under the sheet at once, so no card crosses its words on the way in.
      z = c * 2.1 * k * (1 - Math.min(1, gone.current * 3)) - 0.35 * (1 - k) - 1.2 * Math.min(1, gone.current * 3);
      // In front the ring passes below the sheet's words; round the back it rises beside the
      // sheet and sinks to its middle as it crosses behind, so it hides there completely.
      y = (c > 0 ? 0.3 - 1.2 * c : 0.3 + 1.2 * Math.abs(Math.sin(a)) * -c) * k + 0.3 * (1 - k);
      s = 1;
    }
    const forward = active || isHot;
    if (narrow) {
      // A card travelling between slots dips behind the sheet while it crosses it, then comes
      // forward into its slot: it never covers the sheet's words.
      const pos = group.current.position;
      easing.damp(pos, "x", x, 0.32, dt);
      easing.damp(pos, "y", y, 0.32, dt);
      const travel = Math.abs(pos.y - y);
      const dip = travel > 0.25 ? Math.min(1.8, travel * 1.4) : 0;
      easing.damp(pos, "z", z + (forward ? 0.35 : 0) - dip, 0.12, dt);
    } else {
      easing.damp3(group.current.position, [x, y, z + (forward ? 0.35 : 0)], 0.16, dt);
    }
    group.current.quaternion.copy(state.camera.quaternion);
    const sc = s * (forward ? 1.08 : 1) * (0.6 + 0.4 * k);
    easing.damp3(group.current.scale, [sc, sc, sc], 0.18, dt);
    const tx = isHot ? -local.current.y * 0.3 : 0;
    const ty = isHot ? local.current.x * 0.4 : 0;
    easing.dampE(lean.current.rotation, [tx, ty, 0], 0.12, dt);
    face.current.renderOrder = Math.round((group.current.position.z + 5) * 100);

    // The other cards' words step back while one card works.
    easing.damp(faceMat.current, "opacity", forward ? 1 : 0.55, 0.2, dt);

    // Dot: pulses on the claim check, breathes while waiting, rests elsewhere.
    const t = state.clock.elapsedTime;
    const moving = live.current;
    const pulse = active && moving ? (index === 2 ? 1 + 0.35 * Math.abs(Math.sin(t * 4)) : index === 3 ? 1 + 0.2 * Math.sin(t * 2.2) : 1) : 1;
    dot.current.scale.setScalar(pulse);

    // Matching: a dashed "Statistics" ghost beside the card. Interview: a speech waveform.
    if (ghost.current) easing.damp(ghost.current, "opacity", active ? 1 : 0, 0.15, dt);
    if (wave.current) {
      wave.current.visible = active && index === 4;
      wave.current.children.forEach((bar, j) => {
        const h = moving ? 0.25 + 0.75 * Math.abs(Math.sin(t * 7 + j * 1.3) * Math.sin(t * 2.1 + j)) : 0.6;
        bar.scale.y = h;
      });
    }

    // Dark mode: a scrim behind the words that thickens with how much of the card covers the
    // sheet on screen, so light ink always sits on a dark ground.
    if (palette.dark && scrim.current) {
      const box = sheetRect.current;
      const g = group.current;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        _v.set((cx * CARD_W) / 2, (cy * CARD_H) / 2, 0).applyMatrix4(g.matrixWorld).project(state.camera);
        minX = Math.min(minX, _v.x); maxX = Math.max(maxX, _v.x); minY = Math.min(minY, _v.y); maxY = Math.max(maxY, _v.y);
      }
      const ix = Math.max(0, Math.min(maxX, box.max.x) - Math.max(minX, box.min.x));
      const iy = Math.max(0, Math.min(maxY, box.max.y) - Math.max(minY, box.min.y));
      const inFront = z > -0.2 ? 1 : 0;
      const cover = ((ix * iy) / Math.max(1e-6, (maxX - minX) * (maxY - minY))) * inFront;
      easing.damp(scrim.current, "opacity", 0.55 * Math.min(1, cover * 1.6), 0.12, dt);
    }
    groups.current[index] = group.current;
  });

  return (
    <group ref={group}>
      <group ref={lean}>
        <RoundedBox
          args={[CARD_W, CARD_H, 0.09]}
          radius={0.044}
          smoothness={10}
          onPointerMove={(e) => {
            e.stopPropagation();
            const p = lean.current.worldToLocal(e.point.clone());
            local.current.set(p.x / (CARD_W / 2), p.y / (CARD_H / 2));
            setHovered((h) => (h === index ? h : index));
          }}
          onPointerOut={() => setHovered((h) => (h === index ? null : h))}
          onClick={(e) => {
            e.stopPropagation();
            onPick(index);
          }}
        >
          {/* Liquid glass: refraction of what lies behind (the shared, frosted buffer), a trace of
              colour split at the rims and a clear coat for the highlight. */}
          <MeshTransmissionMaterial
            buffer={buffer}
            transmission={1}
            thickness={0.32}
            roughness={0.24}
            anisotropicBlur={quality > 1 ? 0.6 : 0.3}
            ior={1.32}
            chromaticAberration={0.035}
            distortion={0.06}
            distortionScale={0.3}
            temporalDistortion={0}
            samples={quality > 1 ? 4 : 2}
            clearcoat={1}
            clearcoatRoughness={0}
            specularIntensity={1}
            envMapIntensity={palette.dark ? 2.2 : 1.1}
            color={palette.dark ? "#b9c6c1" : "#ffffff"}
          />
        </RoundedBox>
        {palette.dark && (
          <mesh position={[0, 0, 0.046]}>
            <planeGeometry args={[CARD_W - 0.06, CARD_H - 0.06]} />
            <meshBasicMaterial ref={scrim} color="#060a09" transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
        )}
        <mesh ref={face} position={[0, 0, 0.047]}>
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshBasicMaterial ref={faceMat} map={tex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={dot} position={narrow ? DOT_COMPACT : DOT}>
          <circleGeometry args={[narrow ? 0.05 : 0.026, 24]} />
          <meshBasicMaterial color={dotColor} toneMapped={false} />
        </mesh>
        {index === 4 && (
          <group ref={wave} position={[narrow ? 0.2 : 0.45, narrow ? -0.27 : 0.27, 0.05]} visible={false}>
            {Array.from({ length: 7 }, (_, j) => (
              <mesh key={j} position={[j * 0.05 - 0.15, 0, 0]}>
                <planeGeometry args={[0.022, 0.14]} />
                <meshBasicMaterial color={palette.proved} toneMapped={false} />
              </mesh>
            ))}
          </group>
        )}
        {index === 1 && (
          <mesh position={[narrow ? 0 : -0.1, narrow ? 0.62 : -0.66, 0.02]}>
            <planeGeometry args={[0.88, 0.224]} />
            <meshBasicMaterial ref={ghost} map={ghostTex} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ threads of light */

type ThreadProps = {
  color: THREE.Color;
  dashed?: boolean;
  dark: boolean;
};

/** A thread of light from a point on the sheet to a card's nearest edge, with a pulse running along
 *  it. It is a thin quad (WebGL lines cannot be thicker than 1px), updated in place each frame;
 *  nothing re-renders. Additive glow on a dark ground; solid verdict colour on a light one. */
function useThread({ color, dashed, dark }: ThreadProps) {
  return useMemo(() => {
    const blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    let map: THREE.CanvasTexture | null = null;
    if (dashed) {
      const c = document.createElement("canvas");
      c.width = 32;
      c.height = 4;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, 18, 4);
      map = new THREE.CanvasTexture(c);
      map.wrapS = THREE.RepeatWrapping;
    }
    const mat = new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: 0, blending, depthWrite: false, toneMapped: false });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    line.frustumCulled = false;
    line.renderOrder = 900;
    const pulse = new THREE.Mesh(
      new THREE.CircleGeometry(0.034, 16),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending, depthWrite: false, toneMapped: false }),
    );
    pulse.renderOrder = 901;
    return { line, pulse, mat, map, thick: dark ? 0.012 : 0.016, peak: dark ? 0.85 : 0.75 };
  }, [color, dashed, dark]);
}

/** Lays a thread quad from a to b. */
function layThread(th: ReturnType<typeof useThread>, a: THREE.Vector3, b: THREE.Vector3) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  th.line.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  th.line.rotation.set(0, 0, Math.atan2(dy, dx));
  th.line.scale.set(len, th.thick, 1);
  if (th.map) th.map.repeat.set(len / 0.11, 1);
}

/* ------------------------------------------------------------------ the rig */

type RigProps = {
  palette: Palette;
  paused: boolean;
  reduced: boolean;
  input: React.RefObject<HeroInput>;
  onStep: (i: number) => void;
};

const SPOT_KEYS: Record<number, string[]> = {
  0: ["SQL", "Excel", "Python", "Git", "Communication"],
  1: ["SQL", "Excel", "Python"],
  2: ["months"],
  4: ["dashboard"],
  5: ["skillsEnd"],
};

function Rig({ palette, paused, reduced, input, onStep }: RigProps) {
  const rig = useRef<THREE.Group>(null!);
  const paper = useRef<THREE.Group>(null!);
  const appear = useRef(0);
  const gone = useRef(0);
  const live = useRef(true);
  const lastStep = useRef(-1);
  const beaten = useRef(-1); // the step whose beat has gone out
  const [hovered, setHovered] = useState<number | null>(null);
  const dir = useRef<Director>({ spin: spinFor(0, 0), target: spinFor(0, 0), vel: 0, step: 0, stepT: 0, holdUntil: 0, settling: false });
  const groups = useRef<(THREE.Group | null)[]>([]);
  const sheetRect = useRef(new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1)));

  const narrow = useThree((st) => st.size.width / WIDER.x < 700);
  const side = useThree((st) => st.size.width / WIDER.x < 700 && st.size.width / WIDER.x > (st.size.height / WIDER.y) * 1.15);
  const size = useThree((st) => st.size);

  const { tex: paperTex, spots } = useMemo(() => paperTexture(palette), [palette]);
  const glowTex = useMemo(() => glowTexture(), []);
  const cardTex = useMemo(() => CARDS.map((c) => cardTexture(palette, c, narrow)), [palette, narrow]);
  const marks = useMemo(() => {
    const solid = outlineTexture(palette.missing, false, "", 160, 40);
    const plus = outlineTexture(palette.missing, true, "+ Statistics", 220, 50);
    const frame = outlineTexture(palette.proved, false, "", 460, 600);
    return { solid, plus, frame };
  }, [palette]);
  const glow = useRef<THREE.Mesh>(null!);
  const cardsGroup = useRef<THREE.Group>(null!);
  const scan = useRef<THREE.Mesh>(null!);
  const scanMat = useRef<THREE.MeshBasicMaterial>(null!);
  const wordMats = useRef<Record<string, THREE.MeshBasicMaterial | null>>({});
  const monthsMat = useRef<THREE.MeshBasicMaterial>(null!);
  const plusMat = useRef<THREE.MeshBasicMaterial>(null!);
  const frameMat = useRef<THREE.MeshBasicMaterial>(null!);

  // Threads: five teal (the five evidence words), one coral, one coral dashed.
  const teal = useMemo(() => new THREE.Color(), []);
  const coral = useMemo(() => new THREE.Color(), []);
  teal.set(palette.proved);
  coral.set(palette.missing);
  const t0 = useThread({ color: teal, dark: palette.dark });
  const t1 = useThread({ color: teal, dark: palette.dark });
  const t2 = useThread({ color: teal, dark: palette.dark });
  const t3 = useThread({ color: teal, dark: palette.dark });
  const t4 = useThread({ color: teal, dark: palette.dark });
  const tc = useThread({ color: coral, dark: palette.dark });
  const td = useThread({ color: coral, dashed: true, dark: palette.dark });
  const tealThreads = [t0, t1, t2, t3, t4];

  // What the glass refracts, at a third of CSS size and upscaled: a natural frost, and cheap.
  const buffer = useFBO(Math.max(1, Math.round(size.width / 3)), Math.max(1, Math.round(size.height / 3)), { samples: 0 });
  const backdrop = useBackdrop();
  useFrame((state) => {
    backdrop.read(pageLight, state.gl.domElement);
    backdrop.mesh.visible = true;
    cardsGroup.current.visible = false;
    const threadsVisible = [...tealThreads, tc, td].map((t) => [t.line.visible, t.pulse.visible] as const);
    [...tealThreads, tc, td].forEach((t) => ((t.line.visible = false), (t.pulse.visible = false)));
    state.gl.setRenderTarget(buffer);
    state.gl.render(state.scene, state.camera);
    state.gl.setRenderTarget(null);
    [...tealThreads, tc, td].forEach((t, i) => ((t.line.visible = threadsVisible[i][0]), (t.pulse.visible = threadsVisible[i][1])));
    cardsGroup.current.visible = true;
    backdrop.mesh.visible = false;
  }, -1);

  const pick = (i: number) => {
    input.current.command = { to: i, hold: HOLD_AFTER_CLICK };
    input.current.last = performance.now();
  };

  const _a = useMemo(() => new THREE.Vector3(), []);
  const _b = useMemo(() => new THREE.Vector3(), []);
  const _c = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, dt) => {
    const d = dir.current;
    const inp = input.current;
    const now = performance.now();
    const cam = state.camera as THREE.PerspectiveCamera;
    const visW = 2 * cam.position.z * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect / WIDER.x; // of the stage, not the wider canvas
    const fit = Math.min(1, visW / (side ? 6.2 : narrow ? 3.7 : 7.7));
    rig.current.scale.setScalar(fit);
    rig.current.position.y = 0;
    easing.damp(appear, "current", 1, reduced ? 0.01 : 0.35, dt);
    const left = reduced ? 0 : smooth((window.scrollY / window.innerHeight - 0.08) / 0.6);
    easing.damp(gone, "current", left, 0.08, dt);

    // ---- who drives: the visitor (input in the last 3 s, a drag, a hover), a held click, or the story
    const inputActive = inp.dragging || now - inp.last < RESUME_AFTER || hovered !== null;
    const held = now < d.holdUntil;
    const storyRuns = !paused && !reduced && !inputActive && !held;
    live.current = !paused && !reduced;

    // Commands from the host (keys) or a card (click).
    if (inp.command) {
      const c = inp.command;
      inp.command = null;
      const next = c.to ?? (d.step + (c.rel ?? 0) + N) % N;
      d.step = next;
      d.stepT = 0;
      d.target = narrow ? d.target : spinFor(next, d.spin);
      d.vel = 0;
      d.settling = false;
      if (c.hold) d.holdUntil = now + c.hold;
    }

    if (narrow) {
      // Phone: a swipe steps the cards; no ring.
      if (!inp.dragging && Math.abs(inp.dx) > 40) {
        d.step = (d.step + (inp.dx < 0 ? 1 : -1) + N) % N;
        d.stepT = 0;
        inp.dx = 0;
      } else if (!inp.dragging) inp.dx = 0;
    } else if (inp.dragging) {
      // Drag spins the ring; the release velocity carries on and decays.
      const delta = inp.dx * 0.0065;
      inp.dx = 0;
      d.spin += delta;
      d.target = d.spin;
      d.vel = delta / Math.max(dt, 1 / 120);
      d.settling = true;
    } else if (d.settling) {
      d.vel *= Math.exp(-4.5 * dt);
      d.spin += d.vel * dt;
      if (Math.abs(d.vel) < 0.15) {
        d.settling = false;
        d.step = cardAt(d.spin);
        d.stepT = 0;
        d.target = spinFor(d.step, d.spin);
      }
    }

    // Hovering a card plays its step, as the director would.
    if (hovered !== null && hovered !== d.step && !inp.dragging) {
      d.step = hovered;
      d.stepT = 0;
    }

    if (storyRuns) {
      d.stepT += dt;
      if (d.stepT >= STEP) {
        d.step = (d.step + 1) % N;
        d.stepT = 0;
        if (!narrow) d.target = spinFor(d.step, d.spin);
      }
    } else if (!reduced) {
      d.stepT = Math.min(d.stepT + dt, STEP); // effects finish playing, the step holds
    }
    if (reduced) {
      d.step = 0;
      d.stepT = STEP;
      d.target = spinFor(0, d.spin);
    }
    if (!narrow && !inp.dragging && !d.settling) {
      // A breath of drift so the ring is never dead still while a card works.
      const drift = live.current ? Math.sin(state.clock.elapsedTime * 0.5) * 0.025 : 0;
      easing.damp(d, "spin", d.target + drift, 0.55, dt);
    }
    if (d.step !== lastStep.current) {
      lastStep.current = d.step;
      beaten.current = -1;
      onStep(d.step);
    }

    // ---- ambient
    const t = state.clock.elapsedTime;
    paper.current.position.x = side ? -1.35 : 0;
    paper.current.position.y = side ? 0.05 : narrow ? 0.38 : 0.05 + (live.current ? Math.sin(t * 0.7) * 0.04 : 0);
    paper.current.scale.setScalar(narrow && !side ? 0.62 : 1);
    if (glow.current) glow.current.scale.setScalar(1 + (live.current ? Math.sin(t * 0.45) * 0.04 : 0));
    const px = live.current ? state.pointer.x : 0;
    const py = live.current ? state.pointer.y : 0;
    easing.dampE(rig.current.rotation, [-py * 0.07 - gone.current * 0.75, px * 0.14, 0], gone.current > 0.01 ? 0.12 : 0.4, dt); // the sheet lies back as it leaves

    // The sheet's rect on screen (for the dark-mode scrims).
    paper.current.updateWorldMatrix(true, false);
    const box = sheetRect.current;
    box.makeEmpty();
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      _a.set((cx * PAPER_W) / 2, (cy * PAPER_H) / 2, 0).applyMatrix4(paper.current.matrixWorld).project(state.camera);
      box.expandByPoint(new THREE.Vector2(_a.x, _a.y));
    }

    // ---- the sheet acts out the spotlight card's job
    const step = d.step;
    const p = d.stepT; // seconds into the step
    const scanP = step === 0 ? smooth(p / 1.2) : 0;
    const scanY = (0.47 - scanP * 0.94) * PAPER_H;
    scan.current.position.y = scanY;
    easing.damp(scanMat.current, "opacity", step === 0 && p < 1.35 && !reduced ? 0.85 : 0, 0.08, dt);

    for (const key of SPOT_KEYS[0].concat(["dashboard"])) {
      const m = wordMats.current[key];
      if (!m) continue;
      const r = spots[key];
      let on = 0;
      if (step === 0) on = reduced ? 1 : onSheet(r).y > scanY ? 1 : 0;
      if (step === 1 && SPOT_KEYS[1].includes(key)) on = 1;
      if (step === 4 && key === "dashboard") on = 1;
      easing.damp(m, "opacity", on * (palette.dark ? 0.4 : 0.2), 0.1, dt);
    }
    easing.damp(monthsMat.current, "opacity", step === 2 ? 1 : 0, 0.12, dt);
    easing.damp(plusMat.current, "opacity", step === 5 ? 1 : 0, 0.12, dt);
    easing.damp(frameMat.current, "opacity", step === 3 ? 0.55 + (live.current ? Math.sin(t * 2.2) * 0.2 : 0) : 0, 0.15, dt);

    // Threads from the sheet to the spotlight card's nearest edge.
    const card = groups.current[step];

    // The beat: as the card lands, a ring of light leaves it and the whole scene leans in for a moment. The page's
    // light follows the card at work, so the words, the card, the sheet and the light keep one time.
    if (card && !reduced && gone.current < 0.2) {
      const on = state.gl.domElement.getBoundingClientRect();
      _a.setFromMatrixPosition(card.matrixWorld).project(cam);
      const at = { x: on.left + ((_a.x + 1) / 2) * on.width, y: pageLight.h - on.top - ((1 - _a.y) / 2) * on.height };
      pageLight.focus = at;
      if (beaten.current !== step && p >= LANDS) {
        beaten.current = step;
        if (live.current) pageLight.beat = { ...at, age: 0 };
      }
    } else pageLight.focus = null;
    const lean = live.current && p >= LANDS ? Math.exp(-(p - LANDS) * 2.2) * smooth((p - LANDS) / 0.18) : 0;
    rig.current.scale.setScalar(fit * (1 + lean * 0.035));
    const turn = card && !narrow ? THREE.MathUtils.clamp(card.position.x / 2.95, -1, 1) : 0;
    easing.dampE(paper.current.rotation, [0.02 + lean * 0.05, -0.06 + turn * 0.16, 0.01 - turn * 0.012], 0.3, dt); // the sheet turns to the card it is working with
    const keys = SPOT_KEYS[step] ?? [];
    const drawThread = (th: ReturnType<typeof useThread>, key: string | null, delay: number) => {
      const on = key !== null && card && spots[key];
      let grow = 0;
      if (on) grow = reduced ? 1 : smooth((p - delay) / 0.35);
      const target = on && gone.current < 0.15 ? (step === 3 ? 0 : 1) : 0;
      easing.damp(th.mat, "opacity", grow > 0 ? target * th.peak : 0, 0.1, dt);
      th.line.visible = th.mat.opacity > 0.01;
      th.pulse.visible = th.line.visible;
      if (!on || !card) return;
      // start: the word on the sheet, in rig space
      _a.copy(onSheet(spots[key!], key === "skillsEnd" ? 0 : 1, 0.5));
      if (key === "dashboard") _a.copy(onSheet(spots[key!], 1, 0.5));
      paper.current.localToWorld(_a);
      rig.current.worldToLocal(_a);
      // end: the nearest point on the card's rectangle
      _b.setFromMatrixPosition(card.matrixWorld);
      rig.current.worldToLocal(_b);
      const hw = (CARD_W / 2) * card.scale.x;
      const hh = (CARD_H / 2) * card.scale.y;
      _c.set(THREE.MathUtils.clamp(_a.x, _b.x - hw, _b.x + hw), THREE.MathUtils.clamp(_a.y, _b.y - hh, _b.y + hh), _b.z);
      _c.lerpVectors(_a, _c, grow);
      layThread(th, _a, _c);
      // the pulse runs from the sheet to the card, then starts again
      const run = live.current ? (t * 0.9 + delay) % 1 : 1;
      th.pulse.position.lerpVectors(_a, _c, run);
      (th.pulse.material as THREE.MeshBasicMaterial).opacity = th.mat.opacity * (live.current ? Math.sin(run * Math.PI) : 0.6);
    };
    tealThreads.forEach((th, i) => {
      const key = step === 4 ? (i === 0 ? "dashboard" : null) : step === 0 || step === 1 ? keys[i] ?? null : null;
      // step 0: each thread starts when the scan line passes its word
      let delay = 0;
      if (step === 0 && key) delay = reduced ? 0 : Math.max(0, ((0.47 * PAPER_H - onSheet(spots[key]).y) / (0.94 * PAPER_H)) * 1.2);
      if (step === 1) delay = i * 0.12;
      drawThread(th, key, delay);
    });
    drawThread(tc, step === 2 ? "months" : null, 0.2);
    drawThread(td, step === 5 ? "skillsEnd" : null, 0.35);
  });

  const wordKeys = SPOT_KEYS[0].concat(["dashboard"]);

  return (
    <group ref={rig}>
      <primitive object={backdrop.mesh} />
      {palette.dark && (
        <mesh ref={glow} position={[0, 0.1, -2.6]}>
          <planeGeometry args={narrow && !side ? [4.6, 4.2] : [9.4, 4.8]} />
          <meshBasicMaterial map={glowTex} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      <group ref={paper} rotation={[0.02, -0.06, 0.01]}>
        <RoundedBox args={[PAPER_W, PAPER_H, 0.025]} radius={0.03} smoothness={3}>
          <meshStandardMaterial color={palette.dark ? "#dfe3dc" : "#f8fafc"} roughness={0.9} />
        </RoundedBox>
        <mesh position={[0, 0, 0.0135]}>
          <planeGeometry args={[PAPER_W, PAPER_H]} />
          <meshBasicMaterial map={paperTex} toneMapped={false} />
        </mesh>
        {/* Reading: a scan line sweeps the sheet. */}
        <mesh ref={scan} position={[0, 0, 0.02]}>
          <planeGeometry args={[PAPER_W * 0.92, 0.022]} />
          <meshBasicMaterial ref={scanMat} color={palette.proved} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
        {/* Evidence words light up as they are found or used. */}
        {wordKeys.map((key) => {
          const r = spots[key];
          if (!r) return null;
          const c = onSheet(r);
          return (
            <mesh key={key} position={c}>
              <planeGeometry args={[(r.w / TEX_W) * PAPER_W, (r.h / TEX_H) * PAPER_H]} />
              <meshBasicMaterial
                ref={(m) => {
                  wordMats.current[key] = m;
                }}
                color={palette.proved}
                transparent
                opacity={0}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          );
        })}
        {/* Claim check: the unbacked figure outlined in coral. */}
        {spots.months && (
          <mesh position={onSheet(spots.months)}>
            <planeGeometry args={[(spots.months.w / TEX_W) * PAPER_W + 0.04, (spots.months.h / TEX_H) * PAPER_H + 0.03]} />
            <meshBasicMaterial ref={monthsMat} map={marks.solid} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
        )}
        {/* Roadmap: the missing skill, dashed, at the end of the Skills line. */}
        {spots.skillsEnd && (
          <mesh position={onSheet(spots.skillsEnd, 0, 0.5).add(new THREE.Vector3(0.24, 0, 0))}>
            <planeGeometry args={[0.46, 0.105]} />
            <meshBasicMaterial ref={plusMat} map={marks.plus} transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
        )}
        {/* Waiting for you: the whole sheet held under a soft outline. */}
        <mesh position={[0, 0, 0.018]}>
          <planeGeometry args={[PAPER_W + 0.08, PAPER_H + 0.08]} />
          <meshBasicMaterial ref={frameMat} map={marks.frame} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
      {[...tealThreads, tc, td].map((th, i) => (
        <group key={i}>
          <primitive object={th.line} />
          <primitive object={th.pulse} />
        </group>
      ))}
      <group ref={cardsGroup}>
        {cardTex.map((tex, i) => (
          <OrbitCard
            key={i}
            index={i}
            tex={tex}
            palette={palette}
            buffer={buffer.texture}
            dir={dir}
            appear={appear}
            gone={gone}
            hovered={hovered}
            setHovered={setHovered}
            onPick={pick}
            live={live}
            narrow={narrow}
            side={side}
            sheetRect={sheetRect}
            groups={groups}
          />
        ))}
      </group>
    </group>
  );
}

const WIDE_FOV = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * WIDER.y));

export function HeroScene({
  palette,
  paused,
  reduced = false,
  input,
  onStep,
}: {
  palette: Palette;
  paused: boolean;
  reduced?: boolean;
  input: React.RefObject<HeroInput>;
  onStep: (i: number) => void;
}) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0.05, 7.1]} fov={WIDE_FOV} />
      <Studio dark={palette.dark} />
      <Rig palette={palette} paused={paused} reduced={reduced} input={input} onStep={onStep} />
    </>
  );
}
