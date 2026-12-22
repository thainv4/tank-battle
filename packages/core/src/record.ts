import { withBots } from "./bot.ts";
import { RULES_VERSION } from "./data/version.ts";
import {
  createMatch,
  dropPlayer,
  nextRound,
  stepMatch,
  type MatchEvent,
  type MatchState,
} from "./match.ts";
import { hashState, sanitizeInput } from "./simulate.ts";
import type { GameConfig, TankInput } from "./types.ts";

/**
 * Everything needed to play a match again: bots are not stored, they decide the same way again.
 * A tick is one `stepMatch` call, counted from 1 over the whole match, countdowns included.
 */
export interface MatchRecord {
  version: number;
  config: GameConfig;
  target: number;
  seed: number;
  /** `[tick, tankId, input]`: from this tick on, the tank does `input`. Only changes are stored. */
  inputs: [tick: number, tankId: string, input: TankInput][];
  /** `[tick, tankId]`: the player left after this tick. */
  drops: [tick: number, tankId: string][];
  /** State fingerprints after every `hashEvery` ticks, to find where a replay goes astray. */
  hashEvery: number;
  hashes: string[];
  /** Length of the match in ticks. */
  ticks: number;
}

const IDLE: TankInput = { move: false, fire: false, item: false };

/** Runs a match and records it. Humans come in through `step`, the built-in AI plays the bots. */
export class MatchRecorder {
  readonly match: MatchState;
  readonly record: MatchRecord;
  private readonly held = new Map<string, string>();

  /** `hashEvery: 1` pins down the exact tick of a divergence but costs time and space. */
  constructor(config: GameConfig, target: number, seed: number, hashEvery = 60) {
    this.match = createMatch(config, target, seed);
    this.record = {
      version: RULES_VERSION,
      config,
      target,
      seed,
      inputs: [],
      drops: [],
      hashEvery,
      hashes: [],
      ticks: 0,
    };
  }

  /** One tick with the humans' inputs. After a finished round, the first call opens the next. */
  step(inputs: Readonly<Record<string, TankInput>>): MatchEvent[] {
    const { match, record } = this;
    if (match.phase === "over") nextRound(match);
    record.ticks++;
    const applied: Record<string, TankInput> = {};
    for (const { id } of match.config.humans) {
      const input = clean(inputs[id] ?? IDLE);
      applied[id] = input;
      const text = JSON.stringify(input);
      if (text === (this.held.get(id) ?? JSON.stringify(IDLE))) continue;
      this.held.set(id, text);
      record.inputs.push([record.ticks, id, input]);
    }
    const events = stepMatch(match, withBots(match.game, applied));
    if (record.ticks % record.hashEvery === 0) record.hashes.push(hashState(match.game));
    return events;
  }

  /** A human leaves for good. */
  drop(id: string): MatchEvent[] {
    if (!this.match.config.humans.some((h) => h.id === id)) return [];
    this.record.drops.push([this.record.ticks, id]);
    return dropPlayer(this.match, id);
  }
}

/** What `step` would make of the input, without the empty `angle` that spin controls never use. */
function clean(raw: TankInput): TankInput {
  const { move, fire, item, angle } = sanitizeInput(raw);
  return angle === null ? { move, fire, item } : { move, fire, item, angle };
}

export interface ReplayResult {
  match: MatchState;
  /** Checked tick at which the replay first differed from the record; null when it never did. */
  divergedAt: number | null;
  /** Last checked tick that still matched: the divergence began after it. */
  lastGoodTick: number;
}

/** Play a recorded match again and compare it with the stored fingerprints on the way. */
export function replayMatch(
  record: MatchRecord,
  onTick?: (match: MatchState, tick: number, events: MatchEvent[]) => void,
): ReplayResult {
  if (record.version !== RULES_VERSION)
    throw new Error(`Recorded with rules v${record.version}, this is v${RULES_VERSION}`);
  const run = new MatchRecorder(record.config, record.target, record.seed, record.hashEvery);
  const inputs: Record<string, TankInput> = {};
  let nextInput = 0;
  let nextDrop = 0;
  let lastGoodTick = 0;
  const dropUpTo = (tick: number) => {
    const events: MatchEvent[] = [];
    for (let d = record.drops[nextDrop]; d && d[0] <= tick; d = record.drops[++nextDrop])
      events.push(...run.drop(d[1]));
    return events;
  };
  dropUpTo(0); // left before the match got going
  for (let tick = 1; tick <= record.ticks; tick++) {
    for (let i = record.inputs[nextInput]; i && i[0] <= tick; i = record.inputs[++nextInput])
      inputs[i[1]] = i[2];
    const events = run.step(inputs);
    events.push(...dropUpTo(tick));
    onTick?.(run.match, tick, events);
    if (tick % record.hashEvery !== 0) continue;
    const index = tick / record.hashEvery - 1;
    if (run.record.hashes[index] !== record.hashes[index])
      return { match: run.match, divergedAt: tick, lastGoodTick };
    lastGoodTick = tick;
  }
  return { match: run.match, divergedAt: null, lastGoodTick };
}

/** Check that parsed JSON has the outline of a record; throws with the reason otherwise. */
export function parseRecord(data: unknown): MatchRecord {
  const r = data as Partial<Record<keyof MatchRecord, unknown>> | null;
  if (typeof r !== "object" || r === null) throw new Error("Not a match record");
  for (const key of ["version", "target", "seed", "hashEvery", "ticks"] as const)
    if (!Number.isInteger(r[key])) throw new Error(`Match record: bad "${key}"`);
  for (const key of ["inputs", "drops", "hashes"] as const)
    if (!Array.isArray(r[key])) throw new Error(`Match record: bad "${key}"`);
  if (typeof r.config !== "object" || r.config === null)
    throw new Error('Match record: bad "config"');
  if ((r.hashEvery as number) < 1) throw new Error('Match record: bad "hashEvery"');
  return data as MatchRecord;
}
