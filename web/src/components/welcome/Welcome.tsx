"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, apiFetch } from "@/lib/api";
import type { Me } from "@/lib/me";
import { usePet } from "@/lib/pet";
import { PLAIN, readMouth, settleMouth, type Drawn, type Point } from "@/lib/smile";
import { MAX_RESUME_CHARS, readablePdf } from "@/lib/upload";
import { firstName, giveResume, GOALS, oldEnough, welcomeBody, type Answers, type Goal } from "@/lib/welcome";
import { signOut } from "../app/AccountMenu";
import { comeFrom } from "../app/Slate";
import { Rays } from "../Pet";
import { About, type AboutHandle } from "./About";
import { drawPicture, sharePicture } from "./picture";
import { makeStage, type Stage } from "./stage";
import { WelcomeFace } from "./WelcomeFace";

/** What the slate shows. `ask` and `reply` are the first of the four steps, `resume` and `paste` the last. */
type Scene = "ask" | "reply" | "about" | "goal" | "resume" | "paste" | "young" | "end";

const STEPS = ["Hello", "About you", "What you hope for", "Your resume"];
const STEP: Record<Scene, number> = { ask: 1, reply: 1, about: 2, goal: 3, resume: 4, paste: 4, young: 2, end: 5 };
const REPLY: Record<Drawn, string> = {
  smile: "Much better.",
  frown: "Grumpy. I like it.",
  flat: "Very serious.",
  loop: "Ooh!",
  dot: "Tiny. Cute.",
  wobble: "Wobbly. Love it.",
};
const HOP_MS = 650; // from being pleased to back on the ground (lib/pet.ts)

const middle = (el: Element): [number, number] => {
  const r = el.getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};
const Ring = () => (
  <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="M64 3C40 0 12 0 5 7S0 30 8 35s42 4 62 2 27-4 29-15S97 7 82 4 50 2 32 5" /></svg>
);

/** The first thing a new person sees: Slate, on a slate the size of the screen, without a smile. They draw it one, say who
 *  they are and what they hope for, and hand over a resume; then the screen turns out to have been Slate all along. */
