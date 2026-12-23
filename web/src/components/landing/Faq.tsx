"use client";

import { useState } from "react";
import { Perched } from "./Perched";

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
    a: "Real entry-level and intern listings in India, taken from company career pages, plus any job link or description you add.",
  },
  {
    q: "Does the app record my mock interview?",
    a: "No. Slate measures pace, pauses and filler words on your device, and gets those numbers and your words as text. If your browser can only write down speech by sending it to its maker, Slate asks you first.",
  },
  {
    q: "Can I use the app today?",
    a: "Yes, as a guest, with no sign-up. Approving a draft and mock interviews need an account, because Slate keeps those for you.",
  },
];

/** The questions. Chalk is glad of each one asked. */
export function Faq() {
  const [asked, setAsked] = useState<string | false>(false);
  return (
    <section className="faq2" id="questions" aria-labelledby="questions-h">
      <div className="ln-wrap faq2__in">
        <div className="faq2__say">
          <h2 id="questions-h">Questions before you upload</h2>
          <Perched mood="idle" joy={asked} />
        </div>
        <div>
          {FAQ.map((f, i) => (
            <details key={f.q} name="faq" open={i === 0}>
              <summary onClick={(e) => setAsked(!(e.currentTarget.parentElement as HTMLDetailsElement).open && f.q)}>{f.q}<i aria-hidden="true" /></summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
