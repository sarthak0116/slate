import { Nav } from "@/components/Nav";
import { Hero } from "@/components/Hero";
import { FitWindow } from "@/components/FitWindow";
import { ScanSection } from "@/components/ScanSection";
import { LensSection } from "@/components/LensSection";
import { LeanCards } from "@/components/LeanCards";
import { Closing } from "@/components/Closing";

const FAQ = [
  {
    q: "Is Slate only for Indian students?",
    a: "No. It is built around campus placements in India, but anyone with a resume can upload it and compare it with a job.",
  },
  {
    q: "Can Slate write experience I don’t have?",
    a: "No. Every draft is checked against your resume, and a claim it cannot back blocks approval until you fix it.",
  },
  {
    q: "Which jobs can I compare against?",
    a: "Any job description you paste in, plus a few example roles. Live job listings come later.",
  },
  {
    q: "Does the app record my mock interview?",
    a: "No audio leaves your browser. Slate measures pace, pauses and filler words on your device and sends only those numbers.",
  },
  {
    q: "Can I use the app today?",
    a: "Not yet. Accounts are being connected now, and the sign-in screen says so until they work.",
  },
];

export default function Home() {
  return (
    <>
      <Nav />
      <main id="top">
        <Hero />

        <section className="section" id="fit" aria-labelledby="fit-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="fit-h">Compare your resume with any role</h2>
              <p>Pick a role. Slate compares the skills it asks for with the ones your resume proves and names what is missing.</p>
            </div>
            <FitWindow />
          </div>
        </section>

        <ScanSection />

        <LensSection />


        <section className="section ground-surface" id="promises" aria-labelledby="promises-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="promises-h">Three things the app will not do</h2>
              <p>Recruiters check what you claim. Slate checks it first, and leaves the sending to you.</p>
            </div>
            <LeanCards />
          </div>
        </section>

        <section className="section" id="questions" aria-labelledby="questions-h">
          {/* The heading holds the left five columns, the answers the right seven: the lens section's split. */}
          <div className="wrap">
            <div className="grid faq-split">
              <div className="span-5 section-head">
                <h2 id="questions-h">Questions before you upload</h2>
              </div>
              <div className="span-7 faq">
                {FAQ.map((f) => (
                  <div className="faq__item" key={f.q}>
                    <h3>{f.q}</h3>
                    <p>{f.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <Closing />
    </>
  );
}
