"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { easing } from "maath";
import type { Palette } from "./theme";
import { canvasTexture, roundRect } from "./textures";
import { Studio } from "./Lights";

const LENS_R = 0.62;
const ZOOM = 1.75;
const LENS_Z = 0.6;

const lensVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// A magnifier: samples the draft around the lens centre at ZOOM, bends the edge like a convex
// glass (barrel distortion), splits colour slightly at the rim and adds a soft inner shadow.
const lensFrag = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 center;
  uniform vec2 radiusUv;
  uniform float zoom;
  varying vec2 vUv;
  void main() {
    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float bend = 1.0 + 0.35 * r * r;
    vec2 off = d * 2.0 * radiusUv / (zoom * bend);
    vec2 uvR = center + off * 1.003;
    vec2 uvG = center + off;
    vec2 uvB = center + off * 0.997;
    vec3 col = vec3(texture2D(map, uvR).r, texture2D(map, uvG).g, texture2D(map, uvB).b);
    float shade = smoothstep(0.72, 1.0, r);
    col *= 1.0 - 0.18 * shade;
    float glint = smoothstep(0.55, 0.0, length(d - vec2(-0.18, 0.2))) * 0.18;
    gl_FragColor = vec4(col + glint, 1.0);
    #include <colorspace_fragment>
  }
