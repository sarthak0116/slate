"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import gsap from "gsap";
import { lessMotion } from "@/lib/grow";
import { GENDERS, sayDay, type Answers } from "@/lib/welcome";
import { DayMenu, GenderMenu } from "./Pick";

type Ask = "name" | "born" | "gender";
/** What the form does when it is asked to from outside: says what is missing, and whether anything is. */
export type AboutHandle = { complain: () => boolean };

type Props = {
  ref: Ref<AboutHandle>;
  answers: Answers;
  onChange: (part: Partial<Answers>) => void;
  /** The name has been said: time to greet them by it. */
  onTold: () => void;
  onPicked: () => void;
  onDone: () => void;
};

const MISSING: Record<Ask, string> = { name: "I need a name to call you.", born: "Pick your date of birth.", gender: "Pick one." };
const missing = (a: Answers): Ask | null => (!a.name.trim() ? "name" : !a.born ? "born" : !a.gender ? "gender" : null);

const Line = () => (
  <svg className="wl__line-ink" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><path d="M1 7C22 3 40 9 62 5s28 0 37 1" /></svg>
);
const Chevron = () => (
  <svg className="wl__chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1.5 1.5 6 6l4.5-4.5" /></svg>
);

/** Three lines to finish, one after another: a name, a date of birth and a gender. Each next one opens by itself. */
export function About({ ref, answers, onChange, onTold, onPicked, onDone }: Props) {
  const [told, setTold] = useState(answers.name.trim() !== "");
  const [open, setOpen] = useState<"born" | "gender" | null>(null);
  const [wrong, setWrong] = useState<Ask | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const born = useRef<HTMLButtonElement>(null);
  const gender = useRef<HTMLButtonElement>(null);
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lack = missing(answers);
  const showsGender = answers.born !== null;

  useEffect(() => () => clearTimeout(soon.current), []);

  // The button stands under the last line that shows, and moves down as the next one is written.
  const placed = useRef(false);
  useLayoutEffect(() => {
    const el = form.current!;
    const tuck = (moves: boolean) => {
      const end = el.querySelector<HTMLElement>(".wl__end")!;
      const hidden = el.querySelector<HTMLElement>("[data-wait]");
      const y = hidden ? hidden.offsetTop - end.offsetTop + parseFloat(getComputedStyle(end).marginTop) : 0;
      if (moves && !lessMotion()) gsap.to(end, { y, duration: 0.42, ease: "power3.inOut", overwrite: true });
      else gsap.set(end, { y });
    };
    tuck(placed.current);
    placed.current = true;
    const again = () => tuck(false);
    addEventListener("resize", again);
    return () => removeEventListener("resize", again);
  }, [told, showsGender]);

  const complain = () => {
    const lacks = missing(answers);
    if (!lacks) return false;
    if (answers.name.trim()) setTold(true);
    setOpen(null);
    setWrong(lacks);
    const at = { name, born, gender }[lacks];
    // Its line may only be showing from the next render on.
    setTimeout(() => {
      at.current?.focus();
      if (!lessMotion()) gsap.fromTo(at.current?.closest(".wl__row") ?? null, { x: 0 }, { keyframes: { x: [0, -9, 8, -5, 3, 0] }, duration: 0.4, clearProps: "transform" });
    });
    return true;
  };
  useImperativeHandle(ref, () => ({ complain }));

  const next = (menu: "born" | "gender") => {
    clearTimeout(soon.current);
    soon.current = setTimeout(() => setOpen(menu), lessMotion() ? 0 : 520);
  };
  const close = useCallback((back: boolean) => {
    setOpen((was) => {
      if (back) (was === "born" ? born : gender).current?.focus({ preventScroll: true });
      return null;
    });
  }, []);
  const toggle = (menu: "born" | "gender") => {
    clearTimeout(soon.current);
    setOpen(open === menu ? null : menu);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (answers.name.trim() && !told) {
      setTold(true);
      onTold();
      if (!answers.born) next("born");
      return;
    }
    if (!complain()) onDone();
  };

  const error = (ask: Ask) => <p className="wl__wrong" id={`wl-${ask}-wrong`}>{wrong === ask && lack === ask ? MISSING[ask] : ""}</p>;
  const bad = (ask: Ask) => ({ "aria-invalid": (wrong === ask && lack === ask) || undefined, "aria-describedby": `wl-${ask}-wrong` });

  return (
    <form ref={form} className="wl__me" noValidate onSubmit={submit}>
      <div className="wl__row">
        <span>I’m</span>
        <span className="wl__slot" data-full={answers.name.trim() ? "" : undefined}>
          <span className="wl__size" aria-hidden="true">{answers.name || "your name"}</span>
          <input
            ref={name}
            name="name"
            size={1}
            aria-label="Your name"
            placeholder="your name"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            spellCheck={false}
            maxLength={60}
            value={answers.name}
            onChange={(e) => onChange({ name: e.target.value })}
            onBlur={() => told && answers.name.trim() && onTold()}
            {...bad("name")}
          />
          <Line />
        </span>
        {error("name")}
      </div>
      <div className="wl__row" data-wait={told ? undefined : ""}>
        <span>I was born on</span>
        <span className="wl__slot" data-full={answers.born ? "" : undefined}>
          <button ref={born} type="button" className="wl__pick" aria-haspopup="dialog" aria-expanded={open === "born"} aria-controls="wl-born" aria-label={`Date of birth: ${answers.born ? sayDay(answers.born) : "pick a date"}`} data-empty={answers.born ? undefined : ""} onClick={() => toggle("born")} {...bad("born")}>
            <span>{answers.born ? sayDay(answers.born) : "pick a date"}</span>
            <Chevron />
          </button>
          <Line />
        </span>
        {error("born")}
      </div>
      <div className="wl__row" data-wait={showsGender ? undefined : ""}>
        <span>My gender is</span>
        <span className="wl__slot" data-full={answers.gender ? "" : undefined}>
          <button ref={gender} type="button" className="wl__pick" aria-haspopup="listbox" aria-expanded={open === "gender"} aria-controls="wl-gender" aria-label={`Gender: ${GENDERS.find((g) => g.id === answers.gender)?.label ?? "pick one"}`} data-empty={answers.gender ? undefined : ""} onClick={() => toggle("gender")} {...bad("gender")}>
            <span>{GENDERS.find((g) => g.id === answers.gender)?.said ?? "pick one"}</span>
            <Chevron />
          </button>
          <Line />
        </span>
        {error("gender")}
      </div>
      <div className="wl__end" data-away={open ? "" : undefined}>
        <button className="sl-btn sl-btn--big">{lack ? "Next" : "That’s me"}</button>
      </div>
      <DayMenu
        id="wl-born"
        open={open === "born"}
        trigger={born}
        value={answers.born}
        onClose={close}
        onPick={(day) => {
          onChange({ born: day });
          close(answers.gender !== null);
          if (!answers.gender) next("gender");
        }}
      />
      <GenderMenu
        id="wl-gender"
        open={open === "gender"}
        trigger={gender}
        value={answers.gender}
        onClose={close}
        onPick={(picked) => {
          onChange({ gender: picked });
          setOpen(null);
          onPicked();
          form.current?.querySelector<HTMLElement>(".wl__end button")?.focus({ preventScroll: true });
        }}
      />
    </form>
  );
}
