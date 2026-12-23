"use client";

import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Marked } from "../Marks";
import { Perched } from "./Perched";

const WONT = [
  ["Invent experience", "Every draft is checked against your resume. A claim it can’t back blocks approval until you fix it."],
  ["Send without you", "Nothing leaves the app until you approve that exact version."],
  ["Keep your voice", "Slate never receives your interview audio. It gets your words and a few numbers, like pace and pauses."],
];

/** What Slate refuses to do, struck off a list. */
export function Wont() {
  const root = useRef<HTMLElement>(null);
  const [struck, setStruck] = useState(false);
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(root);
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(".mk__ink", { clipPath: "inset(-30% 100% -30% 0)" }, { clipPath: "inset(-30% -4% -30% 0)", duration: 0.5, stagger: 0.42, ease: "power2.inOut", scrollTrigger: { trigger: "ul", start: "top 58%", toggleActions: "play none none reverse" }, onComplete: () => setStruck(true), onReverseComplete: () => setStruck(false) });
    });
    return () => mm.revert();
  }, []);
  return (
    <section className="wont" id="promises" aria-labelledby="wont-h" ref={root}>
      <div className="ln-wrap">
        <div className="wont__head">
          <h2 id="wont-h">Three things Slate won’t do</h2>
          <Perched mood={struck ? "backed" : "missing"} />
        </div>
        <ul>
          {WONT.map(([what, why]) => (
            <li className="wont__row" key={what}>
              <p className="wont__what"><Marked by="strike">{what}</Marked></p>
              <p className="wont__why">{why}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
