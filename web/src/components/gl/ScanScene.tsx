"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, PerspectiveCamera, RoundedBox } from "@react-three/drei";
import { easing } from "maath";
import type { Palette } from "./theme";
import { canvasTexture, roundRect } from "./textures";
import { FOUND, PERSON, RESUME_LINES, ROLES, type RoleId } from "./resume";
import { Studio } from "./Lights";

const PW = 2.5;
const PH = 3.25;
const TEX_W = 460;
const TEX_H = 598;
const PAPER_POS = new THREE.Vector3(-3.9, 0, 0);
const PAPER_ROT = new THREE.Euler(-0.32, 0.38, 0.04);
const TILE_W = 1.7;
const TILE_H = 0.56;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
const span = (p: number, a: number, b: number) => smooth(clamp01((p - a) / (b - a)));

export type ScanPhase = { kind: "idle" } | { kind: "reading"; line: number; of: number } | { kind: "found" } | { kind: "linked" };

/** Draws the resume and records where each found skill sits on it (texture px). */
function paperTexture(p: Palette) {
  const spots: Record<string, { x: number; y: number; line: number }> = {};
  const tex = canvasTexture(TEX_W, TEX_H, (ctx) => {
    ctx.fillStyle = p.dark ? "#dfe3dc" : "#f8fafc";
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    let y = 56;
    ctx.fillStyle = "#141414";
    ctx.font = `400 34px ${p.fontDisplay}`;
    ctx.fillText(PERSON.name, 36, y);
    y += 26;
    ctx.fillStyle = "#4a5068";
    ctx.font = `400 14px ${p.fontText}`;
    ctx.fillText(PERSON.line, 36, y);
    y += 22;
    RESUME_LINES.forEach((line, n) => {
      if (line.kind === "head") {
        y += 22;
        ctx.fillStyle = "#4a5068";
        ctx.font = `500 13px ${p.fontText}`;
        ctx.fillText(line.text, 36, y);
        ctx.fillStyle = "rgba(20,20,20,.14)";
        ctx.fillRect(36, y + 8, TEX_W - 72, 1);
        y += 26;
        return;
      }
      ctx.font = `400 15px ${p.fontText}`;
      for (const s of line.skills ?? []) {
        const i = line.text.indexOf(s);
        const x = 36 + ctx.measureText(line.text.slice(0, i)).width;
        const w = ctx.measureText(s).width;
        spots[s] = { x: x + w / 2, y: y - 5, line: n };
      }
      ctx.fillStyle = "#141414";
      ctx.fillText(line.text, 36, y);
      y += 25;
    });
  });
  return { tex, spots };
}

