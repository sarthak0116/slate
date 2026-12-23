"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, apiFetch, apiText } from "@/lib/api";
import {
  bulletText,
  changeLine,
  lineKind,
  markSkills,
  movedUp,
  STATUS_LABEL,
  type DraftDto,
  type RewordingDto,
} from "@/lib/drafts";
import type { Mood } from "@/lib/chalk";
import type { Resume } from "@/lib/resume";
import { Chalk } from "../../Chalk";
import { AccountOnly } from "../AccountOnly";

type Suggestion = { line: string; state: "busy" } | { line: string; state: "ready"; found: RewordingDto } | { line: string; state: "failed"; message: string };

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const failure = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** One draft: the page as the employer will see it, with notes in its margin. Every change is a new version. */
export function DraftEditor({
  id,
  token,
  guest,
  initial,
  fetchResume,
  onChanged,
}: {
  id: string;
  token: string;
  guest: boolean;
  initial: DraftDto | null;
  fetchResume: (id: string) => Promise<Resume>;
  /** A new version was saved (or approved): show it. */
  onChanged: (draft: DraftDto) => void;
}) {
  const [draft, setDraft] = useState<DraftDto | null | "failed">(initial);
  const [source, setSource] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // what is being saved, for the button that started it
  const [error, setError] = useState<string | null>(null);

  // The editor is keyed by person and draft id, so an answer that lands after a change of either is never shown.
  useEffect(() => {
    let live = true;
    if (!initial) {
      apiFetch<DraftDto>(`/v1/drafts/${id}`, token).then(
        (d) => live && setDraft(d),
        () => live && setDraft("failed"),
      );
    }
    return () => {
      live = false;
    };
  }, [id, token, initial]);

  const resumeId = draft && draft !== "failed" ? draft.resumeId : null;
  useEffect(() => {
    let live = true;
    if (resumeId) fetchResume(resumeId).then((r) => live && setSource(r.sourceText), () => {}); // only for "moved up"
    return () => {
      live = false;
    };
  }, [resumeId, fetchResume]);

  if (draft === null) return <div className="draft" aria-busy="true" aria-label="Loading" />;
  if (draft === "failed") {
    return (
      <div className="desk__state" role="alert">
        <Chalk mood="missing" />
        <p>Slate can&apos;t open this draft. It may belong to another account, or the server is unreachable.</p>
        <Link className="btn btn--secondary" href="/app/drafts">
          Your drafts
        </Link>
      </div>
    );
  }

  const save = async (label: string, tailoredResume: string) => {
    setBusy(label);
    setError(null);
    try {
      const next = await apiFetch<DraftDto>(`/v1/drafts/${draft.id}/edit`, token, json({ tailoredResume, coverNote: draft.coverNote }));
      setSelected(null);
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
    try {
      const next = await apiFetch<DraftDto>("/v1/approvals", token, json({ draftId: draft.id, decision: "approve" }));
      setDraft(next); // the same id: the page stays, so it shows the approval itself
      onChanged(next);
    } catch (e) {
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

  const lines = draft.tailoredResume.split("\n");
  const moved = source ? movedUp(draft.tailoredResume, source) : new Set<string>();
  const focus = draft.focusSkills;
  const shown = (skill: string) => markSkills(draft.tailoredResume, [skill]).find((p) => p.skill)?.text ?? skill;
  const wording = suggestion?.line === selected ? suggestion : null;
  // Chalk stands on the margin's first note: reading while Slate works, then what the checks say.
  const mood: Mood =
    busy || wording?.state === "busy" ? "reading"
    : error || wording?.state === "failed" || (wording?.state === "ready" && wording.found.newWords.length > 0) ? "missing"
    : wording?.state === "ready" ? "backed"
    : draft.violations.length > 0 ? "missing"
    : draft.status === "approved" ? "backed"
    : "idle";
  const approvable = draft.violations.length === 0 && draft.status === "draft";

  return (
    <div className="draft">
      <header className="draft__head">
        <div className="draft__title">
          <Link className="draft__back" href="/app/drafts">
            All drafts
          </Link>
          <h1 className="t-h3">
            Resume for {draft.forTitle}
            {draft.forOrganization && <span className="muted">, {draft.forOrganization}</span>}
          </h1>
          <p className="status">
            <i className={`dot ${draft.status === "approved" ? "dot--proved" : "dot--wait"}`} aria-hidden="true" />
            {STATUS_LABEL[draft.status]}
            {draft.parentId && (
              <>
                {" · "}
                <Link href={`/app/drafts?id=${draft.parentId}`}>Previous version</Link>
              </>
            )}
          </p>
        </div>
        <div className="btn-row">
          {draft.status === "approved" ? (
            <button type="button" className="btn btn--primary" onClick={savePdf} disabled={busy !== null}>
              {busy === "pdf" ? "Checking…" : "Save as PDF"}
            </button>
          ) : (
            draft.status === "draft" && (
              <AccountOnly action="Approve">
                <button type="button" className="btn btn--primary" onClick={approve} disabled={!approvable || busy !== null}>
                  {busy === "approve" ? "Approving…" : "Approve this version"}
                </button>
              </AccountOnly>
            )
          )}
        </div>
      </header>
      {error && (
        <p className="role__error draft__error" role="alert">
          {error}
        </p>
      )}

      <div className="draft__body">
        <article className="draft__paper" aria-label="Your draft resume">
          {lines.map((line, i) => {
            const kind = lineKind(line, i);
            if (kind === "gap") return <div key={i} className="dline dline--gap" aria-hidden="true" />;
            const text = line.trim();
            const pieces = markSkills(kind === "bullet" ? bulletText(text) : text, focus).map((p, n) =>
              p.skill ? (
                <mark key={n} className="dline__skill">
                  {p.text}
                </mark>
              ) : (
                p.text
              ),
            );
            const isSelected = selected === text;
            return (
              <button
                key={i}
                type="button"
                className={`dline dline--${kind}${isSelected ? " is-selected" : ""}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelected(isSelected ? null : text);
                  if (suggestion?.line !== text) setSuggestion(null);
                }}
              >
                {moved.has(text) && <span className="dline__moved">Moved up</span>}
                {pieces}
              </button>
            );
          })}
        </article>

        <aside className="draft__notes" aria-label="Notes on this draft">
          <Chalk mood={mood} />
          {selected ? (
            <LineNote
              line={selected}
              suggestion={wording}
              busy={busy}
              onReword={() => reword(selected)}
              onKeep={() => setSuggestion(null)}
              onUse={(next) => save("use", changeLine(draft.tailoredResume, selected, next))}
              onLeaveOut={() => save("leave", changeLine(draft.tailoredResume, selected, null))}
              onClose={() => setSelected(null)}
            />
          ) : (
            <p className="note note--hint">Pick a line on the page to get new wording for it or to leave it out.</p>
          )}

          {focus.length > 0 && (
            <div className="note">
              <p className="note__label">
                <i className="dot dot--proved" aria-hidden="true" />
                Put first for this job
              </p>
              <p>{focus.map(shown).join(", ")}. They lead your skills, and lines that use them lead their section.</p>
              {moved.size > 0 && <p className="note__sub">{moved.size === 1 ? "1 line" : `${moved.size} lines`} moved up.</p>}
            </div>
          )}

          {draft.skillGaps.length > 0 && (
            <div className="note note--missing">
              <p className="note__label">
                <i className="dot dot--missing" aria-hidden="true" />
                Not on your resume
              </p>
              <p>
                {draft.skillGaps.join(", ")}. Slate won&apos;t add {draft.skillGaps.length === 1 ? "it" : "them"}.{" "}
                <Link href="/app/roles">Roles</Link> shows how to get closer.
              </p>
            </div>
          )}

          <div className={draft.violations.length ? "note note--missing" : "note"}>
            <p className="note__label">Checks</p>
            {draft.violations.length === 0 ? (
              <p>
                {draft.claimsChecked.length} {draft.claimsChecked.length === 1 ? "skill" : "skills"} checked against your resume, no
                problems.
              </p>
            ) : (
              <ul className="note__list">
                {draft.violations.map((v, n) => (
                  <li key={n}>
                    {v.line || "This version"}: {v.code.replaceAll("_", " ")}
                    {v.detail && ` (${v.detail})`}
                  </li>
                ))}
              </ul>
            )}
            <p className="note__sub">{draft.honestLimits}</p>
          </div>

          <details className="note">
            <summary className="note__label">Cover note</summary>
            <p className="draft__cover">{draft.coverNote}</p>
          </details>
        </aside>
      </div>

      {draft.status === "approved" && !guest && <PrintSheet lines={lines} focus={focus} />}
    </div>
  );
}

function LineNote({
  line,
  suggestion,
  busy,
  onReword,
  onKeep,
  onUse,
  onLeaveOut,
  onClose,
}: {
  line: string;
  suggestion: Suggestion | null;
  busy: string | null;
  onReword: () => void;
  onKeep: () => void;
  onUse: (next: string) => void;
  onLeaveOut: () => void;
  onClose: () => void;
}) {
  return (
    <div className="note note--selected" role="region" aria-label="The line you picked">
      <p className="note__label">This line</p>
      <p className="note__quote">{line}</p>
      {suggestion?.state === "ready" ? (
        suggestion.found.suggestion.trim() === line.trim() ? (
          <p className="note__sub">Slate has no better wording for this line.</p>
        ) : (
          <>
            <p className="note__label">Suggested wording</p>
            <p className="note__quote note__quote--new">{suggestion.found.suggestion}</p>
            <p className="note__sub">
              {suggestion.found.newWords.length
                ? `Not in your line: ${suggestion.found.newWords.join(", ")}. Use it only if that is true.`
                : "Uses only words from your line."}
            </p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => onUse(suggestion.found.suggestion)} disabled={busy !== null}>
                {busy === "use" ? "Saving…" : "Use this"}
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={onKeep}>
                Keep mine
              </button>
            </div>
          </>
        )
      ) : suggestion?.state === "failed" ? (
        <p className="note__sub" role="alert">
          {suggestion.message}
        </p>
      ) : null}
      {suggestion?.state !== "ready" && (
        <div className="btn-row">
          <button type="button" className="btn btn--secondary btn--sm" onClick={onReword} disabled={suggestion?.state === "busy" || busy !== null}>
            {suggestion?.state === "busy" ? "Finding wording…" : "Suggest new wording"}
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onLeaveOut} disabled={busy !== null}>
            {busy === "leave" ? "Saving…" : "Leave this line out"}
          </button>
        </div>
      )}
      <button type="button" className="note__close" onClick={onClose} aria-label="Close">
        ×
      </button>
    </div>
  );
}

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
