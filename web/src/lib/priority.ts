export type Priority = "high" | "medium" | "low";

/** How urgent a fix is, from the points it could add: 10 or more is high, 5 to 9 medium, under 5 low. */
export function priority(lost: number): Priority {
  return lost >= 10 ? "high" : lost >= 5 ? "medium" : "low";
}
