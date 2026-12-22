import {
  hashState,
  MatchRecorder,
  RULES_VERSION,
  type GameConfig,
  type MapStyle,
  type MatchEvent,
  type MatchRecord,
  type TankInput,
} from "@tank/core";

/** The daily challenge: the same rounds for everybody, once per Vietnamese day. */
export const DAILY = {
  rounds: 5,
  bots: 5,
  /** The tank of the player. */
  me: "p1",
  pointsPerWin: 3,
  attempts: 10,
  /** Longest possible run: five times the countdown, the time limit and the end, in ticks. */
  maxTicks: 5 * 5700,
  /** Changes of the buttons in a run; far more than fingers can do. */
  maxInputs: 10_000,
} as const;

export interface DailyChallenge {
  /** Like "2026-12-24". */
  day: string;
  seed: number;
  config: GameConfig;
  /** `RULES_VERSION` of the service; a page with another one cannot take part. */
  rules: number;
}

/** What a player hands in: buttons, not a score. The service plays them again. */
export interface DailyRun {
  day: string;
  rules: number;
  ticks: number;
  /** One number per change of the buttons: `tick * 8 + buttons`. */
  inputs: number[];
  /** Fingerprint of the last state, to tell a broken replay from a bad player. */
  hash: string;
}

export interface DailyScore {
  points: number;
  wins: number;
  kills: number;
  ticks: number;
}

export interface DailyRow extends DailyScore {
  id: string;
  name: string;
  rank: number;
}

export interface DailyBoard {
  day: string;
  rows: DailyRow[];
}

/** Answer to a run. */
export interface DailyVerdict {
  score: DailyScore;
  best: DailyScore;
  /** Place of `best` today. */
  rank: number;
  attemptsLeft: number;
}

const VIETNAM = 7 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;

/** The date in Vietnam, which has no summer time. */
export function vietnamDay(now: Date): string {
  return new Date(now.getTime() + VIETNAM).toISOString().slice(0, 10);
}

export function dailyConfig(day: string): GameConfig {
  const maps: readonly MapStyle[] = ["mixed", "open", "maze"];
  return {
    ...{ rules: "arcade", mode: "ffa", control: "spin", difficulty: "normal", items: true },
    map: maps[Math.floor(Date.parse(day) / DAY) % maps.length] ?? "mixed",
    bots: DAILY.bots,
    ghosts: false,
    humans: [{ id: DAILY.me, name: "Bạn", color: "#ffc815" }],
  };
}

/** Keeps the score of a run from its events. */
export class DailyTally {
  rounds = 0;
  wins = 0;
  kills = 0;

  watch(events: readonly MatchEvent[]): void {
    for (const e of events)
      if (e.type === "tankKilled" && e.by === DAILY.me && e.tank !== DAILY.me) this.kills++;
      else if (e.type === "roundOver") {
        this.rounds++;
        if (e.winner === DAILY.me) this.wins++;
      }
  }

  score(ticks: number): DailyScore {
    const { wins, kills } = this;
    return { points: wins * DAILY.pointsPerWin + kills, wins, kills, ticks };
  }
}

export function packRun(day: string, record: MatchRecord, hash: string): DailyRun {
  const bits = ({ move, fire, item }: TankInput) => +move | (+fire << 1) | (+item << 2);
  return {
    ...{ day, rules: record.version, ticks: record.ticks, hash },
    inputs: record.inputs.map(([tick, , input]) => tick * 8 + bits(input)),
  };
}

/** Play a run again by our own set-up. Null when it is not what it claims to be. */
export function judgeRun(
  { config, seed }: Pick<DailyChallenge, "config" | "seed">,
  run: DailyRun,
): DailyScore | null {
  if (run.rules !== RULES_VERSION || run.ticks > DAILY.maxTicks) return null;
  const recorder = new MatchRecorder(config, 0, seed, DAILY.maxTicks + 1);
  const tally = new DailyTally();
  let input: TankInput = { move: false, fire: false, item: false };
  let next = 0;
  for (let tick = 1; tick <= run.ticks; tick++) {
    if (tally.rounds >= DAILY.rounds) return null; // goes on after the end
    const change = run.inputs[next];
    if (change !== undefined && Math.floor(change / 8) === tick) {
      input = { move: !!(change & 1), fire: !!(change & 2), item: !!(change & 4) };
      next++;
    }
    tally.watch(recorder.step({ [DAILY.me]: input }));
  }
  const complete = tally.rounds === DAILY.rounds && next === run.inputs.length;
  return complete && hashState(recorder.match.game) === run.hash ? tally.score(run.ticks) : null;
}
