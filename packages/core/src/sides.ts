import type { GameConfig, GameMode, GameState, Tank } from "./types.ts";

/** The two sides of a team game. In a free-for-all every tank is a side of its own. */
export const TEAMS = ["A", "B"] as const;
export type TeamId = (typeof TEAMS)[number];

export function isTeamId(raw: unknown): raw is TeamId {
  return (TEAMS as readonly unknown[]).includes(raw);
}

/** Whether tanks fight side by side in this mode, two against two. */
export function hasTeams(mode: GameMode | undefined): boolean {
  return mode === "teams" || mode === "ctf";
}

export function areFoes(a: Pick<Tank, "side">, b: Pick<Tank, "side">): boolean {
  return a.side !== b.side;
}

/** Whether `owner`'s weapons leave `t` alone: on the same side, but not the owner itself. */
export function isSpared(state: GameState, t: Tank, owner: string): boolean {
  if (t.id === owner || t.side === t.id) return false;
  return state.tanks.find((o) => o.id === owner)?.side === t.side;
}

/** Sides that still have a tank in the round. */
export function livingSides(state: GameState): Set<string> {
  return new Set(state.tanks.filter((t) => t.alive).map((t) => t.side));
}

/** Hands out sides one tank after the other: the wanted one, or the one with fewer tanks. */
export function sidePicker(config: GameConfig): (id: string, wanted?: TeamId) => string {
  if (!hasTeams(config.mode)) return (id) => id;
  const size = { A: 0, B: 0 };
  // People who chose are counted first, whatever the order in which the tanks are set up.
  for (const h of config.humans) if (h.side) size[h.side]++;
  return (_, wanted) => {
    if (wanted) return wanted;
    const side = size.A <= size.B ? "A" : "B";
    size[side]++;
    return side;
  };
}
