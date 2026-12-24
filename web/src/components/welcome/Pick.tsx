"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import gsap from "gsap";
import { lessMotion, useGrow } from "@/lib/grow";
import { daysIn, FIRST_YEAR, GENDERS, MONTHS, type Day, type Gender } from "@/lib/welcome";

type MenuProps = {
  id: string;
  open: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  label: string;
  role: "listbox" | "dialog";
  width: number;
  /** `back` gives the focus back to what opened it. */
  onClose: (back: boolean) => void;
  children: React.ReactNode;
};

/** A piece of sand that grows out of the words that opened it, under them or, without room, over them. */
function Menu({ id, open, trigger, label, role, width, onClose, children }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  // Put in its place before useGrow measures it.
  useLayoutEffect(() => {
    const [el, by] = [panel.current, trigger.current?.getBoundingClientRect()];
    if (!open || !el || !by) return;
    const place = () => {
      const w = Math.min(Math.max(by.width, width), innerWidth - 24);
      el.style.width = `${w}px`;
      const h = el.offsetHeight;
      const over = by.bottom + 12 + h > innerHeight - 10 && by.top - 8 - h > 10;
      el.style.left = `${Math.min(innerWidth - w - 12, Math.max(12, by.left + by.width / 2 - w / 2))}px`;
      el.style.top = `${over ? by.top - 8 - h : Math.max(10, Math.min(by.bottom + 12, innerHeight - h - 10))}px`;
    };
    place();
    const watch = new ResizeObserver(place); // its pages are not all as tall
    watch.observe(el);
    return () => watch.disconnect();
  });
  const mounted = useGrow(open, panel, trigger);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const at = e.target as Node;
      if (!panel.current?.contains(at) && !trigger.current?.contains(at)) onClose(false);
    };
    const away = () => onClose(false);
    document.addEventListener("pointerdown", down);
    addEventListener("resize", away);
    return () => {
      document.removeEventListener("pointerdown", down);
      removeEventListener("resize", away);
    };
  }, [open, onClose, trigger]);

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape" || (e.key === "Tab" && role === "listbox")) {
      e.preventDefault();
      return onClose(true);
    }
    const all = [...panel.current!.querySelectorAll<HTMLButtonElement>("[data-pick]:not(:disabled)")];
    const at = Math.max(0, all.indexOf(document.activeElement as HTMLButtonElement));
    const row = Number(panel.current!.querySelector<HTMLElement>("[data-row]")?.dataset.row ?? 1);
    const by = { ArrowDown: row, ArrowUp: -row, ArrowRight: row > 1 ? 1 : 0, ArrowLeft: row > 1 ? -1 : 0, Home: -all.length, End: all.length }[e.key];
    if (by !== undefined) {
      e.preventDefault();
      return all[Math.min(all.length - 1, Math.max(0, at + by))]?.focus();
    }
    // Typing finds it: 2004, or Feb, or 29.
    if (e.key.length !== 1 || !/\S/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    const now = performance.now();
    typed.current = { text: (now - typed.current.at > 900 ? "" : typed.current.text) + e.key.toLowerCase(), at: now };
    all.find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").toLowerCase().startsWith(typed.current.text))?.focus();
  };

  if (!mounted) return null;
  return (
    <div ref={panel} id={id} className="wl__menu" role={role} aria-label={label} inert={!open} onKeyDown={keys}>
      {children}
    </div>
  );
}

type PickProps<T> = Pick<MenuProps, "id" | "open" | "trigger" | "onClose"> & { value: T | null; onPick: (value: T) => void };

export function GenderMenu({ value, onPick, ...menu }: PickProps<Gender>) {
  return (
    <Menu {...menu} label="Gender" role="listbox" width={230}>
      <GenderList value={value} onPick={onPick} />
    </Menu>
  );
}

function GenderList({ value, onPick }: { value: Gender | null; onPick: (value: Gender) => void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = list.current!;
    (el.querySelector<HTMLElement>("[aria-selected=true]") ?? el.querySelector<HTMLElement>("[role=option]"))?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={list} role="presentation">
      {GENDERS.map((g) => (
        <button key={g.id} type="button" role="option" tabIndex={-1} data-pick="" className="wl__option" aria-selected={g.id === value} onClick={() => onPick(g.id)}>
          {g.label}
        </button>
      ))}
    </div>
  );
}

export function DayMenu({ value, onPick, ...menu }: PickProps<Day>) {
  return (
    <Menu {...menu} label="Date of birth" role="dialog" width={340}>
      <DayPages value={value} onPick={onPick} />
    </Menu>
  );
}

type Page = keyof Day;

/** A year, then a month, then a day; only days that have been. */
function DayPages({ value, onPick }: { value: Day | null; onPick: (value: Day) => void }) {
  const [want, setWant] = useState<Partial<Day>>(value ?? {});
  const [page, setPage] = useState<Page>("y");
  const [today] = useState(() => new Date());
  const cells = useRef<HTMLDivElement>(null);
  const [thisYear, thisMonth] = [today.getFullYear(), today.getMonth() + 1];

  useEffect(() => {
    const el = cells.current!;
    const on = el.querySelector<HTMLElement>("[aria-pressed=true]") ?? (page === "y" ? el.querySelector<HTMLElement>('[data-pick="2005"]') : el.querySelector<HTMLElement>("[data-pick]"));
    if (!on) return;
    if (page === "y") el.scrollTop = on.offsetTop - el.offsetTop - 96;
    on.focus({ preventScroll: true });
  }, [page]);

  const pick = (v: number) => {
    const next = { ...want, [page]: v };
    // A day that the new month, or this year so far, does not have is asked for again.
    if (page !== "d" && next.y && next.m && next.d && next.d > daysIn(next.y, next.m)) delete next.d;
    if (next.y === thisYear && next.m && next.m > thisMonth) {
      delete next.m;
      delete next.d;
    }
    setWant(next);
    if (page === "d") return onPick(next as Day);
    setPage(page === "y" ? "m" : "d");
    if (!lessMotion()) gsap.fromTo(cells.current, { opacity: 0, x: 14 }, { opacity: 1, x: 0, duration: 0.2, ease: "power3.out", clearProps: "opacity,transform" });
  };

  const tabs = [
    { id: "y" as const, text: want.y ?? "Year", on: true },
    { id: "m" as const, text: want.m ? MONTHS[want.m - 1] : "Month", on: Boolean(want.y) },
    { id: "d" as const, text: want.d ?? "Day", on: Boolean(want.y && want.m) },
  ];
  const count = page === "y" ? thisYear - FIRST_YEAR + 1 : page === "m" ? 12 : daysIn(want.y!, want.m!);
  const row = page === "d" ? 7 : 4;
  return (
    <>
      <div className="wl__pages">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-current={t.id === page || undefined} disabled={!t.on} onClick={() => setPage(t.id)}>{t.text}</button>
        ))}
      </div>
      <div ref={cells} className="wl__cells" data-row={row}>
        {Array.from({ length: count }, (_, i) => {
          const v = page === "y" ? FIRST_YEAR + i : i + 1;
          const ahead = want.y === thisYear && (page === "m" ? v > thisMonth : page === "d" && want.m === thisMonth && v > today.getDate());
          return (
            <button key={`${page}${v}`} type="button" tabIndex={-1} data-pick={v} className="wl__cell" aria-label={page === "m" ? MONTHS[i] : undefined} aria-pressed={want[page] === v} disabled={ahead} onClick={() => pick(v)}>
              {page === "m" ? MONTHS[i].slice(0, 3) : v}
            </button>
          );
        })}
      </div>
    </>
  );
}
