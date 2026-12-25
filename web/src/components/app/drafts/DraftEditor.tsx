"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ApiError, apiFetch, apiText } from "@/lib/api";
import { bulletText, changeLine, lineKind, markSkills, movedUp, type DraftDto, type RewordingDto } from "@/lib/drafts";
import type { Mood } from "@/lib/chalk";
import { lessMotion } from "@/lib/grow";
import { skillName, type Resume } from "@/lib/resume";
import { AccountOnly } from "../AccountOnly";
import { Cross, Rule, Tick } from "../Chalked";
import { paperKind, Words } from "../Sheet";
import { Slate } from "../Slate";
import { LineBoard, type Suggestion } from "./LineBoard";
import { Stamp, type StampHand } from "./Stamp";

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const failure = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** Brings the open draft's tab into the row, when there are more of them than fit. */
const inView = (tab: HTMLAnchorElement | null) => {
  const row = tab?.parentElement;
  if (row) row.scrollLeft = tab.offsetLeft - row.offsetLeft - 26;
};

/** One draft: the page as the employer will see it, and what Slate says about it on the slate. Every change is a new
 *  version of the same draft. */
export function DraftEditor({ draft, before, tabs, tab, token, guest, fetchResume, onChanged }: {
  draft: DraftDto;
  /** The version this one was edited from. */
  before: DraftDto | null;
  /** The newest version of each draft, and which of them this is. */
  tabs: DraftDto[];
  tab: string;
  token: string;
  guest: boolean;
  fetchResume: (id: string) => Promise<Resume>;
  /** A new version was saved (or approved): show it. */
  onChanged: (draft: DraftDto) => void;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null); // the line picked: by its place, for two can say the same
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // what is being saved, for the button that started it
  const [error, setError] = useState<string | null>(null);
  const [openedAs] = useState(draft.id);
  const [justApproved, setJustApproved] = useState<string | false>(false);
  const stamp = useRef<StampHand>(null);

  const { resumeId } = draft;
  useEffect(() => {
    let live = true;
    fetchResume(resumeId).then((r) => live && setSource(r.sourceText), () => {}); // only for "moved up"
    return () => {
      live = false;
    };
  }, [resumeId, fetchResume]);

  const lines = draft.tailoredResume.split("\n");
  const selected = at === null ? null : lines[at]?.trim() || null;

  const pick = (i: number | null) => {
    setAt(i);
    setError(null);
    if (i === null || suggestion?.line !== lines[i].trim()) setSuggestion(null);
  };

  const save = async (label: string, tailoredResume: string) => {
    setBusy(label);
    setError(null);
    try {
      const next = await apiFetch<DraftDto>(`/v1/drafts/${draft.id}/edit`, token, json({ tailoredResume, coverNote: draft.coverNote }));
      setAt(null);
      setSuggestion(null);
      onChanged(next);
    } catch (e) {
      setError(failure(e, "Slate couldn't save that change."));
    } finally {
      setBusy(null);
    }
  };

  const reword = async (line: string) => {
    setSuggestion({ line, state: "busy" });
    try {
      const found = await apiFetch<RewordingDto>(`/v1/drafts/${draft.id}/reword`, token, json({ line }));
      setSuggestion((s) => (s?.line === line ? { line, state: "ready", found } : s));
    } catch (e) {
      const message = failure(e, "Slate couldn't suggest new wording.");
      setSuggestion((s) => (s?.line === line ? { line, state: "failed", message } : s));
    }
  };

  const approve = async () => {
    setBusy("approve");
    setError(null);
    stamp.current?.lift();
    try {
      const next = await apiFetch<DraftDto>("/v1/approvals", token, json({ draftId: draft.id, decision: "approve" }));
      await stamp.current?.hit();
      setAt(null);
      setJustApproved(next.id);
      onChanged(next);
    } catch (e) {
      stamp.current?.back();
      setError(failure(e, "Slate couldn't approve this version."));
    } finally {
      setBusy(null);
    }
  };

  const savePdf = async () => {
    setBusy("pdf");
    setError(null);
    try {
      // The server re-runs every check on this exact version before it allows an export.
      await apiText(`/v1/drafts/${draft.id}/export`, token);
      window.print();
    } catch (e) {
      setError(failure(e, "Slate couldn't check this version for export."));
    } finally {
      setBusy(null);
    }
  };

  const moved = source ? movedUp(draft.tailoredResume, source) : new Set<string>();
  const focus = draft.focusSkills;
  const had = draft.id !== openedAs && before ? new Set(before.tailoredResume.split("\n").map((l) => l.trim())) : null;
  const approved = draft.status === "approved";
  const wording = suggestion?.line === selected ? suggestion : null;
  const mood: Mood =
    busy || wording?.state === "busy" ? "reading"
    : error || wording?.state === "failed" || (wording?.state === "ready" && wording.found.newWords.length > 0) ? "missing"
    : wording?.state === "ready" ? "backed"
    : draft.violations.length > 0 ? "missing"
    : approved ? "backed"
    : "idle";

  return (
    <div className="drafts" data-picked={selected !== null || undefined}>
      <div className="draft">
        <h1 className="sr-only">Resume for {draft.forTitle}{draft.forOrganization && `, ${draft.forOrganization}`}</h1>
        <nav className="sheets" aria-label="Your drafts">
          {tabs.map((d) => (
            <Link key={d.id} ref={d.id === tab ? inView : undefined} href={`/app/drafts?id=${d.id}`} aria-current={d.id === tab ? "page" : undefined} scroll={false}>
              <b>{d.forTitle}</b>
              <span>
                {d.forOrganization}
                {d.status === "approved" && <>{d.forOrganization && ", "}approved</>}
              </span>
            </Link>
          ))}
        </nav>
        <article className="paper draft__paper" aria-label="Your draft resume">
          {lines.map((line, i) => {
            const kind = paperKind(line, i);
            if (kind === "gap") return <div key={i} className="pl pl--gap" aria-hidden="true" />;
            const text = line.trim();
            const isSelected = at === i;
            return (
              <button
                key={`${i}:${text}`}
                type="button"
                className={`pl pl--${kind}${isSelected ? " is-selected" : ""}`}
                aria-pressed={isSelected}
                data-moved={moved.has(text) || undefined}
                data-new={(had && !had.has(text)) || undefined}
                data-leaving={(isSelected && busy === "leave") || undefined}
                onClick={(e) => {
                  pick(isSelected ? null : i);
                  // In one column the slate comes up over the page, so the line goes to the top.
                  if (!isSelected && matchMedia("(max-width: 980px)").matches) e.currentTarget.scrollIntoView({ block: "start", behavior: lessMotion() ? "auto" : "smooth" });
                }}
              >
                {moved.has(text) && <span className="pl__moved">Moved up</span>}
                <Words line={line} kind={kind} skills={focus} n={i} />
              </button>
            );
          })}
          <footer className="draft__foot">
            <div>
              <p>
                {!approved && <b>{draft.status === "rejected" ? "Rejected" : "Not approved yet"}</b>}
                {approved ? "Change a line, and it needs approving again." : "A PDF needs your approval first."}
              </p>
              {draft.status === "draft" && (
                <AccountOnly action="Approve">
                  <button type="button" className="sl-btn sl-btn--ink" onClick={approve} disabled={draft.violations.length > 0 || busy !== null}>
                    {busy === "approve" ? "Approving…" : "Approve this version"}
                  </button>
                </AccountOnly>
              )}
            </div>
            {draft.status !== "rejected" && <Stamp ref={stamp} approved={approved} disabled={guest || draft.violations.length > 0 || busy !== null} onPress={approve} />}
          </footer>
        </article>
      </div>

      {selected && at !== null ? (
        <LineBoard
          key={at}
          line={selected}
          suggestion={wording}
          mood={mood}
          busy={busy}
          error={error}
          onReword={() => reword(selected)}
          onKeep={() => setSuggestion(null)}
          onUse={(next) => save("use", changeLine(draft.tailoredResume, at, next))}
          onLeaveOut={() => save("leave", changeLine(draft.tailoredResume, at, null))}
          onClose={() => pick(null)}
        />
      ) : (
        <Slate
          key={approved ? "approved" : "draft"}
          className={approved ? "slab--fixed slab--proud" : "slab--fixed"}
          mood={mood}
          joy={justApproved === draft.id && draft.id}
          write={draft.id}
          say={
            approved ? (
              <>
                <h2 className="h1--mid">Approved</h2>
                <p className="slab__lead">
                  This is the version for {draft.forTitle}{draft.forOrganization && ` at ${draft.forOrganization}`}. Slate checks it once more before it makes the PDF.
                </p>
                <div className="slab__row">
                  <button type="button" className="sl-btn sl-btn--big" onClick={savePdf} disabled={busy !== null}>{busy === "pdf" ? "Checking…" : "Save as PDF"}</button>
                  <Link className="sl-btn sl-btn--big sl-btn--line" href="/app/interview">Practise an interview</Link>
                </div>
              </>
            ) : (
              <>
                <h2 className="h1--mid">
                  {focus.length > 0 ? `${list(named(draft).slice(0, 3))} now ${focus.length === 1 ? "comes" : "come"} first` : "This job names no skill on your resume"}
                </h2>
                <p className="slab__lead">
                  {focus.length > 0 && `${focus.length === 1 ? "It leads" : "They lead"} your skills, and lines that use ${focus.length === 1 ? "it" : "them"} lead their section. `}
                  {moved.size > 0 && `${moved.size === 1 ? "1 line" : `${moved.size} lines`} moved up. `}
                  Press a line to get new wording for it, or to leave it out.
                </p>
              </>
            )
          }
        >
          {error && <p className="is-bad" role="alert">{error}</p>}
          <Rule />
          <ul className="notes">
            {draft.skillGaps.length > 0 && (
              <li>
                <Cross />
                <div>
                  <b>{draft.skillGaps.map(skillName).join(", ")}. Slate won&apos;t add {draft.skillGaps.length === 1 ? "it" : "them"}.</b>
                  <p>Not on your resume. <Link href="/app/roles">Roles</Link> shows how to get closer.</p>
                </div>
              </li>
            )}
            {draft.violations.length === 0 ? (
              <li>
                <Tick />
                <div>
                  <b>{draft.claimsChecked.length} {draft.claimsChecked.length === 1 ? "skill" : "skills"} checked against your resume, no problems</b>
                  <details className="cover">
                    <summary>What these checks can&apos;t catch</summary>
                    <p>{draft.honestLimits}</p>
                  </details>
                </div>
              </li>
            ) : (
              draft.violations.map((v, n) => (
                <li key={n}>
                  <Cross />
                  <div>
                    <b>{v.line || "This version"}</b>
                    <p className="is-bad">{v.code.replaceAll("_", " ")}{v.detail && ` (${v.detail})`}</p>
                  </div>
                </li>
              ))
            )}
          </ul>
          <details className="cover">
            <summary className="word">Read the cover note</summary>
            <p>{draft.coverNote}</p>
          </details>
          {draft.parentId && <Link className="word" href={`/app/drafts?id=${draft.parentId}`} scroll={false}>Previous version</Link>}
        </Slate>
      )}

      {approved && !guest && <PrintSheet lines={lines} focus={focus} />}
    </div>
  );
}

/** The skills put first, as the page writes them. */
const named = (draft: DraftDto) => draft.focusSkills.map((skill) => markSkills(draft.tailoredResume, [skill]).find((p) => p.skill)?.text ?? skill);

/** The page "Save as PDF" prints: the draft alone, plain, with the job's skills in bold. Hidden on screen. */
function PrintSheet({ lines, focus }: { lines: string[]; focus: string[] }) {
  return (
    <div className="print-sheet" aria-hidden="true">
      {lines.map((line, i) => {
        const kind = lineKind(line, i);
        if (kind === "gap") return <div key={i} className="pline pline--gap" />;
        const text = kind === "bullet" ? bulletText(line) : line.trim();
        return (
          <div key={i} className={`pline pline--${kind}`}>
            {markSkills(text, focus).map((p, n) => (p.skill ? <b key={n}>{p.text}</b> : p.text))}
          </div>
        );
      })}
    </div>
  );
}
