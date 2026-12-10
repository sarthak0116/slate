import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Home" };

/** Home on a first visit: no agent exists yet, so only the outline of the paper, waiting for a resume. */
export default function Home() {
  return (
    <div className="home">
      <div className="home__cols">
        <section className="sheet-outline home__first" aria-labelledby="first-h">
          <p className="status">
            <i className="dot dot--wait" aria-hidden="true" />
            Waiting for you
          </p>
          <h1 id="first-h" className="t-h3">Start with your resume</h1>
          <p className="muted">Upload a PDF or paste the text. Slate reads it and ties each skill to the line it came from.</p>
          <Link className="btn btn--primary" href="/app/resume">
            Open Resume
          </Link>
        </section>
      </div>
      <p className="home__note">
        The other agents start once Slate has read your resume: matching, claim checks, mock interviews and the roadmap.
      </p>
    </div>
  );
}
