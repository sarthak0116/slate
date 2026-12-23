"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useChalkMood, type Mood } from "@/lib/chalk";
import { VERDICT_LABEL, VERDICT_ORDER, type FitCheckDto, type Mark } from "@/lib/roles";
import { checkFit } from "@/lib/useRoles";
import { Marked } from "../../Marks";
import { Cross, Rule, Scribble, Tick } from "../Chalked";

const MARK: Record<Mark, string> = { met: "Met", unproven: "Listed, not shown in use", missing: "Missing", unknown: "Slate can't check this" };

const FIX_KIND = { resume_fix: "a resume fix", learn: "to learn", apply: "apply" } as const;

const SHOWS: Record<FitCheckDto["verdict"], Mood> = { strong_fit: "backed", worth_applying: "backed", stretch: "idle", not_yet: "missing", unclear: "waiting" };

/** The posting's and the resume's lines without their list marks. */
const plain = (text: string) => text.replace(/(^|")[-•*▪]\s+/g, "$1");

type Loaded = { key: string; fit: FitCheckDto } | { key: string; error: string };

/** A job the person added, checked against its own requirements: verdict, blockers, checklist, fixes. */
export function FitCheckView({ token, targetId, resumeId }: { token: string; targetId: string; resumeId: string }) {
  const key = `${targetId}:${resumeId}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let live = true;
    checkFit(token, targetId, resumeId).then(
      (fit) => live && setLoaded({ key, fit }),
      (e: unknown) => live && setLoaded({ key, error: e instanceof ApiError ? e.message : "Slate couldn't check this." }),
    );
    return () => {
      live = false;
    };
  }, [token, targetId, resumeId, key]);

  useChalkMood(!loaded || loaded.key !== key ? "reading" : "fit" in loaded ? SHOWS[loaded.fit.verdict] : "missing");

  if (!loaded || loaded.key !== key) return <div aria-busy="true" aria-label="Checking your fit"><Scribble /></div>;
  if ("error" in loaded) return <p className="is-bad">{loaded.error}</p>;
  const fit = loaded.fit;
  const minimum = fit.requirements.filter((r) => r.kind === "minimum");
  const preferred = fit.requirements.filter((r) => r.kind === "preferred");

  return (
    <div className="late">
      {fit.verdict === "unclear" ? (
        <p className="slab__lead">
          <b>Slate couldn&apos;t find requirements it can check in this posting.</b> It names no skills from Slate&apos;s list, years of
          experience or degree. Read the posting yourself, or paste a fuller description.
        </p>
      ) : (
        <>
          <ol className="scale" aria-label="Fit scale">
            {VERDICT_ORDER.map((v) => (
              <li key={v} aria-current={v === fit.verdict ? "true" : undefined}>
                {v === fit.verdict ? <Marked by="circle">{VERDICT_LABEL[v]}</Marked> : VERDICT_LABEL[v]}
              </li>
            ))}
          </ol>
          <p className="slab__lead">
            You meet {fit.minimumMet} of {fit.minimumTotal} minimum qualifications
            {fit.preferredTotal > 0 && ` and ${fit.preferredMet} of ${fit.preferredTotal} preferred`}.
          </p>
        </>
      )}
      {fit.holdingBack && (
        <p className="holdback">
          <b>What&apos;s holding you back:</b> {plain(fit.holdingBack)}
        </p>
      )}
      {minimum.length > 0 && <Checklist title="Minimum qualifications" items={minimum} />}
      {preferred.length > 0 && <Checklist title="Preferred" items={preferred} />}
      <Rule />
      <section className="bit" aria-labelledby="closer-h">
        <h2 id="closer-h">To get closer</h2>
        {fit.fixes.length === 0 ? (
          <p className="bit__none">Nothing to fix. Apply.</p>
        ) : (
          <ol className="plan">
            {fit.fixes.map((f, n) => (
              <li key={n}>
                <b>{f.title}</b>
                <small>
                  {FIX_KIND[f.kind]}
                  {f.etaWeeks ? `, ${f.etaWeeks} ${f.etaWeeks === 1 ? "week" : "weeks"}` : ""}
                </small>
                <span>{f.detail}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <p className="bit__hint">{fit.note}</p>
    </div>
  );
}

function Checklist({ title, items }: { title: string; items: FitCheckDto["requirements"] }) {
  return (
    <section className="bit">
      <h2>{title}</h2>
      <ul className="asks asks--long">
        {items.map((r, n) => (
          <li key={n} data-mark={r.mark}>
            <span className="asks__mark" role="img" aria-label={MARK[r.mark]} title={MARK[r.mark]}>
              {r.mark === "met" ? <Tick /> : r.mark === "missing" ? <Cross /> : r.mark === "unproven" ? "!" : "?"}
            </span>
            <span className="asks__what">{r.text}</span>
            {r.mark === "met" && r.resumeEvidence && <span className="asks__proof"><span className="sr-only">Your resume: </span>{plain(r.resumeEvidence)}</span>}
            {r.mark === "unproven" && <span className="asks__proof">You list it, but no line shows you used it</span>}
            {r.mark === "missing" && <span className="asks__proof is-bad">Not on your resume</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
