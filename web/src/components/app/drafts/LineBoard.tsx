"use client";

import { Fragment } from "react";
import type { Mood } from "@/lib/chalk";
import { bulletText, dropped, markSkills, type RewordingDto } from "@/lib/drafts";
import { Marked } from "../../Marks";
import { Scribble, Tick } from "../Chalked";
import { Slate } from "../Slate";

export type Suggestion = { line: string; state: "busy" } | { line: string; state: "ready"; found: RewordingDto } | { line: string; state: "failed"; message: string };

/** One line of the draft on the slate: as it was written, with what the new wording drops struck out, and under it the new
 *  wording, with any word that was not in the line circled. */
export function LineBoard({ line, suggestion, mood, busy, error, onReword, onKeep, onUse, onLeaveOut, onClose }: {
  line: string;
  suggestion: Suggestion | null;
  mood: Mood;
  busy: string | null;
  error: string | null;
  onReword: () => void;
  onKeep: () => void;
  onUse: (next: string) => void;
  onLeaveOut: () => void;
  onClose: () => void;
}) {
  const found = suggestion?.state === "ready" ? suggestion.found : null;
  const better = found && found.suggestion.trim() !== line.trim() ? found : null;
  const leave = (
    <button type="button" className="word" onClick={onLeaveOut} disabled={busy !== null}>
      {busy === "leave" ? "Saving…" : "Leave this line out"}
    </button>
  );
  return (
    <Slate
      className="slab--fixed"
      face="beside"
      mood={mood}
      write={better ? "better" : "line"}
      aria-label="The line you picked"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      say={
        <>
          <h2>You wrote</h2>
          <p className="said" data-write>
            {better
              ? dropped(bulletText(line), bulletText(better.suggestion)).map((w, i) => (
                  <Fragment key={i}>{w.gone ? <Marked by="strike">{w.word}</Marked> : w.word} </Fragment>
                ))
              : bulletText(line)}
          </p>
        </>
      }
    >
      {better && <h2>Slate suggests</h2>}
      {better && (
        <p className="said said--new" data-write>
          {markSkills(bulletText(better.suggestion), better.newWords).map((p, i) => (p.skill ? <Marked key={i} by="circle">{p.text}</Marked> : p.text))}
        </p>
      )}
      {better &&
        (better.newWords.length > 0 ? (
          <p className="holdback is-bad">Not in your line: {better.newWords.join(", ")}. Use it only if that is true.</p>
        ) : (
          <p className="holdback holdback--ok"><Tick /> Uses only words from your line.</p>
        ))}
      {found && !better && <p className="slab__lead">Slate has no better wording for this line.</p>}
      {suggestion?.state === "busy" && <div role="status" aria-label="Finding wording"><Scribble /></div>}
      {(suggestion?.state === "failed" || error) && <p className="is-bad" role="alert">{error ?? (suggestion?.state === "failed" && suggestion.message)}</p>}
      <div className="slab__row" key={better ? "use" : "ask"}>
        {better ? (
          <>
            <button type="button" className="sl-btn" onClick={() => onUse(better.suggestion)} disabled={busy !== null}>{busy === "use" ? "Saving…" : "Use this"}</button>
            <button type="button" className="sl-btn sl-btn--line" onClick={onKeep}>Keep mine</button>
          </>
        ) : (
          !found && (
            <button type="button" className="sl-btn" onClick={onReword} disabled={suggestion?.state === "busy" || busy !== null}>
              {suggestion?.state === "busy" ? "Finding wording…" : "Suggest new wording"}
            </button>
          )
        )}
        {leave}
        <button type="button" className="word" onClick={onClose}>Close</button>
      </div>
    </Slate>
  );
}
