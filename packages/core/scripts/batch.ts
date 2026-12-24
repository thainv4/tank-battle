import {
  BOTS,
  createGame,
  isTeamId,
  step,
  withBots,
  type ControlMode,
  type Difficulty,
  type GameMode,
  type MapStyle,
  type RulesId,
} from "../src/index.ts";

export interface BatchOptions {
  rules: RulesId;
  mode: Exclude<GameMode, "survival">;
  rounds: number;
  control: ControlMode;
  map: MapStyle;
  difficulty: Difficulty;
  bots: number;
  items: boolean;
  seed: number;
}
export interface BatchResult {
  rounds: number;
  avgSeconds: number;
  avgKills: number;
  draws: number;
  timeouts: number;
  selfKills: number;
  zoneKills: number;
  deaths: number;
  pickups: number;
  /** Rounds won per team, and flags brought home. */
  teams: { A: number; B: number };
  captures: number;
  bots: { name: string; played: number; wins: number; kills: number }[];
}

/** Play `rounds` bot-only rounds with seeds `seed`, `seed + 1`, … and collect statistics. */
export function runBatch(o: BatchOptions): BatchResult {
  const stats = new Map(BOTS.map((b) => [b.id, { name: b.name, played: 0, wins: 0, kills: 0 }]));
  const r = {
    draws: 0,
    timeouts: 0,
    selfKills: 0,
    zoneKills: 0,
    deaths: 0,
    pickups: 0,
    captures: 0,
  };
  const teams = { A: 0, B: 0 };
  let seconds = 0;
  for (let i = 0; i < o.rounds; i++) {
    const s = createGame({ ...o, humans: [] }, o.seed + i);
    while (s.phase === "play")
      for (const e of step(s, withBots(s))) {
        if (e.type === "tankKilled") {
          r.deaths++;
          if (e.cause === "zone") r.zoneKills++;
          else if (e.by === e.tank) r.selfKills++;
        } else if (e.type === "pickupTaken") r.pickups++;
        else if (e.type === "flagCaptured") r.captures++;
        else if (e.type === "roundOver") {
          if (e.outcome === "draw") r.draws++;
          else if (e.outcome === "timeout") r.timeouts++;
          if (isTeamId(e.winner)) teams[e.winner]++;
          const w = e.winner === null ? undefined : stats.get(e.winner);
          if (w) w.wins++;
        }
      }
    seconds += s.time;
    for (const t of s.tanks) {
      const st = stats.get(t.id);
      if (st) {
        st.played++;
        st.kills += t.kills;
      }
    }
  }
  const bots = [...stats.values()];
  return {
    rounds: o.rounds,
    avgSeconds: seconds / o.rounds,
    avgKills: bots.reduce((n, b) => n + b.kills, 0) / o.rounds,
    ...r,
    teams,
    bots,
  };
}
