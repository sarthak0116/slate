"use client";

import { useEffect, useRef } from "react";
import { LIGHT_GLSL, newLight, pageLight, rgb, UNIFORMS } from "./gl/light";

const VERTEX = "attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";
const FRAGMENT = `precision highp float;
uniform float dpr;
${LIGHT_GLSL}
void main() {
  vec3 col = light(gl_FragCoord.xy / dpr);
  gl_FragColor = vec4(col + (hash(gl_FragCoord.xy) - .5) / 160., 1.); // a grain of noise, so the glow never bands
}`;

const READING = 0.4; // the light's strength behind the sections people read

function program(gl: WebGLRenderingContext) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** The light under the glass (gl/light.ts). `page` is the fixed one behind the whole page: full behind the hero,
 *  quiet once the reading starts. Without it, the light fills the box it sits in. Without WebGL the ground stays plain. */
export function LightField({ page = false, paused = false, strength = 1 }: { page?: boolean; paused?: boolean; strength?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stopped = useRef(paused);
  useEffect(() => {
    stopped.current = paused;
  }, [paused]);

  useEffect(() => {
    const el = canvas.current!;
    const l = page ? pageLight : newLight();
    const gl = el.getContext("webgl", { antialias: false, alpha: false });
    const prog = gl && program(gl);
    if (!gl || !prog) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries([...UNIFORMS, "dpr", "beat"].map((n) => [n, gl.getUniformLocation(prog, n)]));

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dpr = Math.min(1.5, window.devicePixelRatio);
    const pointer = { x: 0, y: 0, last: -1e9 };
    let raf = 0;
    let before = 0;
    let visible = true;
    let heroFill = 0.62;
    let stir = 0; // what the visitor stirs up, by scrolling or speaking (0-1)
    let scrolledTo = window.scrollY;

    const draw = () => {
      if (page) {
        // Full behind the hero, quiet by the time the next section is in view.
        const gone = Math.min(1, window.scrollY / (l.h * 0.8));
        l.strength = strength * Math.min(1, 1 + (READING - 1) * gone + stir * 0.45); // never past the hero's, where the words were checked
        l.fill = heroFill + (0.62 - heroFill) * gone + stir * 0.12;
      }
      gl.uniform1f(u.dpr, dpr);
      gl.uniform2f(u.size, l.w, l.h);
      gl.uniform2f(u.pointer, l.x, l.y);
      gl.uniform3f(u.beat, l.beat.x, l.beat.y, l.beat.age);
      for (const n of ["t", "fill", "strength"] as const) gl.uniform1f(u[n], l[n]);
      for (const n of ["base", "rim", "core", "lit", "ink"] as const) gl.uniform3f(u[n], ...l[n]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      el.dataset.on = "";
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - (before || now)) / 1000);
      before = now;
      if (!stopped.current) {
        const speed = dt ? Math.abs(window.scrollY - scrolledTo) / dt / 3500 : 0;
        scrolledTo = window.scrollY;
        const to = Math.min(1, Math.max(speed, l.voice));
        stir += (to - stir) * (1 - Math.exp(-dt * (to > stir ? 7 : 1.8)));
        l.t += dt * (1 + stir * 2.5);
        l.beat.age += dt;
        // It follows the pointer softly. With none (a phone, or an idle mouse) it goes to the card at work, or wanders.
        const idle = now - pointer.last > 2500;
        const x = idle ? (l.focus?.x ?? l.w * (0.5 + 0.34 * Math.cos(l.t * 0.32))) : pointer.x;
        const y = idle ? (l.focus?.y ?? l.h * (0.45 + 0.26 * Math.sin(l.t * 0.47))) : pointer.y;
        const k = 1 - Math.exp(-dt * (idle ? 1.2 : 5));
        l.x += (x - l.x) * k;
        l.y += (y - l.y) * k;
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      before = 0;
      if (visible && !reduced.matches) raf = requestAnimationFrame(tick);
      else draw(); // reduced motion: one still picture
    };
    const measure = () => {
      l.w = el.clientWidth;
      l.h = el.clientHeight;
      el.width = Math.round(l.w * dpr);
      el.height = Math.round(l.h * dpr);
      gl.viewport(0, 0, el.width, el.height);
      if (!l.x) [l.x, l.y] = [l.w * 0.7, l.h * 0.45];
      const stage = page && document.querySelector(".hero__stage");
      if (stage) heroFill = Math.min(0.66, Math.max(0.3, 1 - (stage.getBoundingClientRect().top + window.scrollY) / l.h));
      draw();
    };
    const colours = () => {
      const css = getComputedStyle(el);
      for (const n of ["base", "rim", "core", "lit", "ink"] as const) l[n] = rgb(css.getPropertyValue(`--glow-${n}`));
      draw();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      pointer.x = e.clientX - r.left;
      pointer.y = r.bottom - e.clientY;
      pointer.last = performance.now();
    };
    const scrolled = () => reduced.matches && draw();

    colours();
    measure();
    run();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      run();
    });
    io.observe(el);
    const mo = new MutationObserver(colours);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    reduced.addEventListener("change", run);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      reduced.removeEventListener("change", run);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", scrolled);
    };
  }, [page, strength]);

  return <canvas ref={canvas} className={page ? "light-field light-field--page" : "light-field"} aria-hidden="true" />;
}