function labelTexture(p: Palette, text: string, tone: "tile" | "role" | "ghost") {
  const W = 340;
  const H = 112;
  return canvasTexture(W, H, (ctx) => {
    roundRect(ctx, 1, 1, W - 2, H - 2, 22);
    if (tone === "tile") {
      // The hero's glass card face: frosted fill, bright rim, ink text.
      ctx.fillStyle = p.dark ? "rgba(31,39,37,.8)" : "rgba(255,255,255,.78)";
      ctx.fill();
      ctx.strokeStyle = p.dark ? "rgba(227,226,218,.22)" : "rgba(255,255,255,.95)";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (tone === "ghost") {
      ctx.setLineDash([8, 7]);
      ctx.strokeStyle = p.missing;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (tone === "role") {
      ctx.fillStyle = p.dark ? "#9fc7b8" : "#c3d7e5";
      ctx.fill();
    }
    ctx.fillStyle = tone === "ghost" ? p.missing : tone === "role" ? "#141414" : p.dark ? "#e3e2da" : "#141414";
    ctx.font = `${tone === "role" ? 400 : 500} ${tone === "role" ? 38 : 34}px ${tone === "role" ? p.fontDisplay : p.fontText}`;
    ctx.textBaseline = "middle";
    if (tone === "tile") {
      // The hero card's structure: a "proved" dot, then the label.
      const w = ctx.measureText(text).width;
      const x0 = (W - (w + 30)) / 2;
      ctx.beginPath();
      ctx.arc(x0 + 8, H / 2, 8, 0, Math.PI * 2);
      ctx.fillStyle = p.proved;
      ctx.fill();
      ctx.fillStyle = p.dark ? "#e3e2da" : "#141414";
      ctx.textAlign = "left";
      ctx.fillText(text, x0 + 30, H / 2 + 1);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(text, W / 2, H / 2 + 1);
    }
  });
}

type Layout = { slot: THREE.Vector3[]; role: THREE.Vector3; ghost: THREE.Vector3[]; out: THREE.Vector3; into: THREE.Vector3 };

// Wide: the skills settle in an arc mid-stage and the role sits to the right.
const WIDE: Layout = {
  slot: FOUND.map((_, i) => {
    const t = i / (FOUND.length - 1) - 0.5;
    return new THREE.Vector3(0.1 - Math.abs(t) * 0.9, -t * 3.5, 0.2);
  }),
  role: new THREE.Vector3(4.3, 0, 0.2),
  ghost: [new THREE.Vector3(2.6, 1.75, 0.2), new THREE.Vector3(2.6, -1.75, 0.2)],
  out: new THREE.Vector3(TILE_W / 2, 0, 0.35),
  into: new THREE.Vector3(-TILE_W * 0.67, 0, 0),
};

// Narrow (a phone): skills in two columns, the role below them, links running down.
const NARROW: Layout = {
  slot: [
    new THREE.Vector3(-0.98, 1.55, 0.2),
    new THREE.Vector3(0.98, 1.55, 0.2),
    new THREE.Vector3(-0.98, 0.85, 0.2),
    new THREE.Vector3(0.98, 0.85, 0.2),
    new THREE.Vector3(0, 0.15, 0.2),
  ],
  role: new THREE.Vector3(0, -1.55, 0.2),
  ghost: [new THREE.Vector3(-1.05, -0.6, 0.2), new THREE.Vector3(1.05, -0.6, 0.2)],
  out: new THREE.Vector3(0, -TILE_H / 2, 0.35),
  into: new THREE.Vector3(0, TILE_H * 0.65, 0),
};

type Props = {
  narrow?: boolean;
  palette: Palette;
  progress: React.RefObject<number>;
  role: RoleId;
  onPhase: (p: ScanPhase) => void;
  still: boolean;
  /** The skill under the pointer (or last tapped), null when none: the page names its resume line. */
  onHover?: (skill: string | null) => void;
};

function Scene({ palette, progress, role, onPhase, still, narrow = false, onHover }: Props) {
  const L = narrow ? NARROW : WIDE;
  const p = useRef(still ? 1 : 0);
  const world = useRef<THREE.Group>(null!);
  const paper = useRef<THREE.Group>(null!);
  const paperMat = useRef<THREE.MeshBasicMaterial>(null!);
  const beam = useRef<THREE.Group>(null!);
  const beamMat = useRef<THREE.MeshBasicMaterial>(null!);
  const glowMat = useRef<THREE.MeshBasicMaterial>(null!);
  const tiles = useRef<(THREE.Group | null)[]>([]);
  const threads = useRef<({ material: THREE.Material & { opacity: number } } | null)[]>([]);
  const links = useRef<({ material: THREE.Material & { opacity: number } } | null)[]>([]);
  const roleNode = useRef<THREE.Group>(null!);
  const ghosts = useRef<(THREE.Group | null)[]>([]);
  const ghostLinks = useRef<({ material: THREE.Material & { opacity: number } } | null)[]>([]);
  const lastPhase = useRef("");
  // Life at rest and under the pointer: the hovered tile, the role under the pointer, the pulses that
  // run along the links, the mark on the resume line a hovered tile came from, per-tile offsets, and
  // when the role last changed (-1: changed, time not read yet).
  const hovered = useRef<number | null>(null);
  const roleHot = useRef(false);
  const pulses = useRef<(THREE.Mesh | null)[]>([]);
  const lineMark = useRef<THREE.Mesh>(null!);
  const lineMarkMat = useRef<THREE.MeshBasicMaterial>(null!);
  const offsets = useRef(FOUND.map(() => ({ fwd: 0, lift: 0 })));
  const switched = useRef(0);

  const hover = (i: number | null) => {
    if (hovered.current === i) return;
    hovered.current = i;
    onHover?.(i === null ? null : FOUND[i]);
  };

  const { tex: paperTex, spots } = useMemo(() => paperTexture(palette), [palette]);
  const tileTex = useMemo(() => FOUND.map((s) => labelTexture(palette, s, "tile")), [palette]);
  const roleDef = ROLES.find((r) => r.id === role)!;
  const missing = roleDef.skills.filter((s) => !(FOUND as readonly string[]).includes(s));
  const roleTex = useMemo(() => labelTexture(palette, ROLES.find((r) => r.id === role)!.label, "role"), [palette, role]);
  const ghostTex = useMemo(
    () =>
      ROLES.find((r) => r.id === role)!
        .skills.filter((s) => !(FOUND as readonly string[]).includes(s))
        .map((s) => labelTexture(palette, s, "ghost")),
    [palette, role],
  );

  // Each skill's start point (on its resume line) and when the beam reaches it.
  const starts = useMemo(() => {
    const m = new THREE.Matrix4().compose(PAPER_POS, new THREE.Quaternion().setFromEuler(PAPER_ROT), new THREE.Vector3(1, 1, 1));
    return FOUND.map((s) => {
      const spot = spots[s];
      const local = new THREE.Vector3((spot.x / TEX_W - 0.5) * PW, (0.5 - spot.y / TEX_H) * PH, 0.03);
      const world = local.clone().applyMatrix4(m);
      const at = 0.05 + 0.3 * (spot.y / TEX_H);
      return { world, at, line: spot.line };
    });
  }, [spots]);
  const SLOT = L.slot;
  const ROLE_POS = L.role;
  const GHOST = L.ghost;
  // Where each link starts (beside its tile) and ends (at the role), for the pulses that run along it.
  const linkEnds = useMemo(() => FOUND.map((_, i) => [L.slot[i].clone().add(L.out), L.role.clone().add(L.into)] as const), [L]);

  useEffect(() => {
    if (still) p.current = 1;
  }, [still]);

  // A new role restarts the pulses from the tiles, so the new links read as drawn from them.
  useEffect(() => {
    switched.current = -1;
  }, [role]);

  useFrame((state, dt) => {
    // Fit the composition to the view. A narrow view (a phone) drops the sheet and shows the
    // finished constellation, scaled to fit.
    const cam = state.camera as THREE.PerspectiveCamera;
    const visW = 2 * cam.position.z * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect;
    const fit = Math.min(1, visW / (narrow ? 4.3 : 11.6));
    world.current.scale.setScalar(fit);
    paper.current.visible = !narrow;
    threads.current.forEach((t) => t && ((t as unknown as THREE.Object3D).visible = !narrow));

    // Scroll sets the target; the scene follows on a critically damped spring, so a slow scroll is
    // tracked closely and a fast flick is caught up in about half a second without skipping frames.
    if (still) p.current = 1;
    else easing.damp(p, "current", progress.current ?? 0, 0.28, dt);
    const v = p.current;
    const t = state.clock.elapsedTime;
    const linkOn = span(v, 0.76, 0.94);

    // 1. The beam sweeps the sheet top to bottom.
    const sweep = span(v, 0.04, 0.38);
    const beamOn = v > 0.03 && v < 0.42 ? 1 : 0;
    beam.current.position.y = (0.5 - sweep) * PH;
    easing.damp(beamMat.current, "opacity", beamOn * 0.95, 0.08, dt);
    easing.damp(glowMat.current, "opacity", beamOn * 0.28, 0.08, dt);

    // 2. Each skill lifts off its line as the beam passes, arcs forward and lands in the constellation.
    starts.forEach((s, i) => {
      const g = tiles.current[i];
      if (!g) return;
      const u = span(v, s.at, s.at + 0.24);
      const born = clamp01((v - s.at + 0.02) / 0.04);
      const end = SLOT[i];
      const lift = new THREE.Vector3().lerpVectors(s.world, end, 0.5).add(new THREE.Vector3(0, 0.4, 1.6));
      // Quadratic bezier: start, raised midpoint, slot.
      const a = new THREE.Vector3().lerpVectors(s.world, lift, u);
      const b = new THREE.Vector3().lerpVectors(lift, end, u);
      g.position.lerpVectors(a, b, u);
      // Landed tiles float a little, out of step; the role's skills step forward; a hovered tile lifts.
      const o = offsets.current[i];
      const wanted = (roleDef.skills as readonly string[]).includes(FOUND[i]) ? 1 : 0;
      easing.damp(o, "fwd", linkOn > 0.5 ? wanted * 0.35 : 0, 0.2, dt);
      easing.damp(o, "lift", hovered.current === i ? 0.15 : 0, 0.12, dt);
      g.position.z += o.fwd + o.lift;
      if (!still) g.position.y += Math.sin(t * 1.1 + i * 1.7) * 0.02 * u;
      const sc = (0.35 + 0.65 * u) * born;
      g.scale.setScalar(Math.max(sc, 0.0001));
      g.rotation.set(PAPER_ROT.x * (1 - u), PAPER_ROT.y * (1 - u), 0);
      const th = threads.current[i];
      if (th) {
        // A hovered tile's thread back to its resume line lights up.
        const base = span(v, s.at + 0.2, s.at + 0.3) * (0.45 - 0.25 * span(v, 0.72, 0.9));
        th.material.opacity = hovered.current === i ? Math.max(base, 0.9) : base;
      }
    });

    // The resume line the hovered tile came from is marked on the sheet.
    const hi = hovered.current;
    if (hi !== null) lineMark.current.position.y = (0.5 - spots[FOUND[hi]].y / TEX_H) * PH;
    easing.damp(lineMarkMat.current, "opacity", hi !== null && !narrow ? 0.3 * paperMat.current.opacity : 0, 0.1, dt);

    // 3. The sheet steps back once its skills are out; it stays as the source.
    const back = span(v, 0.52, 0.72);
    paper.current.position.set(PAPER_POS.x - back * 0.5, PAPER_POS.y, PAPER_POS.z - back * 1.2);
    // A hovered tile brings its sheet back to full strength, so the marked line reads.
    easing.damp(paperMat.current, "opacity", 1 - back * 0.55 * (hovered.current !== null ? 0.15 : 1), 0.15, dt);

    // 4. The role arrives and links to the skills it asks for; missing ones show as dashed ghosts.
    const arrive = span(v, 0.66, 0.8);
    // 5. Proof flows: once linked, a pulse runs from each of the role's skills to the role, staggered,
    // and the role brightens a little as each one lands. The role under the pointer thickens its links.
    if (switched.current === -1) switched.current = t;
    const since = t - switched.current;
    let landing = 0;
    FOUND.forEach((s, i) => {
      const l = links.current[i];
      if (!l) return;
      const wanted = (roleDef.skills as readonly string[]).includes(s) ? 1 : 0;
      easing.damp(l.material, "opacity", wanted * linkOn, 0.15, dt);
      (l.material as unknown as { linewidth: number }).linewidth = roleHot.current ? 2.6 : 1.6;
      const dot = pulses.current[i];
      if (!dot) return;
      dot.visible = !still && wanted === 1 && linkOn > 0.6;
      if (!dot.visible) return;
      const f = (since / 2.4 + i * 0.19) % 1;
      dot.position.lerpVectors(linkEnds[i][0], linkEnds[i][1], smooth(f));
      (dot.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * f) * linkOn;
      landing = Math.max(landing, 1 - Math.min(1, Math.abs(f - 0.96) / 0.08));
    });
    roleNode.current.scale.setScalar(Math.max(arrive * (1 + 0.035 * landing), 0.0001));
    ghosts.current.forEach((g, i) => {
      if (!g) return;
      easing.damp3(g.scale, [linkOn, linkOn, linkOn].map((n) => Math.max(n, 0.0001)) as [number, number, number], 0.15, dt);
      const l = ghostLinks.current[i];
      if (!l) return;
      // The missing skills' links beat faintly and their dashes crawl toward the role.
      const beat = still ? 0.9 : roleHot.current ? 1 : 0.65 + 0.25 * Math.sin(t * 2.2 + i * 1.4);
      easing.damp(l.material, "opacity", linkOn * beat, 0.15, dt);
      if (!still) (l.material as unknown as { dashOffset: number }).dashOffset -= dt * 0.12;
    });

    // Tell the page what is happening, in words (only when it changes).
    let phase: ScanPhase = { kind: "idle" };
    if (v > 0.03 && v < 0.4) {
      const line = Math.min(RESUME_LINES.length, Math.max(1, Math.round(sweep * RESUME_LINES.length)));
      phase = { kind: "reading", line, of: RESUME_LINES.length };
    } else if (v >= 0.4 && v < 0.78) phase = { kind: "found" };
    else if (v >= 0.78) phase = { kind: "linked" };
    const key = JSON.stringify(phase);
    if (key !== lastPhase.current) {
      lastPhase.current = key;
      onPhase(phase);
    }
  });

  const lineColor = palette.dark ? "#9fc7b8" : "#c3d7e5";

  return (
    <group ref={world}>
      <group ref={paper} position={PAPER_POS} rotation={PAPER_ROT}>
        <mesh>
          <planeGeometry args={[PW, PH]} />
          <meshBasicMaterial ref={paperMat} map={paperTex} transparent toneMapped={false} />
        </mesh>
        <group ref={beam}>
          <mesh position={[0, 0, 0.02]}>
            <planeGeometry args={[PW * 1.08, 0.035]} />
            <meshBasicMaterial ref={beamMat} color={lineColor} transparent opacity={0} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.09, 0.015]}>
            <planeGeometry args={[PW * 1.08, 0.22]} />
            <meshBasicMaterial ref={glowMat} color={lineColor} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
        {/* The hovered tile's resume line, marked in the "proved" teal (the sheet is paper in both themes). */}
        <mesh ref={lineMark} position={[0, 0, 0.012]}>
          <planeGeometry args={[(PW * (TEX_W - 60)) / TEX_W, (PH * 24) / TEX_H]} />
          <meshBasicMaterial ref={lineMarkMat} color="#0f5257" transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>

      {FOUND.map((s, i) => (
        <group key={s} ref={(el) => { tiles.current[i] = el; }} scale={0.0001}>
          <RoundedBox
            args={[TILE_W, TILE_H, 0.05]}
            radius={0.08}
            smoothness={4}
            onPointerOver={(e) => {
              e.stopPropagation();
              hover(i);
            }}
            onPointerOut={() => hovered.current === i && hover(null)}
            onClick={(e) => {
              // A tap on a phone names the tile's line too (there is no hover there).
              e.stopPropagation();
              hover(i);
            }}
          >
            <meshPhysicalMaterial
              transmission={1}
              thickness={0.35}
              roughness={0.18}
              ior={1.35}
              color={palette.dark ? "#9fc7b8" : "#ffffff"}
              clearcoat={1}
              clearcoatRoughness={0.2}
            />
          </RoundedBox>
          <mesh position={[0, 0, 0.042]}>
            <planeGeometry args={[TILE_W, TILE_H]} />
            <meshBasicMaterial map={tileTex[i]} transparent toneMapped={false} />
          </mesh>
        </group>
      ))}

      {starts.map((s, i) => (
        <Line
          key={`t${i}`}
          ref={(el) => { threads.current[i] = el as unknown as { material: THREE.Material & { opacity: number } }; }}
          points={[s.world, SLOT[i]]}
          color={lineColor}
          lineWidth={1}
          dashed
          dashSize={0.06}
          gapSize={0.06}
          transparent
          opacity={0}
        />
      ))}

      <group
        ref={roleNode}
        position={ROLE_POS}
        scale={0.0001}
        onPointerOver={(e) => {
          e.stopPropagation();
          roleHot.current = true;
        }}
        onPointerOut={() => (roleHot.current = false)}
      >
        <RoundedBox args={[TILE_W * 1.35, TILE_H * 1.3, 0.1]} radius={0.12} smoothness={3}>
          <meshStandardMaterial color={palette.dark ? "#9fc7b8" : "#c3d7e5"} roughness={0.4} />
        </RoundedBox>
        <mesh position={[0, 0, 0.052]}>
          <planeGeometry args={[TILE_W * 1.35, TILE_H * 1.3]} />
          <meshBasicMaterial map={roleTex} transparent toneMapped={false} />
        </mesh>
      </group>

      {FOUND.map((s, i) => (
        <Line
          key={`l${s}`}
          ref={(el) => { links.current[i] = el as unknown as { material: THREE.Material & { opacity: number } }; }}
          points={[SLOT[i].clone().add(L.out), ROLE_POS.clone().add(L.into)]}
          color={lineColor}
          lineWidth={1.6}
          transparent
          opacity={0}
        />
      ))}

      {FOUND.map((s, i) => (
        <mesh key={`p${s}`} ref={(el) => { pulses.current[i] = el; }} visible={false}>
          <circleGeometry args={[0.045, 20]} />
          <meshBasicMaterial color={lineColor} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}

      {missing.map((s, i) => (
        <group key={`${role}-${s}`}>
          <group ref={(el) => { ghosts.current[i] = el; }} position={GHOST[i]} scale={0.0001}>
            <mesh>
              <planeGeometry args={[TILE_W, TILE_H]} />
              <meshBasicMaterial map={ghostTex[i]} transparent toneMapped={false} />
            </mesh>
          </group>
          <Line
            ref={(el) => { ghostLinks.current[i] = el as unknown as { material: THREE.Material & { opacity: number } }; }}
            points={[GHOST[i].clone().add(narrow ? new THREE.Vector3(0, -TILE_H / 2, 0) : new THREE.Vector3(TILE_W / 2, 0, 0)), ROLE_POS.clone().add(L.into)]}
            color={palette.missing}
            lineWidth={1.2}
            dashed
            dashSize={0.08}
            gapSize={0.07}
            transparent
            opacity={0}
          />
        </group>
      ))}
    </group>
  );
}

export function ScanScene(props: Props) {
  const { size } = useThree();
  const narrow = size.width < 700;
  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 0, narrow ? 8 : 9.6]} fov={30} />
      {/* The section's own ground, so the glass tiles have something to refract. */}
      <color attach="background" args={[props.palette.invBg]} />
      <Studio dark />
      <Scene {...props} narrow={narrow} />
    </>
  );
}
