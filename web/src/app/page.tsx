import Link from "next/link";
import { ViewTransition } from "react";
import { Nav } from "@/components/Nav";
import { Stage } from "@/components/Stage";
import { FitDemo } from "@/components/FitDemo";
import { Tilt } from "@/components/Tilt";

const STEPS = [
  { title: "Upload your resume", body: "A PDF or pasted text. Slate shows every skill it found and the line it came from. Fix anything it got wrong." },
  { title: "See how you fit", body: "Paste a job description or browse roles. You get matched and missing skills, and one plain sentence on why." },
  { title: "Draft the application", body: "Slate tailors your resume and a cover note. Any claim your resume can't back up is flagged before you see it." },
  { title: "Approve it yourself", body: "Nothing leaves Slate until you approve that exact version. Edit it and the approval resets." },
  { title: "Practise the interview", body: "Answer by typing or speaking. Slate asks follow-ups, scores each answer, and remembers what to revisit next time." },
];

const PROMISES = [
  { claim: "Add a skill you never listed", body: "Drafts are checked line by line against your resume. Anything you add yourself is labelled as yours." },
  { claim: "Send anything without you", body: "Approval happens on the server, for one exact version. There is no auto-apply." },
  { claim: "Upload your interview audio", body: "Pace, pauses and filler words are measured in your browser. Only the numbers are sent." },
];

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <section className="hero wrap">
          <h1>Your resume, read closely.</h1>
          <p className="hero-lede">
            Slate finds what your resume proves, shows how you fit each role, drafts
            applications that claim only what you can back up, and runs mock
            interviews until you&apos;re ready for placements.
          </p>
          <div className="hero-actions">
            <ViewTransition name="entry" share="morph" default="none">
              <Link href="/signin" className="btn btn-ink">Use Slate</Link>
            </ViewTransition>
            <a href="#how" className="btn btn-ghost">See how it works</a>
          </div>
          <Stage />
        </section>

        <section id="fit" className="section wrap">
          <div className="section-head">
            <h2>Know where you stand before you apply.</h2>
            <p>Switch roles to see how one resume compares. The score and the sentence come from the same skill list, so they always agree.</p>
          </div>
          <FitDemo />
        </section>

        <section id="how" className="section wrap">
          <div className="section-head">
            <h2>From resume to interview, in order.</h2>
          </div>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="step">
                <span className="step-n">{i + 1}</span>
                <h3><span>{s.title}</span></h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="promise" className="section wrap">
          <div className="section-head">
            <h2>What Slate won&apos;t do.</h2>
            <p>Recruiters check claims. Slate checks them first.</p>
          </div>
          <div className="promises">
            {PROMISES.map((p) => (
              <Tilt key={p.claim} className="promise">
                <strong><s>{p.claim}</s></strong>
                <p>{p.body}</p>
              </Tilt>
            ))}
          </div>
        </section>

        <section className="closing wrap">
          <h2>Start with the resume you already have.</h2>
          <Link href="/signin" className="btn btn-ink">Use Slate</Link>
        </section>
      </main>
      <footer className="wrap footer">
        <span>Slate, placement prep for students.</span>
        <span>Sample data shown on this page.</span>
      </footer>
    </>
  );
}
