"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Camera = {
  state: "off" | "asking" | "on" | "denied" | "none";
  stream: MediaStream | null;
  start: () => Promise<void>;
  stop: () => void;
};

/** The person's own camera, shown back to them. Its picture goes to a <video> on this page and nowhere else. */
export function useCamera(): Camera {
  const [state, setState] = useState<Camera["state"]>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const held = useRef<MediaStream | null>(null);
  const attempt = useRef(0); // a permission answered after the person moved on is dropped

  const release = useCallback(() => {
    attempt.current += 1;
    held.current?.getTracks().forEach((t) => t.stop());
    held.current = null;
  }, []);
  useEffect(() => release, [release]);

  const stop = useCallback(() => {
    release();
    setStream(null);
    setState("off");
  }, [release]);

  const start = useCallback(async () => {
    release();
    const mine = attempt.current;
    if (!navigator.mediaDevices?.getUserMedia) return setState("none");
    setState("asking");
    try {
      const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      if (mine !== attempt.current) return got.getTracks().forEach((t) => t.stop());
      got.getVideoTracks()[0].addEventListener("ended", stop); // unplugged, or taken back in the address bar
      held.current = got;
      setStream(got);
      setState("on");
    } catch (e) {
      if (mine === attempt.current) setState((e as DOMException).name === "NotFoundError" ? "none" : "denied");
    }
  }, [release, stop]);

  return { state, stream, start, stop };
}
