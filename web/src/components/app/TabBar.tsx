"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PLACES = [
  { href: "/app", label: "Home" },
  { href: "/app/resume", label: "Resume" },
  { href: "/app/roles", label: "Roles" },
  { href: "/app/drafts", label: "Drafts" },
  { href: "/app/interview", label: "Interview" },
] as const;

/** The five places: index tabs on the desk's top edge, or the bottom tab bar on a phone. */
export function TabBar() {
  const pathname = usePathname();
  return (
    <nav className="tabs" aria-label="Places">
      <div className="wrap tabs__in">
        {PLACES.map((p) => (
          <Link key={p.href} className="tabs__tab" href={p.href} aria-current={pathname === p.href ? "page" : undefined}>
            {p.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
