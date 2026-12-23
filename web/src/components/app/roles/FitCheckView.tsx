"use client";

import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useChalkMood, type Mood } from "@/lib/chalk";
import { VERDICT_LABEL, VERDICT_ORDER, type FitCheckDto, type Mark } from "@/lib/roles";
import { checkFit } from "@/lib/useRoles";

const MARK: Record<Mark, { sign: string; label: string }> = {
  met: { sign: "✓", label: "Met" },
  unproven: { sign: "!", label: "Listed, not shown in use" },
  missing: { sign: "✕", label: "Missing" },
  unknown: { sign: "·", label: "Slate can't check this" },
};

const FIX_KIND = { resume_fix: "resume fix", learn: "learn", apply: "apply" } as const;

const SHOWS: Record<FitCheckDto["verdict"], Mood> = { strong_fit: "backed", worth_applying: "backed", stretch: "idle", not_yet: "missing", unclear: "waiting" };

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

  if (!loaded || loaded.key !== key) {
    return (
      <div className="fitcheck" aria-busy="true">
        <span className="skel skel--title" />
        <span className="skel skel--meta" />
      </div>
    );
  }
  if ("error" in loaded) return <p className="muted">{loaded.error}</p>;
  const fit = loaded.fit;
  const minimum = fit.requirements.filter((r) => r.kind === "minimum");
  const preferred = fit.requirements.filter((r) => r.kind === "preferred");
  let i = 0;
  const rise = (extra = "") => ({ className: `arrive ${extra}`.trim(), style: { "--i": i++ } as React.CSSProperties });

  return (
    <div className="fitcheck">
      {fit.verdict === "unclear" && (
        <p {...rise("holdback holdback--neutral")}>
          <b>Slate couldn&apos;t find requirements it can check in this posting.</b> It names no skills from
          Slate&apos;s list, years of experience or degree. Read the posting yourself, or paste a fuller
          description.
        </p>
      )}
      <div {...rise()} hidden={fit.verdict === "unclear"}>
        <p className="fitcheck__verdict">
          <b>{VERDICT_LABEL[fit.verdict]}</b>
          <span className="muted">
            {" "}
            You meet {fit.minimumMet} of {fit.minimumTotal} minimum qualifications
            {fit.preferredTotal > 0 && ` and ${fit.preferredMet} of ${fit.preferredTotal} preferred`}.
          </span>
        </p>
        <ol className="scale" aria-label="Fit scale">
          {VERDICT_ORDER.map((v) => (
            <li key={v} aria-current={v === fit.verdict ? "true" : undefined}>
              {VERDICT_LABEL[v]}
            </li>
          ))}
        </ol>
      </div>
      {fit.holdingBack && (
        <p {...rise("holdback")}>
          <b>What&apos;s holding you back:</b> {fit.holdingBack}
        </p>
      )}
      <div className="fitcheck__cols">
        <div {...rise()}>
          <Checklist title={`Minimum qualifications · ${fit.minimumMet} of ${fit.minimumTotal}`} items={minimum} />
          {preferred.length > 0 && (
            <Checklist title={`Preferred · ${fit.preferredMet} of ${fit.preferredTotal}`} items={preferred} />
          )}
        </div>
        <div {...rise()}>
          <h4 className="chips__h">How to get closer</h4>
          {fit.fixes.length === 0 ? (
            <p className="muted t-small">Nothing to fix: apply.</p>
          ) : (
            <ol className="steps">
              {fit.fixes.map((f, n) => (
                <li key={n} className="step">
                  <span className="step__n">{n + 1}</span>
                  <div className="step__body">
                    <span className="step__title">
                      {f.title} <span className="kind">{FIX_KIND[f.kind]}</span>
                      {f.etaWeeks ? <span className="muted"> · {f.etaWeeks} {f.etaWeeks === 1 ? "week" : "weeks"}</span> : null}
                    </span>
                    <span className="step__detail">{f.detail}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <p {...rise("fitcheck__note")}>
        {fit.note}
      </p>
    </div>
  );
}

function Checklist({ title, items }: { title: string; items: FitCheckDto["requirements"] }) {
  return (
    <div className="checklist">
      <h4 className="chips__h">{title}</h4>
      <ul>
        {items.map((r, n) => (
          <li key={n} className="req" data-mark={r.mark}>
            <span className="req__mark" aria-label={MARK[r.mark].label} title={MARK[r.mark].label}>
              {MARK[r.mark].sign}
            </span>
            <div>
              {r.text}
              {r.mark === "met" && r.resumeEvidence && <div className="req__quote">your resume: “{r.resumeEvidence}”</div>}
              {r.mark === "unproven" && <div className="req__quote">you list it, but no line shows you used it</div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
