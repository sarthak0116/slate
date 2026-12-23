"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";

const PLACES = [
  { href: "/app", label: "Home" },
  { href: "/app/resume", label: "Resume" },
  { href: "/app/roles", label: "Roles" },
  { href: "/app/drafts", label: "Drafts" },
  { href: "/app/interview", label: "Interview" },
] as const;

/** The five places, on the rail; on a phone, on the ledge at the bottom. A drawn line under the current one runs along
 *  to the next. */
export function Places() {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  const line = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const put = (run: boolean) => {
      const here = nav.current?.querySelector<HTMLElement>("[aria-current=page] span");
      const mark = line.current!;
      if (!here) return void gsap.set(mark, { opacity: 0 });
      const to = { x: here.offsetLeft - 4, width: here.offsetWidth + 8, opacity: 1 };
      if (!run || lessMotion() || !mark.clientWidth || gsap.getProperty(mark, "opacity") === 0) return void gsap.set(mark, to);
      const at = Number(gsap.getProperty(mark, "x"));
      const far = Math.abs(to.x - at);
      // It stretches over the way there, then draws itself together under the new word.
      gsap
        .timeline({ defaults: { overwrite: "auto" } })
        .to(mark, { x: Math.min(at, to.x), width: far + (to.x > at ? to.width : mark.clientWidth), duration: 0.24, ease: "power2.in" })
        .to(mark, { ...to, duration: 0.42, ease: "elastic.out(1, 0.7)" });
    };
    put(true);
    const again = () => put(false);
    addEventListener("resize", again);
    void document.fonts.ready.then(again);
    return () => removeEventListener("resize", again);
  }, [pathname]);

  return (
    <nav className="places" aria-label="Places" ref={nav}>
      {PLACES.map((p) => (
        <Link key={p.href} href={p.href} aria-current={pathname === p.href ? "page" : undefined}>
          <span>{p.label}</span>
        </Link>
      ))}
      <svg className="places__line" ref={line} viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M2 6C18 9 30 3 48 4s34 5 50 2" /></svg>
    </nav>
  );
}
