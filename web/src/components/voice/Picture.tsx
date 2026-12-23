"use client";

import { useEffect, useRef } from "react";

/** What the person's own camera sees, the way a mirror shows it. */
export function Picture({ stream }: { stream: MediaStream }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    video.current!.srcObject = stream;
  }, [stream]);
  return <video ref={video} autoPlay muted playsInline aria-label="Your camera" />;
}
