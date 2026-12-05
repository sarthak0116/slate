"use client";

import { useState } from "react";
import { Segmented } from "./Segmented";

const EVIDENCE = [
  { skill: "Python", line: "Skills: Python, SQL, Excel, Git" },
  { skill: "SQL", line: "Built a SQL dashboard for hostel mess costs" },
  { skill: "Excel", line: "Skills: Python, SQL, Excel, Git" },
  { skill: "Git", line: "Skills: Python, SQL, Excel, Git" },
  { skill: "Communication", line: "Ran communication for the college tech fest" },
];
const RESUME = EVIDENCE.map((e) => e.skill);

const ROLES = [
  { value: "da", label: "Data Analyst", skills: ["Python", "SQL", "Excel", "Statistics"] },
  { value: "be", label: "Backend Intern", skills: ["Python", "FastAPI", "PostgreSQL", "Git"] },
  { value: "fe", label: "Frontend Developer", skills: ["JavaScript", "React", "TypeScript", "CSS"] },
  { value: "ml", label: "ML Engineer", skills: ["Python", "PyTorch", "Statistics", "SQL"] },
  { value: "ba", label: "Business Analyst", skills: ["SQL", "Excel", "Communication", "Tableau"] },
];

export function FitDemo() {
  const [role, setRole] = useState("da");
  const job = ROLES.find((r) => r.value === role)!;
  const have = job.skills.filter((s) => RESUME.includes(s));
  const miss = job.skills.filter((s) => !RESUME.includes(s));
  const reason = have.length
    ? `Matches ${have.length} of ${job.skills.length} required skills: ${have.join(", ")}.${miss.length ? ` Missing: ${miss.join(", ")}.` : ""}`
    : `Matches none of the ${job.skills.length} required skills. Missing: ${miss.join(", ")}.`;

  return (
    <div className="fit">
      <div className="panel">
        <div className="panel-title">Sample resume</div>
        <div className="panel-note">Skills Slate found, each linked to a line in the resume.</div>
        <ul className="evidence">
          {EVIDENCE.map((e) => (
            <li key={e.skill}>
              <span><span className={`chip ${job.skills.includes(e.skill) ? "have" : ""}`}>{e.skill}</span></span>
              <q>{e.line}</q>
            </li>
          ))}
        </ul>
      </div>
      <div className="panel">
        <div className="panel-title">Pick a role</div>
        <Segmented name="role" legend="Role to compare against" options={ROLES} value={role} onChange={setRole} />
        <div className="meter" aria-live="polite">
          <div className="meter-row">
            <span className="meter-figure">{have.length} of {job.skills.length}</span>
            <span className="panel-note">required skills</span>
          </div>
          <div className="meter-track">
            <div className="meter-fill" style={{ "--fill": have.length / job.skills.length } as React.CSSProperties} />
          </div>
          <p className="reason">{reason}</p>
          <div className="chips">
            {have.map((s) => <span key={s} className="chip have">{s}</span>)}
            {miss.map((s) => <span key={s} className="chip miss">{s}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}
