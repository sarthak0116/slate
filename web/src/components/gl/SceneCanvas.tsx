"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import type * as THREE from "three";

/** Glass quality a scene should render at: 2 full, 1 reduced (fewer samples, no blur). */
const Quality = createContext(2);
export const useQuality = () => useContext(Quality);

/** `?gl=off` shows every scene as its still; `?gl=hero|scan|lens` runs only that canvas.
 *  A one-minute way to find which scene misbehaves in a particular browser. */
function useGlParam() {
  return useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("gl") ?? "",
    () => "",
  );
}

type Still = { name: "hero" | "scan" | "lens"; width: number; height: number; /** The media query under which the scene has its own narrow framing. */ narrow?: string };
type State = "loading" | "live" | "failed";

function StillPicture({ still }: { still: Still }) {
  // The hero stands on the page's light, so its stills are clear round the scene; the others fill their own ground.
  const type = still.name === "hero" ? "webp" : "jpg";
  return (
    <span className="scene-still" aria-hidden="true">
      {(["light", "dark"] as const).map((t) => (
        <picture key={t} className={`scene-still--${t}`}>
          {/* A phone gets the scene in its own narrow framing when one exists. */}
          {still.narrow && <source media={still.narrow} srcSet={`/still-${still.name}-${t}-narrow.${type}`} />}
          <img
            src={`/still-${still.name}-${t}.${type}`}
            alt=""
            width={still.width}
            height={still.height}
            // The hero's still is the first picture in either theme, and the theme is only known in the
            // browser, so both hero stills load at once (about 50 KB each); the rest wait until near.
            loading={still.name === "hero" ? "eager" : "lazy"}
            fetchPriority={still.name === "hero" ? "high" : "auto"}
          />
        </picture>
      ))}
    </span>
  );
}

/** The quality ladder when frames stay slow: pixel density first (changed in R3F's own store, so
 *  React re-renders nothing), then glass quality, then the still image. It starts watching only
 *  after the scene has run for 4 s (shader compiles and load jank are not a slow device), steps
 *  down only on a sustained average under 30 fps, and never gives up on flip-flops alone. */
function Ladder({ quality, lower, fail }: { quality: number; lower: () => void; fail: () => void }) {
  const setDpr = useThree((st) => st.setDpr);
  const dpr = useRef(1.5);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setArmed(true), 4000);
    return () => window.clearTimeout(t);
  }, []);
  if (!armed) return null;
  return (
    <PerformanceMonitor
      ms={500}
      iterations={8}
      bounds={() => [30, 50]}
      flipflops={Infinity}
      onDecline={() => {
        if (dpr.current > 1) {
          dpr.current = 1;
          setDpr(1);
        } else if (quality > 1) lower();
        else fail();
      }}
      onIncline={() => {
        if (dpr.current < 1.5) {
          dpr.current = 1.5;
          setDpr(1.5);
        }
      }}
    />
  );
}

/** Compiles every shader and uploads every texture while the scene is still off screen, a little at a time, so
 *  its first frame on screen does not stall the page (a glass shader takes 50-200ms to compile on the spot). */
function Warm() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let live = true;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
    idle(() => {
      if (!live) return;
      scene.traverse((o) => {
        const m = (o as { material?: { [k: string]: unknown } }).material;
        for (const mat of Array.isArray(m) ? m : m ? [m] : [])
          for (const v of Object.values(mat)) if (v && (v as { isTexture?: boolean }).isTexture) gl.initTexture(v as THREE.Texture);
      });
      void gl.compileAsync(scene, camera);
    });
    return () => {
      live = false;
    };
  }, [gl, scene, camera]);
  return null;
}

/** Watches the first frames: once they draw with every shader program runnable the scene is live;
 *  a program a strict GPU rejected means the still stays instead. */
function Health({ onState }: { onState: (s: State) => void }) {
  const { gl } = useThree();
  const frames = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    if (done.current || ++frames.current < 4) return;
    done.current = true;
    const programs = (gl.info as unknown as { programs?: { diagnostics?: { runnable: boolean } }[] }).programs ?? [];
    onState(programs.some((p) => p.diagnostics && !p.diagnostics.runnable) ? "failed" : "live");
  });
  return null;
}

/** One scene, one canvas, inside its own stage. It renders only while the stage is near the
 *  viewport, so three scenes never draw at once, and shows a still until it has drawn (or for good,
 *  when WebGL is missing or a shader fails). */
export function SceneCanvas({
  label,
  still,
  product,
  onLive,
  bleed,
  children,
}: {
  label: string;
  still: Still;
  product?: boolean;
  onLive?: () => void;
  /** How far the canvas reaches past the stage on each side, as a share of it, so nothing is cut at the stage's edge. */
  bleed?: { x: number; y: number };
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [shown, setShown] = useState(true);
  const [state, setState] = useState<State>("loading");
  const [quality, setQuality] = useState(2);
  const gl = useGlParam();
  const allowed = gl === "" || gl === still.name;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "100% 0px" }); // a screen ahead, so it is drawing before it shows
    io.observe(el);
    // A hidden tab draws nothing.
    const vis = () => setShown(!document.hidden);
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return (
    <div ref={box} className="stage3d" data-scene-state={state} data-product={product ? "" : undefined} role="img" aria-label={label}>
      <StillPicture still={still} />
      {state !== "failed" && allowed && children && (
        <Canvas
          frameloop={near && shown ? "always" : "never"}
          flat
          dpr={1.5}
          // The stage may be tilted by the page while it scrolls in: measure its layout size, not its picture on screen.
          resize={{ offsetSize: true }}
          style={bleed && { position: "absolute", inset: `${-bleed.y * 100}% ${-bleed.x * 100}%`, width: "auto", height: "auto" }}
          gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
          camera={{ position: [0, 0, 8], fov: 30 }}
          fallback={null}
          onCreated={({ gl }) => {
            if (!gl.getContext()) setState("failed");
          }}
        >
          {/* Drops density when frames run long, raises it back when there is headroom. */}
          <Ladder quality={quality} lower={() => setQuality(1)} fail={() => setState("failed")} />
          <Quality.Provider value={quality}>{children}</Quality.Provider>
          <Warm />
          <Health
            onState={(s) => {
              setState(s);
              if (s === "live") onLive?.();
            }}
          />
        </Canvas>
      )}
    </div>
  );
}
