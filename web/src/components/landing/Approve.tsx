"use client";

import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Mood } from "@/lib/chalk";
import { useMedia } from "../gl/theme";
import { Marked } from "../Marks";
import { Perched } from "./Perched";

type Step = "draft" | "stopped" | "fixed" | "approved";
const MOOD: Record<Step, Mood> = { draft: "idle", stopped: "missing", fixed: "waiting", approved: "backed" };

/** The approval gate, as a rubber stamp: it will not come down on a draft with a claim the resume can't back. */
export function Approve() {
  const root = useRef<HTMLElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const [step, setStep] = useState<Step>("draft");
  const busy = useRef(false);

  const press = () => {
    if (busy.current || step === "approved") return;
    const passes = step === "fixed";
    const next: Step = passes ? "approved" : "stopped";
    if (reduced) return setStep(next);
    busy.current = true;
    const q = gsap.utils.selector(root);
    const down = () => {
      const [a, b] = [q(".stamp")[0].getBoundingClientRect(), q(".letter__sign")[0].getBoundingClientRect()];
      return { x: b.left + b.width / 2 - (a.left + a.width / 2), y: b.top + b.height / 2 - a.bottom + 12 };
    };
    const d = down();
    const tl = gsap.timeline({ onComplete: () => void (busy.current = false) });
    tl.to(q(".stamp"), { x: d.x, y: d.y - 130, rotation: -7, duration: 0.42, ease: "power2.inOut" });
    if (passes) {
      tl.to(q(".stamp"), { y: d.y, duration: 0.13, ease: "power4.in" })
        .add(() => setStep(next))
        .to(q(".letter"), { y: 7, duration: 0.05, repeat: 1, yoyo: true })
        .to(q(".stamp"), { y: d.y, scaleY: 0.94, transformOrigin: "50% 100%", duration: 0.08, yoyo: true, repeat: 1 }, "<")
        .to(q(".stamp"), { y: d.y - 170, duration: 0.3, ease: "power2.out" }, "+=0.12")
        .to(q(".stamp"), { x: 0, y: 0, rotation: 0, duration: 0.55, ease: "power2.inOut" });
    } else {
      tl.to(q(".stamp"), { y: d.y - 46, duration: 0.12, ease: "power3.in" })
        .add(() => setStep(next))
        .to(q(".stamp"), { keyframes: { x: [d.x, d.x - 14, d.x + 12, d.x - 8, d.x + 5, d.x] }, duration: 0.42 })
        .to(q(".stamp"), { x: 0, y: 0, rotation: 0, duration: 0.6, ease: "power2.inOut" }, "+=0.1");
    }
  };

  // The letter is thrown onto the desk, and the stamp is set down beside it.
  useLayoutEffect(() => {
    if (reduced) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap
        .timeline({ scrollTrigger: { trigger: ".gate__desk", start: "top 85%", once: true } })
        .from(".letter", { x: 260, y: 220, rotation: 11, duration: 0.8, ease: "power3.out", clearProps: "transform" })
        .from(".stamp", { y: -420, duration: 0.5, ease: "power2.in" }, 0.35)
        .fromTo(".stamp", { scaleY: 0.86, transformOrigin: "50% 100%" }, { scaleY: 1, duration: 0.6, ease: "elastic.out(1.1, 0.4)", clearProps: "transform" });
    }, root);
    return () => ctx.revert();
  }, [reduced]);

  useLayoutEffect(() => {
    if (reduced) return;
    const ctx = gsap.context(() => {
      if (step === "stopped") gsap.fromTo(".letter .mk__ink", { clipPath: "inset(-30% 100% -30% 0)" }, { clipPath: "inset(-30% -6% -30% 0)", duration: 0.5, ease: "sine.inOut" });
      if (step === "fixed") gsap.fromTo(".letter__fix", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.5, ease: "sine.inOut" });
    }, root);
    return () => ctx.revert();
  }, [step, reduced]);

  return (
    <section className="gate" id="drafts" aria-labelledby="gate-h" ref={root}>
      <div className="ln-wrap gate__in">
        <div className="gate__say">
          <h2 id="gate-h">A claim you can’t back doesn’t get through</h2>
          <p>Slate writes the application from your resume and checks every claim in it. This draft has one mistake. Try to approve it.</p>
          <div className="gate__do" aria-live="polite">
            {step === "draft" && <button type="button" className="sl-btn" onClick={press}>Approve this draft</button>}
            {step === "stopped" && (
              <>
                <p className="gate__note"><b>Stopped.</b> The draft says 5 years of SQL. The resume lists 3 months of experience in total.</p>
                <button type="button" className="sl-btn" onClick={() => setStep("fixed")}>Use what the resume says</button>
              </>
            )}
            {step === "fixed" && (
              <>
                <p className="gate__note"><b>Fixed.</b> Every claim now has a line behind it.</p>
                <button type="button" className="sl-btn" onClick={press}>Approve this draft</button>
              </>
            )}
            {step === "approved" && (
              <>
                <p className="gate__note"><b>Approved by you.</b> Only now can it be saved as a PDF. Change a word, and it needs approving again.</p>
                <button type="button" className="sl-btn sl-btn--line" onClick={() => setStep("draft")}>Start over</button>
              </>
            )}
          </div>
        </div>
        <div className="gate__desk">
          <Perched className="gate__chalk" on=".letter" mood={MOOD[step]} joy={step === "approved" && step} />
          <article className="letter" aria-label="Example draft">
            <p>Dear hiring team,</p>
            <p>
              I am applying for the Data Analyst role. I built a SQL dashboard for mess costs and cleaned survey data in Excel. I bring{" "}
              {step === "draft" && <span className="mk">5 years of SQL experience</span>}
              {step === "stopped" && <Marked by="circle" className="is-claim">5 years of SQL experience</Marked>}
              {(step === "fixed" || step === "approved") && <span className="letter__fix">3 months of internship experience</span>}
              {" "}and a B.Tech in Computer Science.
            </p>
            <p>Thank you,<br />Aarav Mehta</p>
            <div className="letter__sign" data-on={step === "approved" || undefined}>
              <span className="letter__mark">Approved<small>by you</small></span>
            </div>
          </article>
          <button type="button" className="stamp" onClick={press} aria-label="Stamp the draft as approved" tabIndex={-1}>
            <svg viewBox="0 0 150 190" aria-hidden="true">
              <path d="M75 8c21 0 33 15 33 33 0 23-19 28-19 53v26H61V94c0-25-19-30-19-53C42 23 54 8 75 8Z" fill="var(--wood-2)" />
              <path d="M75 8c21 0 33 15 33 33 0 23-19 28-19 53v26H78V8Z" fill="var(--wood)" />
              <rect x="14" y="116" width="122" height="40" rx="12" fill="var(--sand)" />
              <path d="M14 140h122v4a12 12 0 0 1-12 12H26a12 12 0 0 1-12-12z" fill="var(--wood)" />
              <rect x="22" y="156" width="106" height="16" rx="5" fill="var(--board)" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
