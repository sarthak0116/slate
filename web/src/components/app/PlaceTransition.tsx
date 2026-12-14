"use client";

import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

/** Moving between places: the old one fades out quickly, the new one rises in (CSS in theme.css). */
export function PlaceTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} enter="place-in" exit="place-out" default="none">
      {children}
    </ViewTransition>
  );
}
