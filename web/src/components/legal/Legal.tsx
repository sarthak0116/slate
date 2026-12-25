import type { ReactNode } from "react";
import Link from "next/link";
import { ChalkMark } from "../Chalk";
import { ThemeSwitch } from "../ThemeSwitch";
import "@/app/app.css";
import "./legal.css";

export type Part = { id: string; title: string; body: ReactNode };

/** The address people write to about their data. It is set when the site is built, so it is not in the code. */
export function Contact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  return email ? <a href={`mailto:${email}`}>{email}</a> : <strong>[contact email not set]</strong>;
}

/** The privacy notice and the terms: a short version first, then each part under its own heading. */
export function Legal({ title, updated, short, parts }: { title: string; updated: string; short: string[]; parts: Part[] }) {
  return (
    <div className="sl legal">
      <header className="rail" data-solo="">
        <div className="rail__row">
          <a className="skip-link" href="#place">Skip to content</a>
          <Link className="nav__logo rail__name" translate="no" href="/"><ChalkMark /><span>Slate</span></Link>
          <div className="rail__end"><ThemeSwitch /></div>
        </div>
      </header>
      <main id="place" tabIndex={-1} className="sl-main">
        <div className="legal__in">
          <div className="legal__top">
            <h1>{title}</h1>
            <p className="legal__date">Last updated {updated}</p>
            <ul>{short.map((line) => <li key={line}>{line}</li>)}</ul>
          </div>
          <nav className="legal__nav" aria-label="On this page">
            <ul>{parts.map((p) => <li key={p.id}><a href={`#${p.id}`}>{p.title}</a></li>)}</ul>
          </nav>
          <article className="legal__text">
            {parts.map((p) => (
              <section key={p.id} id={p.id} aria-labelledby={`${p.id}-h`}>
                <h2 id={`${p.id}-h`}>{p.title}</h2>
                {p.body}
              </section>
            ))}
          </article>
        </div>
      </main>
      <footer className="legal__foot">
        <p>© 2026 Slate</p>
        <nav aria-label="Footer"><Link href="/">Home</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav>
      </footer>
    </div>
  );
}