`;

export type Claim = {
  text: string;
  backed: boolean;
  note: string;
};

type Run = { text: string; claim?: Claim };

// The draft under the lens: one cover note, claims marked by what the resume does or does not show.
const DRAFT: Run[][] = [
  [{ text: "Dear hiring team at Varuna Data," }],
  [{ text: "" }],
  [{ text: "I am applying for the Data Analyst role. I " }],
  [{ text: "built a SQL dashboard for mess costs", claim: { text: "built a SQL dashboard for mess costs", backed: true, note: "Found in Experience: “Built a SQL dashboard for mess costs”." } }, { text: " and" }],
  [{ text: "cleaned survey data in Excel", claim: { text: "cleaned survey data in Excel", backed: true, note: "Found in Experience: “Cleaned survey data in Excel”." } }, { text: ". I bring" }],
  [{ text: "5 years of SQL experience", claim: { text: "5 years of SQL experience", backed: false, note: "Your resume lists 3 months of experience in total." } }, { text: " and a" }],
  [{ text: "B.Tech in Computer Science", claim: { text: "B.Tech in Computer Science", backed: true, note: "Found in Education: “B.Tech, Computer Science, 2026”." } }, { text: ". At the tech fest" }],
  [{ text: "I led a team of 40 volunteers", claim: { text: "I led a team of 40 volunteers", backed: false, note: "No team size appears on your resume. It says you ran communication." } }, { text: "." }],
  [{ text: "" }],
  [{ text: "Thank you for your time," }],
  [{ text: "Aarav Mehta" }],
];

export const CLAIM_COUNT = DRAFT.flat().filter((r) => r.claim).length;

const TEX_W = 560;
const TEX_H = 420;

type Box = { claim: Claim; x: number; y: number; w: number; h: number };

function draftTexture(p: Palette) {
  const boxes: Box[] = [];
  const tex = canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = p.dark ? "#dfe3dc" : "#f8fafc";
    roundRect(ctx, 0, 0, TEX_W, TEX_H, 16);
    ctx.fill();
    ctx.fillStyle = "#4a5068";
    ctx.font = `500 13px ${p.fontText}`;
    ctx.fillText("Example cover note draft, not yet approved", 40, 44);
    ctx.fillStyle = "rgba(20,20,20,.12)";
    ctx.fillRect(40, 58, TEX_W - 80, 1);
    let y = 98;
    ctx.font = `400 19px ${p.fontText}`;
    for (const row of DRAFT) {
      let x = 40;
      for (const run of row) {
        const w = ctx.measureText(run.text).width;
        if (run.claim) boxes.push({ claim: run.claim, x: x - 4, y: y - 20, w: w + 8, h: 28 });
        ctx.fillStyle = "#141414";
        ctx.fillText(run.text, x, y);
        x += w;
      }
      y += 29;
    }
  });
  return { tex, boxes };
}

export type LensPointer = { x: number; y: number; active: boolean; last: number };
export type LensPick = { index: number; until: number };
export type LensDrive = { mode: "auto" | "user" | "tally" | "still"; index: number };

type Props = {
  palette: Palette;
  pointer: React.RefObject<LensPointer>;
  /** A claim chosen by keyboard and how long it holds (the director waits until then). */
  pick: React.RefObject<LensPick>;
  reduced: boolean;
  onRead: (c: Claim | null) => void;
  onDrive: (d: LensDrive) => void;
};

const MOVE = 0.9; // s the lens takes to slide to the next claim
const REST = 2.2; // s it rests on each claim
const TALLY = 3.4; // s the tally holds after a full pass
const IDLE = 3000; // ms without the visitor before the director takes over

/** Soft round blot for the lens's shadow and the focus spot under it. */
function blotTexture() {
  const W = 128;
  return canvasTexture(W, W, (ctx) => {
    const g = ctx.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.55, "rgba(255,255,255,.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, W);
  }, 1);
}

/** A plane whose origin is its left edge, so scaling x draws it left to right. */
const leftAnchored = (() => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5, 0, 0);
  return g;
})();

function Scene({ palette, pointer, pick, reduced, onRead, onDrive }: Props) {
  const lens = useRef<THREE.Group>(null!);
  const mark = useRef<THREE.Mesh>(null!);
  const markMat = useRef<THREE.MeshBasicMaterial>(null!);
  const glass = useRef<THREE.ShaderMaterial>(null!);
  const rim = useRef<THREE.MeshStandardMaterial>(null!);
  const shadow = useRef<THREE.Mesh>(null!);
  const spot = useRef<THREE.Mesh>(null!);
  const lines = useRef<(THREE.Mesh | null)[]>([]);
  const current = useRef<Claim | null | undefined>(undefined);
  const drive = useRef<string>("");
  // The director: which claim, which phase, and where the slide started.
  const dir = useRef({ idx: -1, phase: "rest" as "move" | "rest" | "tally", t: 0, from: new THREE.Vector2(), to: new THREE.Vector2() });
  const { camera } = useThree();
  const { tex, boxes } = useMemo(() => draftTexture(palette), [palette]);
  const blot = useMemo(() => blotTexture(), []);
  const prev = useRef(new THREE.Vector3());

  // The document fills most of the view at z = 0.
  const cam = camera as THREE.PerspectiveCamera;
  const visH = 2 * cam.position.z * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  const visW = visH * cam.aspect;
  const docW = Math.min(visW * 0.9, visH * 0.9 * (TEX_W / TEX_H));
  const docH = docW * (TEX_H / TEX_W);

  const toWorld = (b: Box) => ({
    x: (b.x / TEX_W - 0.5) * docW,
    y: (0.5 - b.y / TEX_H) * docH,
    w: (b.w / TEX_W) * docW,
    h: (b.h / TEX_H) * docH,
  });
  const centre = (b: Box) => {
    const r = toWorld(b);
    return new THREE.Vector2(r.x + r.w / 2, r.y - r.h / 2);
  };

  // At rest (reduced motion) the lens waits over the first claim the resume cannot back.
  const firstUnbacked = Math.max(0, boxes.findIndex((x) => !x.claim.backed));
  const rest = useMemo(() => centre(boxes[firstUnbacked]), [boxes, docW, docH]); // eslint-disable-line react-hooks/exhaustive-deps

  // The lens floats LENS_Z in front of the draft, so perspective enlarges its offsets by k on screen.
  // Positions are kept in draft space and divided by k for the lens, so it sits under the pointer
  // and magnifies exactly the words behind it.
  const k = cam.position.z / (cam.position.z - LENS_Z);
  // The lens keeps its size relative to the draft, so it always covers about two lines.
  const lensScale = Math.min(1, docW / 4.6);

  useFrame((state, dt) => {
    const ptr = pointer.current;
    const pk = pick.current;
    const now = performance.now();
    const d = dir.current;
    const user = !reduced && (ptr.active || now - ptr.last < IDLE || now < pk.until);
    let onDoc: THREE.Vector2;
    let mode: LensDrive["mode"];

    if (reduced) {
      onDoc = rest.clone();
      mode = "still";
      d.idx = firstUnbacked;
    } else if (user) {
      mode = "user";
      if (ptr.active || now - ptr.last < IDLE) onDoc = new THREE.Vector2((ptr.x * visW) / 2, (ptr.y * visH) / 2);
      else onDoc = centre(boxes[pk.index] ?? boxes[0]);
      // When the director takes over again it carries on from the claim nearest the lens.
      d.phase = "rest";
      d.t = REST;
      d.idx = Math.max(-1, (pk.index >= 0 && now < pk.until ? pk.index : d.idx));
    } else {
      // The checker walks the draft: slide to each claim in reading order, rest, then the tally.
      d.t += dt;
      if (d.phase === "rest" && d.t >= REST) {
        if (d.idx === boxes.length - 1) {
          d.phase = "tally";
          d.t = 0;
        } else {
          d.from.set(lens.current.position.x * k, lens.current.position.y * k);
          d.idx = (d.idx + 1) % boxes.length;
          d.to.copy(centre(boxes[d.idx]));
          d.phase = "move";
          d.t = 0;
        }
      } else if (d.phase === "tally" && d.t >= TALLY) {
        d.from.set(lens.current.position.x * k, lens.current.position.y * k);
        d.idx = 0;
        d.to.copy(centre(boxes[0]));
        d.phase = "move";
        d.t = 0;
      } else if (d.phase === "move" && d.t >= MOVE) {
        d.phase = "rest";
        d.t = 0;
      }
      if (d.phase === "move") {
        // A slight arc, as if the glass were slid by hand.
        const u = Math.min(1, d.t / MOVE);
        const e = u * u * (3 - 2 * u);
        onDoc = new THREE.Vector2().lerpVectors(d.from, d.to, e);
        onDoc.y += Math.sin(u * Math.PI) * 0.16;
      } else {
        onDoc = d.idx >= 0 ? centre(boxes[d.idx]) : rest.clone();
      }
      mode = d.phase === "tally" ? "tally" : "auto";
    }

    onDoc.x = THREE.MathUtils.clamp(onDoc.x, -docW / 2, docW / 2);
    onDoc.y = THREE.MathUtils.clamp(onDoc.y, -docH / 2, docH / 2);
    const target = new THREE.Vector3(onDoc.x / k, onDoc.y / k, LENS_Z);
    if (mode === "auto" && d.phase === "move") lens.current.position.copy(target);
    else easing.damp3(lens.current.position, target, reduced ? 0.001 : 0.14, dt);
    const vx = (lens.current.position.x - prev.current.x) / Math.max(dt, 1e-3);
    const vy = (lens.current.position.y - prev.current.y) / Math.max(dt, 1e-3);
    prev.current.copy(lens.current.position);
    easing.dampE(lens.current.rotation, [-vy * 0.04, vx * 0.04, 0], 0.2, dt);

    // The rim catches the light as the lens moves.
    const speed = Math.min(1, Math.hypot(vx, vy) * 0.6);
    easing.damp(rim.current, "emissiveIntensity", reduced ? 0 : speed * 0.9, 0.12, dt);

    // Feed the magnifier the lens centre in the draft's texture space.
    const u = glass.current.uniforms;
    const lx = lens.current.position.x * k;
    const ly = lens.current.position.y * k;
    u.center.value.set(lx / docW + 0.5, ly / docH + 0.5);
    u.radiusUv.value.set((LENS_R * lensScale * k) / docW, (LENS_R * lensScale * k) / docH);

    // Shadow and focus spot on the paper under the lens.
    shadow.current.position.set(lx + 0.06, ly - 0.08, 0.004);
    spot.current.position.set(lx, ly, 0.005);

    // Which claim sits under the lens centre? The nearest claim box, within half a line.
    let hit = -1;
    let best = Infinity;
    boxes.forEach((b, i) => {
      const r = toWorld(b);
      const dx = Math.max(r.x - lx, 0, lx - (r.x + r.w));
      const dy = Math.max(ly - r.y, 0, r.y - r.h - ly);
      const dd = Math.hypot(dx, dy);
      if (dd < best && dd < r.h * 0.5) {
        best = dd;
        hit = i;
      }
    });
    const hb = hit >= 0 ? boxes[hit] : null;
    if (hb) {
      const r = toWorld(hb);
      mark.current.position.set(r.x + r.w / 2, r.y - r.h / 2, 0.01);
      mark.current.scale.set(r.w, r.h, 1);
      markMat.current.color.set(hb.claim.backed ? palette.proved : palette.missing);
    }
    easing.damp(markMat.current, "opacity", hb ? 0.2 : 0, 0.1, dt);

    // Verdict lines: a teal underline drawn left to right under a backed claim, a coral strike
    // drawn through an unbacked one. All of them stay drawn while the tally holds.
    boxes.forEach((b, i) => {
      const m = lines.current[i];
      if (!m) return;
      const on =
        mode === "tally" ||
        (mode === "still" && i === firstUnbacked) ||
        (mode === "auto" && i === d.idx && d.phase === "rest") ||
        (mode === "user" && i === hit);
      easing.damp(m.scale, "x", on ? toWorld(b).w : 0.0001, reduced ? 0.001 : 0.22, dt);
    });

    const claim = hb?.claim ?? null;
    if (claim !== current.current) {
      current.current = claim;
      onRead(claim);
    }
    // The read box names a claim once the lens has arrived on it, not while it slides there.
    if (mode !== "auto" || d.phase === "rest") {
      const key = `${mode}:${mode === "auto" ? d.idx : 0}`;
      if (key !== drive.current) {
        drive.current = key;
        onDrive({ mode, index: d.idx });
      }
    }
  });

  const shadowSize = LENS_R * 2.3 * lensScale;

  return (
    <>
      <mesh>
        <planeGeometry args={[docW, docH]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} />
      </mesh>
      <mesh ref={mark}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={markMat} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      {boxes.map((b, i) => {
        const r = toWorld(b);
        const y = b.claim.backed ? r.y - r.h + 0.012 : r.y - r.h / 2;
        return (
          <mesh
            key={i}
            ref={(m) => {
              lines.current[i] = m;
            }}
            geometry={leftAnchored}
            position={[r.x, y, 0.012]}
            scale={[0.0001, b.claim.backed ? 0.016 : 0.014, 1]}
          >
            <meshBasicMaterial color={b.claim.backed ? palette.proved : palette.missing} toneMapped={false} />
          </mesh>
        );
      })}
      <mesh ref={shadow} position={[rest.x + 0.06, rest.y - 0.08, 0.004]}>
        <planeGeometry args={[shadowSize, shadowSize]} />
        <meshBasicMaterial map={blot} color="#0b1210" transparent opacity={palette.dark ? 0.32 : 0.2} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={spot} position={[rest.x, rest.y, 0.005]}>
        <planeGeometry args={[shadowSize * 0.45, shadowSize * 0.45]} />
        <meshBasicMaterial map={blot} color={palette.dark ? "#fff8e8" : "#ffffff"} transparent opacity={0.35} depthWrite={false} toneMapped={false} />
      </mesh>
      <group ref={lens} position={[rest.x / k, rest.y / k, LENS_Z]} scale={lensScale}>
        <mesh>
          <planeGeometry args={[LENS_R * 2, LENS_R * 2]} />
          <shaderMaterial
            ref={glass}
            vertexShader={lensVert}
            fragmentShader={lensFrag}
            uniforms={{
              map: { value: tex },
              center: { value: new THREE.Vector2(0.5, 0.5) },
              radiusUv: { value: new THREE.Vector2(0.1, 0.1) },
              zoom: { value: ZOOM },
            }}
          />
        </mesh>
        {/* A thin glossy dome over the image for the glass's highlight. */}
        <mesh position={[0, 0, 0.01]} scale={[1, 1, 0.22]}>
          <sphereGeometry args={[LENS_R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshPhysicalMaterial transparent opacity={0.12} roughness={0.05} clearcoat={1} color="#ffffff" depthWrite={false} />
        </mesh>
        <mesh>
          <torusGeometry args={[LENS_R, 0.035, 16, 96]} />
          <meshStandardMaterial
            ref={rim}
            color={palette.dark ? "#9fc7b8" : "#141414"}
            emissive={palette.dark ? "#e3e2da" : "#ffffff"}
            emissiveIntensity={0}
            metalness={0.6}
            roughness={0.3}
          />
        </mesh>
      </group>
    </>
  );
}

export function LensScene(props: Props) {
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, 8]} fov={30} />
      <Studio dark={props.palette.dark} />
      <Scene {...props} />
    </>
  );
}
