import { isTeamId, maxLives, type GameState } from "@tank/core";
import type { Highlight, HighlightKind } from "./highlights.ts";

export type Award = "ace" | "double" | "revenge" | "longShot" | "tough";
export interface Standing {
  id: string;
  name: string;
  color: string;
  side: string;
  kills: number;
  /** Rounds won so far, by the whole side. */
  wins: number;
  alive: boolean;
  /** At most one per tank. */
  award: Award | null;
}

/** Kills that make somebody the ace of a round. */
const ACE_KILLS = 2;
/** What counts for an award, the rarest first. */
const FEATS = ["double", "revenge", "longShot"] as const satisfies readonly HighlightKind[];

/** Remembers who did something special in the round that is on. */
export class Feats {
  private readonly done = new Map<string, Set<HighlightKind>>();

  clear(): void {
    this.done.clear();
  }

  add({ by, kind }: Pick<Highlight, "by" | "kind">): void {
    const kinds = this.done.get(by) ?? new Set();
    this.done.set(by, kinds.add(kind));
  }

  best(id: string): (typeof FEATS)[number] | null {
    return FEATS.find((kind) => this.done.get(id)?.has(kind)) ?? null;
  }
}

/** The tanks of a finished round, the best first. `winner` is a side. */
export function standingsOf(
  state: GameState,
  wins: Readonly<Record<string, number>>,
  winner: string | null,
  feats: Feats,
): Standing[] {
  const most = Math.max(...state.tanks.map((t) => t.kills));
  const best = state.tanks.filter((t) => t.kills === most);
  const ace = most >= ACE_KILLS && best.length === 1 ? best[0]?.id : null;
  const several = maxLives(state.config) > 1 && !state.ctf;
  const rank = (side: string) => (side === winner ? 0 : isTeamId(side) ? 1 : 2);
  return state.tanks
    .map((t) => ({
      ...{ id: t.id, name: t.name, color: t.color, side: t.side },
      ...{ kills: t.kills, alive: t.alive, wins: wins[t.side] ?? 0 },
      award:
        t.id === ace
          ? ("ace" as const)
          : (feats.best(t.id) ??
            (several && t.alive && t.side === winner && t.lives === 1 ? ("tough" as const) : null)),
    }))
    .toSorted(
      (a, b) =>
        rank(a.side) - rank(b.side) || b.kills - a.kills || Number(b.alive) - Number(a.alive),
    );
}
