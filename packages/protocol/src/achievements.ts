/** What a person has done in online matches they played to the end. */
export interface PlayerTotals {
  matches: number;
  wins: number;
  kills: number;
  /** Different days, in Vietnam, with at least one match. */
  days: number;
}

/** Earned when the total reaches the goal, and for good: totals only ever grow. */
export const ACHIEVEMENTS = [
  { id: "kills10", stat: "kills", goal: 10 },
  { id: "kills50", stat: "kills", goal: 50 },
  { id: "kills200", stat: "kills", goal: 200 },
  { id: "wins1", stat: "wins", goal: 1 },
  { id: "wins10", stat: "wins", goal: 10 },
  { id: "wins50", stat: "wins", goal: 50 },
  { id: "days3", stat: "days", goal: 3 },
  { id: "days7", stat: "days", goal: 7 },
  { id: "days30", stat: "days", goal: 30 },
  { id: "matches20", stat: "matches", goal: 20 },
  { id: "matches100", stat: "matches", goal: 100 },
] as const satisfies readonly { id: string; stat: keyof PlayerTotals; goal: number }[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]["id"];

export function hasEarned(id: AchievementId, totals: PlayerTotals): boolean {
  return ACHIEVEMENTS.some((a) => a.id === id && totals[a.stat] >= a.goal);
}
