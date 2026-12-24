import { isTeamId, leader } from "@tank/core";
import type { GameState, MatchState, RoundOutcome, Tank } from "@tank/core";
import { vi } from "../i18n/vi.ts";

/** Format seconds as mm:ss.d. */
export function formatTime(seconds: number): string {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  const s = (tenths % 600) / 10;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

export interface Summary {
  title: string;
  detail: string;
  /** Colour of the winning tank, or null when nobody won. */
  color: string | null;
}

const sum = (tanks: readonly Tank[]) => tanks.reduce((n, t) => n + t.kills, 0);

/** Text of the end-of-round panel. */
export function summarize(
  state: GameState,
  match: Pick<MatchState, "wins" | "target">,
  outcome: RoundOutcome,
  champion: string | null,
): Summary {
  const { survival } = state;
  const me = survival && state.tanks.find((t) => t.botId === null);
  if (me)
    return {
      title: vi.survival.over(survival.wave),
      detail: vi.over.winDetail(me.kills, formatTime(state.time)),
      color: me.color,
    };
  const { ctf } = state;
  if (ctf) {
    const side = leader(ctf);
    const crew = state.tanks.filter((t) => t.side === side);
    const names = side ? [crew.map((t) => t.name).join(" và ")] : [];
    return {
      title: side ? vi.over.win(vi.teams[side]) : vi.over.timeout,
      detail: [vi.ctf.detail(ctf.score.A, ctf.score.B), ...names].join(" · "),
      color: crew[0]?.color ?? null,
    };
  }
  const alive = state.tanks.filter((t) => t.alive);
  // The champion need not have survived this round: the last opponent may have left the match.
  const winner =
    outcome === "win" ? (state.tanks.find((t) => t.side === champion) ?? alive[0]) : undefined;
  if (winner) {
    const { side } = winner;
    const crew = state.tanks.filter((t) => t.side === side);
    const [name, detailOfRound] = isTeamId(side)
      ? [
          vi.teams[side],
          vi.over.teamDetail(
            crew.map((t) => t.name),
            sum(crew),
            formatTime(state.time),
          ),
        ]
      : [winner.name, vi.over.winDetail(winner.kills, formatTime(state.time))];
    const detail =
      champion === null
        ? detailOfRound
        : vi.over.championDetail(match.wins[winner.side] ?? 0, match.target);
    const title = champion === null ? vi.over.win(name) : vi.over.champion(name);
    return { title, detail, color: winner.color };
  }
  const top = state.tanks.toSorted((a, b) => b.kills - a.kills)[0];
  const parts = [
    ...(alive.length ? [vi.over.survivors(alive.map((t) => t.name))] : []),
    ...(top && top.kills > 0 ? [vi.over.topKiller(top.name, top.kills)] : []),
  ];
  return {
    title: outcome === "draw" ? vi.over.draw : vi.over.timeout,
    detail: parts.join(" · "),
    color: null,
  };
}
