"use client";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { matchMood, type Mood } from "@/lib/chalk";
import { checkLine, MAX_LINE, type Verdict } from "@/lib/line";
import { FOUND, PERSON, RESUME_LINES, ROLES, fitFor, type RoleId } from "../gl/resume";
import { useMedia } from "../gl/theme";
import { Draw } from "./Draw";
import { Face } from "./Face";
import { Marked } from "./Marks";

gsap.registerPlugin(ScrollTrigger, SplitText);

const EXAMPLES = ["Worked on a website for college fest", "Expert in Python and SQL", "Built a SQL dashboard that saved 6 hours a week"];
const MARK = { weak: "strike", claim: "circle", skill: "under", number: "under" } as const;

/** Where an element stands in the stage, whatever transforms are on it. */
function spot(el: HTMLElement, stage: HTMLElement) {
  let [x, y] = [0, 0];
  for (let n: HTMLElement | null = el; n && n !== stage; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The first two screens, as one. The first screen is Chalk's own slate, close up, where a visitor's line is checked.
 *  Scrolling steps back from it: the slate shrinks until it is Chalk, standing by a resume, and its chalk reads the
 *  resume and finds the skills a job asks for. */
export function Story() {
  const stage = useRef<HTMLDivElement>(null);
  const slate = useRef<HTMLDivElement>(null);
  const face = useRef<SVGSVGElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const told = useRef<HTMLDivElement>(null);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const low = useMedia("(max-height: 579px)");
  const flat = reduced || low; // no pinned story: the two screens follow each other

  const [line, setLine] = useState(EXAMPLES[0]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [mood, setMood] = useState<Mood>("idle");
  const [role, setRole] = useState<RoleId>("da");
  const [read, setRead] = useState(0); // how many of the resume's skills the chalk has reached
  const [small, setSmall] = useState(false); // the slate has become Chalk
  const fit = fitFor(role);
  const known = flat ? FOUND.length : read;
  const have = fit.have.filter((s) => (FOUND as readonly string[]).indexOf(s) < known);
  const shown: Mood = !small ? mood : known < FOUND.length ? "reading" : matchMood(fit.have.length, fit.miss.length + 1);

  /* ---------------------------------------------- the page opens: the headline is written on the slate */
  useLayoutEffect(() => {
    if (flat) return;
    const el = stage.current!;
    el.dataset.begun = "";
    const ctx = gsap.context(() => {
      const quick = scrollY > 40;
      const split = SplitText.create(".ask h1", { type: "lines", linesClass: "written" });
      const stick = ".pen";
      const tl = gsap.timeline({ delay: quick ? 0 : 0.35 });
      gsap.set(".ask h1", { visibility: "visible" });
      if (!quick) {
        gsap.set(split.lines, { clipPath: "inset(-10% 100% -20% 0)" });
        gsap.set(".ask > :not(h1), .say__foot", { autoAlpha: 0, y: 14 });
        split.lines.forEach((l) => {
          const b = l as HTMLElement;
          const s = spot(b, el);
          const words = document.createRange();
          words.selectNodeContents(b);
          const w = Math.min(s.w, words.getBoundingClientRect().width);
          tl.to(stick, { x: s.x, y: s.y + s.h * 0.72, rotation: 205, duration: 0.22, ease: "power2.inOut" })
            .to(stick, { x: s.x + w, duration: 0.42, ease: "sine.inOut" })
            .to(stick, { keyframes: { y: [s.y + s.h * 0.72, s.y + s.h * 0.4, s.y + s.h * 0.85, s.y + s.h * 0.4, s.y + s.h * 0.85, s.y + s.h * 0.55] }, duration: 0.42, ease: "none" }, "<")
            .fromTo(b, { clipPath: "inset(-10% 100% -20% 0)" }, { clipPath: "inset(-10% -4% -20% 0)", duration: 0.42, ease: "sine.inOut" }, "<");
        });
        tl.to(".ask > :not(h1), .say__foot", { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.07, ease: "power3.out" }, "-=0.1");
      }
      const rest = () => ({ x: el.clientWidth * 0.62, y: el.clientHeight - 20, rotation: 90 });
      tl.to(stick, { ...rest(), duration: 0.5, ease: "power2.inOut" }, "<").set(stick, { clearProps: "transform" }); // its place is in the stylesheet, so it holds when the window changes
    }, el);
    return () => ctx.revert();
  }, [flat]);

  /* ---------------------------------------------- a line is checked */
  const check = (e: FormEvent | null, text = line) => {
    e?.preventDefault();
    if (!text.trim()) return input.current?.focus();
    setLine(text);
    const v = checkLine(text);
    setVerdict(v);
    setMood(flat ? v.mood : "reading");
  };
  const again = () => {
    setVerdict(null);
    setMood("idle");
    requestAnimationFrame(() => input.current?.select());
  };

  // The form is gone, so the answer takes its focus: a keyboard goes on from here, and a screen reader reads it.
  useEffect(() => {
    if (verdict) told.current?.focus({ preventScroll: true });
  }, [verdict]);

  useLayoutEffect(() => {
    if (!verdict || flat) return;
    const el = stage.current!;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      const inks = gsap.utils.toArray<HTMLElement>(".told__line .mk__ink");
      gsap.set(inks, { clipPath: "inset(-30% 100% -30% 0)" });
      gsap.set(".told__more", { autoAlpha: 0, y: 16 });
      tl.fromTo(".told__line", { clipPath: "inset(-20% 100% -30% -5%)" }, { clipPath: "inset(-20% -5% -30% -5%)", duration: 0.6, ease: "sine.inOut" });
      inks.forEach((ink) => {
        const word = spot(ink.parentElement!, el);
        const y = word.y + word.h * (ink.parentElement!.classList.contains("mk--strike") ? 0.55 : 0.95);
        tl.to(".pen", { x: word.x, y, rotation: 205, duration: 0.24, ease: "power2.inOut" })
          .to(".pen", { x: word.x + word.w, duration: 0.3, ease: "sine.inOut" })
          .to(ink, { clipPath: "inset(-30% -6% -30% 0)", duration: 0.3, ease: "sine.inOut" }, "<");
      });
      tl.add(() => setMood(verdict.mood))
        .to(".told__more", { autoAlpha: 1, y: 0, duration: 0.45, stagger: 0.09, ease: "power3.out" })
        .to(".pen", { x: el.clientWidth * 0.62, y: el.clientHeight - 20, rotation: 90, duration: 0.5, ease: "power2.inOut" }, "<")
        .set(".pen", { clearProps: "transform" });
    }, el);
    return () => ctx.revert();
  }, [verdict, flat]);

  /* ---------------------------------------------- the big face stands in its place in the first screen */
  useLayoutEffect(() => {
    if (!flat) return;
    const el = stage.current!;
    const drawn = face.current;
    const place = () => {
      const s = spot(el.querySelector<HTMLElement>(".say__face")!, el);
      gsap.set(drawn, { left: s.x, top: s.y, width: s.w, autoAlpha: 1 });
    };
    place();
    addEventListener("resize", place);
    return () => {
      removeEventListener("resize", place);
      gsap.set(drawn, { clearProps: "all" });
    };
  }, [flat]);

  /* ---------------------------------------------- scrolling steps back from the slate, and the resume is read */
  useLayoutEffect(() => {
    if (flat) return;
    const el = stage.current!;
    const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
    const ctx = gsap.context(() => {
      const nav = () => parseFloat(getComputedStyle(el).getPropertyValue("--nav"));
      const rim = (side: string) => () => parseFloat(getComputedStyle(el).getPropertyValue(side));
      const from = () => spot($(".say__face"), el);
      const to = () => spot($(".ln-fit__spot"), el);
      const u = () => to().w / 96; // one unit of the mascot's drawing, in px
      const wide = () => el.clientWidth;
      const high = () => el.clientHeight;

      const reached: number[] = [];
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        onUpdate() {
          const now = this.time();
          setSmall(now > 2);
          setRead(reached.filter((at) => now >= at).length);
        },
      });
      tl.to(".say", { autoAlpha: 0, duration: 0.7 }, 0)
        .to(".draw, .draw__hint, .pen", { autoAlpha: 0, duration: 0.5 }, 0)
        .fromTo(slate.current, { left: 0, top: 0, width: wide, height: high, borderRadius: 0 }, { left: () => to().x, top: () => to().y, width: () => to().w, height: () => to().w, borderRadius: () => 25 * u(), duration: 3, ease: "power2.inOut" }, 0.2)
        .fromTo(".slate__board", { left: rim("--rim"), top: nav, right: rim("--rim"), bottom: rim("--ledge"), borderRadius: 26 }, { left: () => 11 * u(), top: () => 11 * u(), right: () => 11 * u(), bottom: () => 15 * u(), borderRadius: () => 15 * u(), duration: 3, ease: "power2.inOut" }, 0.2)
        .fromTo(face.current, { left: () => from().x, top: () => from().y, width: () => from().w, autoAlpha: 1 }, { left: () => 11 * u(), top: () => 11 * u(), width: () => 74 * u(), duration: 3, ease: "power2.inOut" }, 0.2)
        .fromTo(".slate__feet", { scaleY: 0, transformOrigin: "50% 0" }, { scaleY: 1, duration: 0.5, ease: "back.out(2)" }, 2.9)
        .fromTo(".slate__gloss", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 2.9)
        .fromTo(".slate__hole", { scale: 0 }, { scale: 1, duration: 0.4, ease: "back.out(2)" }, 2.9)
        .fromTo(".ln-paper", { y: () => high() * 0.5 }, { y: 0, duration: 2, ease: "power2.out" }, 1.2)
        .fromTo(".ln-job", { y: () => high() * 0.8 }, { y: 0, duration: 2, ease: "power2.out" }, 1.4);

      // The chalk leaves its place behind Chalk, underlines each skill, and goes back.
      const home = { x: () => to().x + 101 * u(), y: () => to().y - 17 * u(), rotation: 24 };
      const words = gsap.utils.toArray<HTMLElement>(".ln-paper [data-skill]");
      tl.set(".reader", { ...home, autoAlpha: 1, scale: () => (44 * u()) / 92 }, 0).set(".reader", { zIndex: 4 }, 3.6);
      gsap.set(".ln-paper [data-skill] i", { scaleX: 0 });
      let at = 3.6;
      words.forEach((w) => {
        const s = () => spot(w, el);
        tl.to(".reader", { x: () => s().x, y: () => s().y + s().h - 1, rotation: 205, scale: 1, duration: 0.55, ease: "power1.inOut" }, at)
          .to(".reader", { x: () => s().x + s().w, duration: 0.4 }, at + 0.55)
          .to(w.querySelector("i"), { scaleX: 1, duration: 0.4 }, at + 0.55);
        at += 0.95;
        reached.push(at);
      });
      tl.to(".reader", { ...home, scale: () => (44 * u()) / 92, duration: 0.8, ease: "power1.inOut" }, at).set(".reader", { zIndex: 1 }, at + 0.8);
      tl.to({}, { duration: 1.6 }, at + 0.8);

      ScrollTrigger.create({
        animation: tl,
        trigger: el.parentElement!,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.4,
        invalidateOnRefresh: true,
      });
    }, el);
    return () => ctx.revert();
  }, [flat]);

  /* ---------------------------------------------- a found skill flies from its line into the job's list */
  const landed = useRef(new Set<string>());
  useLayoutEffect(() => {
    const el = stage.current!;
    const now = new Set(have.map((s) => `${role}-${s}`));
    let i = 0;
    for (const s of have) {
      if (landed.current.has(`${role}-${s}`) || flat) continue;
      const tile = el.querySelector<HTMLElement>(`.slot[data-slot="${s}"] .slot__tile`);
      const word = el.querySelector<HTMLElement>(`.ln-paper [data-skill="${s}"]`);
      if (!tile || !word) continue;
      const [a, b] = [spot(word, el), spot(tile, el)];
      gsap.fromTo(
        tile,
        { x: a.x - b.x, y: a.y - b.y, scale: a.h / b.h, transformOrigin: "0 0", autoAlpha: 1, zIndex: 5 },
        { x: 0, scale: 1, duration: 0.7, delay: 0.08 * i, ease: "power2.inOut", onStart: () => void gsap.to(tile, { y: 0, duration: 0.7, ease: "back.inOut(1.4)" }), onComplete: () => void gsap.set(tile, { clearProps: "all" }) },
      );
      i++;
    }
    landed.current = now;
    // `have` is worked out from these two.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, known, flat]);

  // Lay the pinned story out again once the page's faces are in.
  useEffect(() => {
    void document.fonts.ready.then(() => ScrollTrigger.refresh());
  }, []);

  return (
    <section className="story" data-flat={flat || undefined} aria-labelledby="hero-h">
      <span className="story__fit" id="fit" />
      <div className="ln-stage" ref={stage}>
        <div className="slate" ref={slate}>
          <div className="slate__board"><Draw /></div>
          <div className="say ln-wrap">
            <div className="say__words">
              {!verdict ? (
                <div className="ask">
                  <h1 id="hero-h">Can you back up<br /> every line of<br /> your resume?</h1>
                  <p className="say__lead">Slate is placement prep for students. It checks your resume, finds the jobs it fits and practises the interview with you.</p>
                  <form className="try" onSubmit={check}>
                    <label htmlFor="try">Try one line from your resume</label>
                    <div className="try__row">
                      <input ref={input} id="try" value={line} maxLength={MAX_LINE} autoComplete="off" onChange={(e) => setLine(e.target.value)} onFocus={(e) => e.target.select()} />
                      <button className="ln-btn">Check this line</button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="told" ref={told} tabIndex={-1}>
                  <p className="told__line" data-long={line.length > 90 ? "very" : line.length > 52 || undefined}>
                    {verdict.pieces.map((p, i) => (p.mark ? <Marked key={i} by={MARK[p.mark]} className={`is-${p.mark}`}>{p.text}</Marked> : <span key={i}>{p.text}</span>))}
                  </p>
                  <div className="told__more">
                    <h2>{verdict.title}</h2>
                    <ul>{verdict.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                  </div>
                  <p className="told__more told__asks"><span>They’ll ask you</span>{verdict.asks}</p>
                  <div className="told__more told__do">
                    <a className="ln-btn" href="/start">Check my whole resume</a>
                    <button type="button" className="ln-btn ln-btn--line" onClick={again}>Try another line</button>
                  </div>
                </div>
              )}
              <p className="say__foot">
                {!verdict ? (
                  <>
                    Or try
                    {EXAMPLES.slice(1).map((x) => <button key={x} type="button" onClick={() => check(null, x)}>{x}</button>)}
                  </>
                ) : (
                  "Fixed rules, checked on this page. Your line was not sent anywhere. You can start as a guest, with no sign-up."
                )}
              </p>
            </div>
            <div className="say__face" />
          </div>
          <Face ref={face} actor={shown === "missing" ? "calm" : "playful"} mood={shown} still={reduced} />
          <svg className="slate__feet" viewBox="0 0 96 14" aria-hidden="true"><path d="M31-6V9M65-6V9" /></svg>
          <svg className="slate__gloss" viewBox="12 12 96 96" aria-hidden="true"><path d="M32 33C40 29 56 27.500 72 28" /></svg>
          <i className="slate__hole" aria-hidden="true" />
        </div>
        <svg className="stick pen" viewBox="0 0 22 92" aria-hidden="true"><rect width="22" height="92" rx="9" /><rect className="stick__wrap" y="38" width="22" height="54" rx="4" /></svg>

        {/* Until the slate has shrunk it covers these: a keyboard that reaches them scrolls to them. */}
        <div className="ln-fit ln-wrap" onFocus={() => !small && !flat && document.getElementById("fit")?.scrollIntoView({ behavior: "instant" })}>
          <div className="ln-fit__say">
            <h2>See the jobs your resume can back up</h2>
            <p>Slate ties each skill to the line that proves it, then shows what a job asks for and you don’t have yet.</p>
          </div>
          <div className="ln-fit__spot" />
          <article className="ln-paper" aria-label="Example resume">
            <p className="ln-paper__name">{PERSON.name}</p>
            <p className="ln-paper__at">{PERSON.line}</p>
            {RESUME_LINES.map((l) => (l.kind === "head" ? <h3 key={l.text}>{l.text}</h3> : <p key={l.text}>{withSkills(l.text, l.skills)}</p>))}
          </article>
          <div className="ln-job">
            <div className="ln-job__roles" role="group" aria-label="Pick a job">
              {ROLES.map((r) => <button key={r.id} type="button" aria-pressed={r.id === role} onClick={() => setRole(r.id)}>{r.label}</button>)}
            </div>
            <ul className="ln-job__slots" key={role}>
              {fit.role.skills.map((s) => {
                const miss = (fit.miss as readonly string[]).includes(s);
                const got = (have as readonly string[]).includes(s);
                return (
                  <li key={s} className="slot" data-slot={s} data-miss={(miss && known === FOUND.length) || undefined}>
                    <span className="slot__want">{s}</span>
                    {got && <b className="slot__tile"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 11l4 4 8-10" /></svg>{s}</b>}
                    {miss && known === FOUND.length && <em>Not on this resume</em>}
                  </li>
                );
              })}
            </ul>
            <p className="ln-job__count" aria-live="polite"><b>{have.length} of {fit.role.skills.length}</b> skills backed up</p>
          </div>
        </div>
        <svg className="stick reader" viewBox="0 0 22 92" aria-hidden="true"><rect width="22" height="92" rx="9" /><rect className="stick__wrap" y="38" width="22" height="54" rx="4" /></svg>
      </div>
    </section>
  );
}

/** A resume line with its skills marked. The words are "communication" and "SQL" as the resume writes them. */
function withSkills(text: string, skills: string[] = []) {
  if (!skills.length) return text;
  const parts = text.split(new RegExp(`(${skills.join("|")})`, "i"));
  return parts.map((p, i) => {
    const s = skills.find((k) => k.toLowerCase() === p.toLowerCase());
    return s ? <span key={i} data-skill={s}>{p}<i /></span> : p;
  });
}
