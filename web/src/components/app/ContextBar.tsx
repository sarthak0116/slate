"use client";

import Link from "next/link";
import { startTransition, useEffect, useRef, useState } from "react";
import { useAim } from "@/lib/aim";
import { aimLabel, draftHref, type Aim } from "@/lib/desk";
import { useGrow } from "@/lib/grow";
import { usePinnedResume } from "@/lib/pinnedResume";
import type { ResumeListItem } from "@/lib/resume";

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The desk's first row: the pinned resume (a menu of its versions) and the role the person is aiming at. */
export function ContextBar() {
  const pinned = usePinnedResume();
  const list = pinned.state === "ready" ? pinned.list : [];
  const current = pinned.state === "ready" ? list.find((r) => r.id === pinned.pinnedId) : undefined;
  const { aim, setAim } = useAim();

  return (
    <div className="ctx" role="group" aria-label="Resume and role">
      <div className="ctx__item">
        <span className="ctx__label">Resume</span>
        {pinned.state === "ready" && current ? (
          <VersionMenu list={list} current={current} onPick={pinned.pin} />
        ) : (
          <span className="ctx__value">
            {pinned.state === "loading" ? (
              <span className="skel skel--ctx" aria-label="Loading" />
            ) : pinned.state === "error" ? (
              "Can't load"
            ) : (
              "No resume yet"
            )}
          </span>
        )}
      </div>
      <span className="ctx__rule" aria-hidden="true" />
      <div className="ctx__item">
        <span className="ctx__label">Aiming at</span>
        {aim ? (
          <AimMenu aim={aim} onClear={() => setAim(null)} />
        ) : (
          <Link className="ctx__value ctx__none" href="/app/roles">
            No role yet
          </Link>
        )}
      </div>
    </div>
  );
}

/** One of the line's menus: it grows out of its button, moves by arrow keys, and closes on Escape or a press outside. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const mounted = useGrow(open, menu, button);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[aria-checked=true], [role=menuitem]")?.focus();
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length];
      next?.focus();
      e.preventDefault();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return { open, setOpen, root, button, menu, mounted };
}

function AimMenu({ aim, onClear }: { aim: Aim; onClear: () => void }) {
  const { open, setOpen, root, button, menu, mounted } = useMenu();
  const close = () => setOpen(false);
  return (
    <div className="ctx__menu" ref={root}>
      <button ref={button} type="button" className="ctx__pick" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ctx__value">{aimLabel(aim)}</span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {mounted && (
        <div ref={menu} className="ctx__list" role="menu" aria-label="Role you are aiming at" inert={!open}>
          <Link role="menuitem" className="ctx__option" href={draftHref(aim)} onClick={close}>
            Draft my resume for it
          </Link>
          <Link role="menuitem" className="ctx__option" href="/app/interview" onClick={close}>
            Practise for it
          </Link>
          <Link role="menuitem" className="ctx__option" href="/app/roles" onClick={close}>
            Pick another role
          </Link>
          <button
            type="button"
            role="menuitem"
            className="ctx__option ctx__option--new"
            onClick={() => {
              close();
              onClear();
            }}
          >
            Stop aiming at it
          </button>
        </div>
      )}
    </div>
  );
}

function VersionMenu({
  list,
  current,
  onPick,
}: {
  list: ResumeListItem[];
  current: ResumeListItem;
  onPick: (id: string) => void;
}) {
  const { open, setOpen, root, button, menu, mounted } = useMenu();
  // An account can keep more than one resume: then each version also says which resume it belongs to.
  const manyResumes = new Set(list.map((r) => r.rootId)).size > 1;

  return (
    <div className="ctx__menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="ctx__pick"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="ctx__value">
          v{current.version} ({shortDate(current.createdAt)})
        </span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {mounted && (
        <div ref={menu} className="ctx__list" role="menu" aria-label="Resume versions" inert={!open}>
          {list.map((r) => (
            <button
              key={r.id}
              type="button"
              role="menuitemradio"
              aria-checked={r.id === current.id}
              className="ctx__option"
              onClick={() => {
                startTransition(() => onPick(r.id)); // a transition, so the version change fades
                setOpen(false);
                button.current?.focus();
              }}
            >
              {manyResumes && `${r.name ?? "Untitled resume"} · `}v{r.version} · {shortDate(r.createdAt)} · {r.skillCount}{" "}
              {r.skillCount === 1 ? "skill" : "skills"}
            </button>
          ))}
          <Link role="menuitem" className="ctx__option ctx__option--new" href="/app/resume?new=1" onClick={() => setOpen(false)}>
            Upload a new resume
          </Link>
        </div>
      )}
    </div>
  );
}
