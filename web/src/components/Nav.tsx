import Link from "next/link";

export function Nav() {
  return (
    <header className="nav">
      <div className="wrap nav-inner">
        <Link href="/" className="wordmark" aria-label="Slate home">
          <span className="wordmark-tile" aria-hidden="true" />
          Slate
        </Link>
        <nav className="nav-links" aria-label="Sections">
          <a href="#fit">Try it</a>
          <a href="#how">How it works</a>
          <a href="#promise">What it won&apos;t do</a>
        </nav>
        <Link href="/signin" className="btn btn-ink nav-cta">Use Slate</Link>
      </div>
    </header>
  );
}
