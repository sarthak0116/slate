"use client";

import { Environment, Lightformer } from "@react-three/drei";

/** A soft studio built from light panels: no HDR download, so glass and paper light the same
 *  way offline. `dark` dims the panels for the dark theme. */
export function Studio({ dark }: { dark: boolean }) {
  // The environment stays bright in dark mode too: it is what lights the glass edges.
  const k = dark ? 0.85 : 1;
  return (
    <>
      <ambientLight intensity={dark ? 0.35 : 0.65} />
      <directionalLight position={[3, 5, 6]} intensity={dark ? 1.1 : 1.6} />
      <directionalLight position={[-4, -2, 3]} intensity={0.35 * k} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={3 * k} position={[0, 3, 4]} scale={[10, 2, 1]} />
        <Lightformer form="rect" intensity={1.6 * k} position={[-5, 0, 2]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={1.2 * k} position={[5, -1, 2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer form="ring" intensity={2 * k} position={[0, 0, -6]} scale={6} />
        {/* Thin bright strips above and below: the crisp rim highlights liquid glass shows on its edges. */}
        <Lightformer form="rect" intensity={6 * k} position={[0, 5, 1]} rotation-x={Math.PI / 2} scale={[12, 0.4, 1]} />
        <Lightformer form="rect" intensity={2.5 * k} position={[0, -5, 1]} rotation-x={-Math.PI / 2} scale={[12, 0.3, 1]} />
      </Environment>
    </>
  );
}
