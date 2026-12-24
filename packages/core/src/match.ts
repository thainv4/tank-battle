import { COUNTDOWN } from "./data/arena.ts";
import { BOTS } from "./data/bots.ts";
import { nextRandom } from "./rng.ts";
import { hasTeams } from "./sides.ts";
import { createGame, forfeitTank, handToBot, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState, HumanSpec, Inputs } from "./types.ts";

/** Game events plus the match flow around the rounds. */
export type MatchEvent =
  | GameEvent
  | { type: "roundStarted" }
  | { type: "countdown"; n: number }
  | { type: "go" }
  /** `winner` is a side, see `Tank.side`. */
  | { type: "matchOver"; winner: string };

/**
 * A whole match: rounds of `game` until a side has won `target` of them (0 = endless).
 * Plain JSON like `GameState`: the same seed and inputs replay the same match.
 */
export interface MatchState {
  config: GameConfig;
  target: number;
  /** Seeds the next round. */
  rng: number;
  round: number;
  /** Rounds won per side. */
  wins: Record<string, number>;
  /** `count`: 3-2-1 before the round; `play`: running; `over`: round finished. */
  phase: "count" | "play" | "over";
  /** Simulation steps left in the countdown. */
  countdown: number;
  /** Side that has won the match, once there is one; cleared by `nextRound`. */
  champion: string | null;
  game: GameState;
}

const COUNT_TICKS = COUNTDOWN.from * COUNTDOWN.beatTicks;

/** Start a match at the countdown of round 1. Throws like `createGame` on a bad config. */
export function createMatch(config: GameConfig, target: number, seed: number): MatchState {
  const rng = { rng: seed | 0 };
  return {
    config,
    target,
    round: 1,
    wins: {},
    phase: "count",
    countdown: COUNT_TICKS,
    champion: null,
    game: createGame(config, roundSeed(rng)),
    rng: rng.rng,
  };
}

/**
 * Advance the match by one fixed step: a countdown tick, a game step with `inputs`, or nothing
 * once the round is over (call `nextRound`). Mutates `match`, returns what happened.
 */
export function stepMatch(match: MatchState, inputs: Inputs = {}): MatchEvent[] {
  if (match.phase === "count") return countDown(match);
  if (match.phase === "over") return [];
  const events: MatchEvent[] = step(match.game, inputs);
  const end = events.find((e) => e.type === "roundOver");
  if (end) {
    match.phase = "over";
    if (end.winner !== null && recordWin(match, end.winner)) {
      match.champion = end.winner;
      events.push({ type: "matchOver", winner: end.winner });
    }
  }
  return events;
}

/** Start the next round's countdown; after a decided match, a fresh match with the same config. */
export function nextRound(match: MatchState): void {
  if (match.champion !== null) {
    match.wins = {};
    match.round = 1;
    match.champion = null;
  } else match.round++;
  match.phase = "count";
  match.countdown = COUNT_TICKS;
  match.game = createGame(match.config, roundSeed(match));
}

/**
 * A human leaves the match for good: their tank blows up and they are missing from the following
 * rounds. When fewer than two tanks would be left to play on, the remaining one takes the match.
 * In a team game a bot fills in from the next round on, so that nobody is left outnumbered; with
 * flags it takes over the tank at once.
 */
export function dropPlayer(match: MatchState, id: string): MatchEvent[] {
  const { humans, bots } = match.config;
  if (!humans.some((h) => h.id === id)) return [];
  const rest = humans.filter((h) => h.id !== id);
  const teams = hasTeams(match.config.mode);
  match.config = { ...match.config, humans: rest, bots: teams ? bots + 1 : bots };
  if (match.game.ctf) {
    handToBot(match.game, id);
    return [];
  }
  const events: MatchEvent[] = forfeitTank(match.game, id);
  if (teams || match.champion !== null || rest.length + Math.min(bots, BOTS.length) > 1)
    return events;
  match.phase = "over";
  const last = match.game.tanks.find((t) => t.id !== id && (t.botId !== null || isIn(rest, t.id)));
  if (last) {
    match.champion = last.side;
    events.push({ type: "matchOver", winner: last.side });
  }
  return events;
}

function isIn(humans: readonly HumanSpec[], id: string): boolean {
  return humans.some((h) => h.id === id);
}

function roundSeed(rng: { rng: number }): number {
  return Math.floor(nextRandom(rng) * 2 ** 32);
}

function countDown(match: MatchState): MatchEvent[] {
  const events: MatchEvent[] = [];
  if (match.countdown === COUNT_TICKS) events.push({ type: "roundStarted" });
  const beat = (ticks: number) => Math.ceil(ticks / COUNTDOWN.beatTicks);
  const before = beat(match.countdown);
  match.countdown--;
  const n = beat(match.countdown);
  if (n >= 1 && (n !== before || events.length > 0)) events.push({ type: "countdown", n });
  if (match.countdown <= 0) {
    match.phase = "play";
    events.push({ type: "go" });
  }
  return events;
}

/** Count a round win; true when it decides the match. */
function recordWin(match: MatchState, winner: string): boolean {
  const wins = (match.wins[winner] ?? 0) + 1;
  match.wins[winner] = wins;
  return match.target > 0 && wins >= match.target;
}