export function Welcome({ token, onDone }: { token: string; onDone: (me: Me) => void }) {
  const router = useRouter();
  const [scene, setScene] = useState<Scene>("ask");
  const [arrived, setArrived] = useState(false);
  const [smile, setSmile] = useState<Point[] | null>(null);
  const [mine, setMine] = useState(false); // drawn by them, and not by Slate
  const [reply, setReply] = useState(REPLY.smile);
  const [drawing, setDrawing] = useState(false);
  const [answers, setAnswers] = useState<Answers>({ name: "", born: null, gender: null, goal: null });
  const [told, setTold] = useState(""); // the name it greets them by
  const [tries, setTries] = useState<Goal | null>(null); // the goal under the pointer, tried on
  const [text, setText] = useState("");
  const [eaten, setEaten] = useState(false);
  const [wrong, setWrong] = useState("");
  const [picture, setPicture] = useState("Save its picture");
  const [top, setTop] = useState(0); // where the words under the whole Slate start

  const root = useRef<HTMLDivElement>(null);
  const slate = useRef<HTMLElement>(null);
  const rim = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const seat = useRef<HTMLDivElement>(null);
  const pet = useRef<HTMLButtonElement>(null);
  const face = useRef<SVGSVGElement>(null);
  const say = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLElement>(null);
  const duster = useRef<HTMLElement>(null);
  const out = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const about = useRef<AboutHandle>(null);

  const stage = useRef<Stage>(null);
  const busy = useRef(true);
  const turn = useRef(0); // counts the scenes, so that words meant for an earlier one are dropped
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stroke = useRef<Point[] | null>(null);
  const pointer = useRef<[number, number] | null>(null);
  const over = useRef(false); // a file is held over the page
  const saving = useRef<Promise<Me> | null>(null);
  const landed = useRef<Promise<void>>(Promise.resolve());
  const entering = useRef(false);

  const hand = usePet(() => [scene === "end" ? slate.current : pet.current]);
  const step = STEP[scene];
  const asks = scene === "ask";
  const first = firstName(told);
  const worn = scene === "goal" ? (tries ?? answers.goal) : step >= 4 ? answers.goal : null;

  const headline = {
    ask: "Hi, I’m Slate.",
    reply,
    about: first ? `Hi, ${first}.` : told ? "Nice to meet you." : "And you are?",
    goal: "What are you hoping for?",
    resume: eaten ? "Got it." : "Show me your resume",
    paste: eaten ? "Got it." : "Paste your resume",
    young: "Come back when you’re 18",
    end: first ? `Meet your Slate, ${first}.` : "Meet your Slate.",
  }[scene];

  /* ---------------------------------------------- one scene after another */
  const write = () => {
    const h = say.current?.querySelector("h1");
    return h ? stage.current!.write(h, [...say.current!.children].slice(1)) : Promise.resolve();
  };

  /** Rubs out what the slate says, puts up what `next` sets, and writes that. */
  const change = async (way: 1 | -1, next: () => void) => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    turn.current++;
    const s = stage.current!;
    await s.wipe(say.current!, way);
    s.carry(() => flushSync(next));
    board.current!.scrollTop = 0;
    busy.current = false;
    const name = say.current!.querySelector<HTMLInputElement>("input[name=name]");
    (name && !name.value ? name : say.current!.querySelector<HTMLElement>("textarea, h1"))?.focus({ preventScroll: true });
    const now = turn.current;
    await write();
    return now === turn.current;
  };

  /** Rubs out the headline alone and writes another. */
  const restate = async (next: () => void) => {
    if (busy.current) return next();
    const [s, now] = [stage.current!, turn.current];
    s.finish();
    await s.wipe(say.current!.querySelector("h1")!, 1);
    flushSync(next);
    if (now === turn.current) await s.write(say.current!.querySelector("h1")!);
  };

  const go = async (to: number) => {
    if (busy.current || to === step) return;
    const missing = !answers.name.trim() || !answers.born || !answers.gender;
    if (to > 2 && missing && step === 2) return void about.current!.complain();
    if (to > 1 && !smile) setSmile(PLAIN);
    if (to > 2 && !missing && !oldEnough(answers.born!)) return void change(1, () => setScene("young"));
    const target = to > 2 && missing ? 2 : to;
    const next: Scene = target === 1 ? (smile ? "reply" : "ask") : target === 2 ? "about" : target === 3 ? "goal" : "resume";
    const stayed = await change(target < step ? -1 : 1, () => {
      setScene(next);
      setTries(null);
      setWrong("");
    });
    if (!stayed) return;
    if (target !== to) about.current?.complain();
    if (next === "ask") stage.current!.suggest();
  };
  const later = (what: () => void, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(what, stage.current!.still ? 0 : ms);
  };

  /* ---------------------------------------------- it is drawn into being */
  useLayoutEffect(() => {
    const s = makeStage({
      root: root.current!,
      slate: slate.current!,
      rim: rim.current!,
      board: board.current!,
      stick: stick.current!,
      duster: duster.current!,
      seat: seat.current!,
      face: face.current!,
    });
    stage.current = s;
    let live = true;
    const canHover = matchMedia("(hover: hover)").matches;
    void Promise.all([s.arrive(), document.fonts.ready]).then(async () => {
      if (!live) return;
      s.wake(() => {
        const menu = root.current!.querySelector(".wl__menu:not([inert])");
        if (menu) return middle(menu);
        const at = document.activeElement;
        if (at instanceof HTMLInputElement) return [at.getBoundingClientRect().right, at.getBoundingClientRect().bottom];
        return canHover || over.current ? pointer.current : null;
      });
      flushSync(() => setArrived(true));
      busy.current = false;
      const h = say.current!.querySelector("h1")!;
      h.focus({ preventScroll: true });
      const now = turn.current;
      await s.write(h, [...say.current!.children].slice(1));
      if (live && now === turn.current && !stroke.current) s.suggest();
    });
    const point = (e: PointerEvent) => void (pointer.current = [e.clientX, e.clientY]);
    addEventListener("pointermove", point, { passive: true });
    return () => {
      live = false;
      clearTimeout(timer.current);
      removeEventListener("pointermove", point);
      s.stop();
    };
  }, []);

  useEffect(() => {
    if (scene !== "end") return;
    const fit = () => setTop(stage.current!.shrink(0));
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [scene]);

  /* ---------------------------------------------- 1: the smile */
  const drawn = (points: Point[], kind: Drawn, theirs: boolean) => {
    setSmile(points);
    setMine(theirs);
    setReply(REPLY[kind]);
    hand.cheer();
    later(() => {
      busy.current = false;
      void change(1, () => {
        setScene("reply");
        setDrawing(false);
      });
    }, HOP_MS);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const on = (e.target as Element).closest("button");
    if (!asks || busy.current || stroke.current || e.button !== 0 || (on && on !== pet.current)) return;
    e.preventDefault();
    const s = stage.current!;
    s.finish();
    board.current!.setPointerCapture(e.pointerId);
    stroke.current = [s.toFace(e.clientX, e.clientY)];
    setDrawing(true);
    s.follow([e.clientX, e.clientY]);
    s.sketch(stroke.current);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = stage.current;
    if (!asks || !s || busy.current || (!stroke.current && (e.pointerType !== "mouse" || s.isWriting()))) return;
    s.follow([e.clientX, e.clientY]);
    const points = stroke.current;
    if (!points) return;
    for (const m of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const at = s.toFace(m.clientX, m.clientY);
      const last = points[points.length - 1];
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) > 0.7) points.push(at);
    }
    s.sketch(points);
    if (Math.random() < 0.22) s.crumbs([e.clientX, e.clientY], 1, 12);
  };
  const onLift = async () => {
    const points = stroke.current;
    if (!points) return;
    stroke.current = null;
    busy.current = true;
    const { from, to } = settleMouth(points);
    await stage.current!.settle(from, to);
    drawn(to, readMouth(points), true);
  };
  const drawForThem = async () => {
    if (busy.current || stroke.current) return;
    busy.current = true;
    setDrawing(true);
    await stage.current!.smile();
    drawn(PLAIN, "smile", false);
  };

  /* ---------------------------------------------- the page was Slate all along */
  const save = () => {
    const answer = apiFetch<Me>("/v1/me/welcome", token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: welcomeBody(answers, smile),
    });
    answer.catch(() => {}); // told when they come in
    return answer;
  };

  const finale = async (withResume: boolean) => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    turn.current++;
    saving.current = save();
    if (withResume) router.replace("/app/resume"); // where it is read, behind this
    const s = stage.current!;
    await s.wipe(say.current!, 1);
    s.carry(() => {
      seat.current!.style.width = `${seat.current!.offsetWidth}px`;
      flushSync(() => setScene("end"));
    });
    flushSync(() => setTop(s.shrink()));
    landed.current = s.stand([...slate.current!.querySelectorAll(".wl__foot")], [...out.current!.children]);
    await landed.current;
    if (entering.current) return;
    hand.cheer();
    out.current?.querySelector("h1")?.focus({ preventScroll: true });
  };

  /* ---------------------------------------------- 4: the resume */
  const take = async (resume: File | string) => {
    const paper = say.current!.querySelector<HTMLElement>(".paper");
    if (busy.current || !paper) return;
    if (resume instanceof File && !readablePdf(resume)) {
      stage.current!.gape(false);
      return setWrong("I can’t read that one. I take a PDF up to 5 MB.");
    }
    busy.current = true;
    clearTimeout(timer.current);
    setWrong("");
    giveResume(resume);
    await stage.current!.eat(paper);
    busy.current = false;
    hand.cheer();
    const said = restate(() => setEaten(true));
    busy.current = true; // nothing more to press here
    await said;
    later(() => {
      busy.current = false;
      void finale(true);
    }, 700);
  };

  useEffect(() => {
    const files = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const open = (on: boolean) => {
      if (over.current === on) return;
      over.current = on;
      if (step === 4 && !busy.current) stage.current!.gape(on);
    };
    const hover = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault(); // a file let go anywhere else would replace the page
      pointer.current = [e.clientX, e.clientY];
      open(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) open(false);
    };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      over.current = false;
      const f = e.dataTransfer!.files[0];
      if (step === 4 && f) void take(f);
    };
    addEventListener("dragover", hover);
    addEventListener("dragleave", leave);
    addEventListener("drop", drop);
    return () => {
      removeEventListener("dragover", hover);
      removeEventListener("dragleave", leave);
      removeEventListener("drop", drop);
    };
  });

  /* ---------------------------------------------- coming in */
  const enter = async () => {
    if (entering.current) return;
    entering.current = true;
    setWrong("");
    await landed.current; // pressed while it was still on its way
    try {
      const me = await (saving.current ??= save());
      await stage.current!.leave([...out.current!.children]);
      comeFrom(slate.current!, face.current!);
      onDone(me);
    } catch (e) {
      saving.current = null;
      entering.current = false;
      setWrong(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
    }
  };

  const keep = async () => {
    try {
      const how = await sharePicture(await drawPicture(root.current!, { name: first, smile, mine, worn: answers.goal }));
      if (how === "saved") setPicture("Saved");
    } catch {
      setWrong("I couldn’t make the picture.");
    }
  };

  /* ---------------------------------------------- the page */
  const H = <h1 key={`${scene} ${headline}`} tabIndex={-1}>{headline}</h1>;
  return (
    <div
      ref={root}
      className="sl wl"
      data-scene={scene}
      data-step={step}
      data-worn={worn ?? undefined}
      data-arriving={arrived ? undefined : ""}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as Element).matches("h1")) root.current!.querySelector<HTMLElement>("[data-main]")?.click();
      }}
    >
      <main ref={slate} className="wl__slate">
        <i className="wl__foot" /><i className="wl__foot" /><i ref={rim} className="wl__rim" />
        <div
          ref={board}
          className="wl__board"
          data-draw={asks ? "" : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onLift}
          onPointerCancel={onLift}
        >
          {step > 1 && step < 5 && scene !== "young" && (
            <button type="button" className="wl__turn wl__turn--back" onClick={() => (scene === "paste" ? change(-1, () => setScene("resume")) : go(step - 1))}>Back</button>
          )}
          {(asks || scene === "goal") && <button type="button" className="wl__turn wl__turn--skip" onClick={() => go(step + 1)}>Skip</button>}
          <div ref={seat} className="wl__seat">
            <button ref={pet} type="button" className="pet wl__pet" data-mood={hand.feel ?? "idle"} aria-label="Slate’s mascot" tabIndex={asks ? -1 : undefined} {...(asks ? {} : hand.bind)}>
              <WelcomeFace ref={face} smile={smile} asks={asks && !drawing} happy={hand.feel === "happy"} worn={worn} />
              <Rays />
            </button>
          </div>
          <div ref={say} className="wl__say">
            {scene === "ask" && (
              <>
                {H}
                <p>I’m missing a smile. Draw me one?</p>
                <div className="wl__do"><button type="button" className="word" onClick={drawForThem}>Draw it for me</button></div>
              </>
            )}
            {scene === "reply" && (
              <>
                {H}
                <p>{mine ? "You drew it, so it’s mine now." : "That’s my smile now."}</p>
                <div className="wl__do">
                  <button type="button" className="sl-btn sl-btn--big" data-main="" onClick={() => go(2)}>Nice to meet you</button>
                  <button
                    type="button"
                    className="word"
                    onClick={async () => {
                      const stayed = await change(-1, () => {
                        setSmile(null);
                        setScene("ask");
                      });
                      if (stayed && !stroke.current) stage.current!.suggest();
                    }}
                  >
                    Draw it again
                  </button>
                </div>
              </>
            )}
            {scene === "about" && (
              <>
                {H}
                <About
                  ref={about}
                  answers={answers}
                  onChange={(part) => setAnswers((was) => ({ ...was, ...part }))}
                  onTold={() => {
                    const name = answers.name.trim();
                    if (name !== told) void restate(() => setTold(name));
                  }}
                  onPicked={hand.cheer}
                  onDone={() => go(3)}
                />
              </>
            )}
            {scene === "goal" && (
              <>
                {H}
                <div className="wl__do" onPointerLeave={() => setTries(null)}>
                  {GOALS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="wl__goal"
                      aria-pressed={answers.goal === g.id}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setTries(g.id)}
                      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setTries(g.id)}
                      onClick={() => {
                        if (busy.current) return;
                        setAnswers((was) => ({ ...was, goal: g.id }));
                        setTries(null);
                        hand.cheer();
                        later(() => go(4), 1050);
                      }}
                    >
                      {g.label}
                      <Ring />
                    </button>
                  ))}
                </div>
              </>
            )}
            {scene === "resume" && (
              <>
                {H}
                <button type="button" className="paper wl__paper" onClick={() => !busy.current && file.current!.click()}>
                  <b>Drop it here</b>
                  <span className="sl-btn sl-btn--ink">Choose a PDF</span>
                </button>
                {wrong && <p className="wl__wrong" role="alert">{wrong}</p>}
                <div className="wl__do" data-away={eaten ? "" : undefined}>
                  <button type="button" className="word" onClick={() => change(1, () => { setScene("paste"); setWrong(""); })}>Paste the text</button>
                  <button type="button" className="sl-btn sl-btn--line" onClick={() => finale(false)}>Skip for now</button>
                </div>
              </>
            )}
            {scene === "paste" && (
              <>
                {H}
                <div className="paper wl__paper wl__paper--text">
                  <textarea aria-label="Resume text" placeholder="All of it, as plain text" maxLength={MAX_RESUME_CHARS} value={text} onChange={(e) => setText(e.target.value)} />
                </div>
                <div className="wl__do" data-away={eaten ? "" : undefined}>
                  <button type="button" className="sl-btn sl-btn--big" disabled={!text.trim()} onClick={() => take(text)}>That’s all of it</button>
                </div>
              </>
            )}
            {scene === "young" && (
              <>
                {H}
                <p>Slate is for people who are 18 or older. I haven’t kept anything you told me.</p>
                <div className="wl__do"><button type="button" className="sl-btn sl-btn--big" data-main="" onClick={() => signOut()}>Goodbye for now</button></div>
              </>
            )}
          </div>
          {step < 5 && scene !== "young" && (
            <nav className="wl__at" aria-label="Steps">
              {STEPS.map((name, i) => (
                <button key={name} type="button" aria-label={`Step ${i + 1}: ${name}`} aria-current={i + 1 === step ? "step" : undefined} data-on={i < step ? "" : undefined} onClick={() => go(i + 1)}><i /></button>
              ))}
              <svg viewBox="0 0 128 46" preserveAspectRatio="none" aria-hidden="true" data-on={eaten ? "" : undefined}><path d="M6 38Q60 26 122 8" /></svg>
            </nav>
          )}
        </div>
        <i ref={duster} className="wl__duster" /><i ref={stick} className="wl__stick" />
      </main>
      {scene === "end" && (
        <section ref={out} className="wl__out" style={{ top }}>
          {H}
          <p>{mine ? "You drew that smile, so there’s no other one like it." : "It’s coming in with you."}{eaten ? "" : " Bring your resume whenever you’re ready."}</p>
          <div className="wl__do">
            <button type="button" className="sl-btn sl-btn--big sl-btn--ink" data-main="" onClick={enter}>Come on in</button>
            <button type="button" className="word" onClick={keep}>{picture}</button>
          </div>
          <p className="wl__wrong" role="alert">{wrong}</p>
        </section>
      )}
      <input
        ref={file}
        type="file"
        className="sr-only"
        accept="application/pdf,.pdf"
        tabIndex={-1}
        aria-label="Your resume as a PDF"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void take(f);
        }}
      />
      <p className="sr-only" role="status">{(scene === "about" && told) || eaten ? headline : ""}</p>
    </div>
  );
}
