/** The example resume every scene reads. Fictional person; the same facts everywhere on the page. */
export const PERSON = { name: "Aarav Mehta", line: "aarav@example.com, Indore" };

export type ResumeLine = { text: string; kind: "head" | "body"; skills?: string[] };

export const RESUME_LINES: ResumeLine[] = [
  { text: "Education", kind: "head" },
  { text: "B.Tech, Computer Science, 2026", kind: "body" },
  { text: "Experience", kind: "head" },
  { text: "Intern, ExampleCo (3 months)", kind: "body" },
  { text: "Built a SQL dashboard for mess costs", kind: "body", skills: ["SQL"] },
  { text: "Cleaned survey data in Excel", kind: "body", skills: ["Excel"] },
  { text: "Projects", kind: "head" },
  { text: "Placement tracker in Python and Git", kind: "body", skills: ["Python", "Git"] },
  { text: "Ran communication for the tech fest", kind: "body", skills: ["Communication"] },
  { text: "Skills", kind: "head" },
  { text: "Python, SQL, Excel, Git", kind: "body" },
];

export const FOUND = ["SQL", "Excel", "Python", "Git", "Communication"] as const;

export const ROLES = [
  { id: "da", label: "Data Analyst", skills: ["Python", "SQL", "Excel", "Statistics"] },
  { id: "be", label: "Backend Intern", skills: ["Python", "FastAPI", "PostgreSQL", "Git"] },
  { id: "ba", label: "Business Analyst", skills: ["SQL", "Excel", "Communication", "Tableau"] },
] as const;

export type RoleId = (typeof ROLES)[number]["id"];

export function fitFor(roleId: RoleId) {
  const role = ROLES.find((r) => r.id === roleId)!;
  const have = role.skills.filter((s) => (FOUND as readonly string[]).includes(s));
  const miss = role.skills.filter((s) => !(FOUND as readonly string[]).includes(s));
  const reason = `Matches ${have.length} of ${role.skills.length} required skills: ${have.join(", ")}.${
    miss.length ? ` Missing: ${miss.join(", ")}.` : ""
  }`;
  return { role, have, miss, reason };
}
