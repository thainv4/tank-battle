import { ARENA, DT } from "./data/arena.ts";
import { BOTS } from "./data/bots.ts";
import { RULES } from "./data/rules.ts";
import { SURVIVAL, waveAt } from "./data/waves.ts";
import { maxLives } from "./lives.ts";
import { distance } from "./math.ts";
import { cellCenter } from "./maze.ts";
import { pickOne } from "./rng.ts";
import { botColors, createTank } from "./spawn.ts";
import type { Difficulty, GameEvent, GameState, SurvivalState, Tank } from "./types.ts";

/** Side of every bot in survival, so that they do not fight each other. */
export const HORDE = "horde";

export function startSurvival(): SurvivalState {
  return { wave: 0, lives: SURVIVAL.lives, arrivals: [] };
}

/** How well the bots play right now: in survival the waves decide. */
export function difficultyOf({ survival, config }: GameState): Difficulty {
  return survival && survival.wave > 0 ? waveAt(survival.wave).difficulty : config.difficulty;
}

/** Least seconds between two shots of a tank; people shoot as fast as the gun allows. */
export function pauseOf(state: GameState, t: Tank): number {
  if (t.botId === null) return 0;
  const { survival, config } = state;
  return survival ? waveAt(survival.wave).pause : RULES[config.rules].botPause[config.difficulty];
}

/** Bring back the player, land the bots that were announced, and call the next wave. */
export function stepSurvival(state: GameState, events: GameEvent[]): void {
  const run = state.survival;
  if (!run || run.lives <= 0) return;
  for (const t of state.tanks) {
    if (t.botId !== null || t.alive || run.arrivals.some((a) => a.id === t.id)) continue;
    if (--run.lives <= 0) return;
    const { id, botId, color } = t;
    const at = farthest(foesOf(state, t));
    run.arrivals.push({ id, botId, color, ...at, left: SURVIVAL.respawn });
  }
  const awaited = run.arrivals.filter((a) => a.botId !== null).length;
  for (const a of run.arrivals) {
    a.left -= DT;
    if (a.left > 0) continue;
    // The player has come close meanwhile: nobody may drop onto their head.
    if (a.botId !== null && people(state).some((p) => distance(p, a) < SURVIVAL.clearance))
      Object.assign(a, landing(state), { left: SURVIVAL.warning });
    else {
      // Not before the first of the new wave lands: whoever hears of the last kill looks it up.
      if (a.botId !== null && awaited === waveAt(run.wave).bots.length) clearWrecks(state);
      land(state, a, events);
    }
  }
  run.arrivals = run.arrivals.filter((a) => a.left > 0);
  const bots = [...state.tanks.filter((t) => t.alive), ...run.arrivals];
  if (bots.every((t) => t.botId === null)) nextWave(state, run, events);
}

type Arrival = SurvivalState["arrivals"][number];
type Point = Pick<Tank, "x" | "y">;

function nextWave(state: GameState, run: SurvivalState, events: GameEvent[]): void {
  run.wave++;
  events.push({ type: "waveStarted", wave: run.wave });
  const colors = botColors(state.config.humans);
  waveAt(run.wave).bots.forEach((botId, i) => {
    const color = colors[botId] ?? "";
    // The same bot comes again and again, but every tank needs an id of its own.
    const id = `${botId}#${state.nextId++}`;
    const left = SURVIVAL.warning + i * SURVIVAL.stagger;
    run.arrivals.push({ id, botId, color, ...landing(state), left });
  });
}

/** The wrecks go, except where something they left behind still has to know its owner. */
function clearWrecks(state: GameState): void {
  const owners = new Set([...state.bullets, ...state.mines, ...state.missiles].map((o) => o.owner));
  state.tanks = state.tanks.filter((t) => t.botId === null || t.alive || owners.has(t.id));
}

function land(state: GameState, a: Arrival, events: GameEvent[]): void {
  events.push({ type: "tankArrived", tank: a.id, x: a.x, y: a.y });
  if (a.botId === null) {
    const t = state.tanks.find((o) => o.id === a.id);
    if (!t) return;
    const lives = maxLives(state.config);
    Object.assign(t, { x: a.x, y: a.y, alive: true, lives, item: null, cooldown: 0 });
    t.buffs.shield = SURVIVAL.shield;
    return;
  }
  const bot = BOTS.find((b) => b.id === a.botId);
  if (!bot) return;
  const spec = { ...bot, id: a.id, color: a.color };
  state.tanks.push(createTank(state, spec, HORDE, a.botId, a, maxLives(state.config)));
}

/** The player, or where they are about to come back. */
function people(state: GameState): Point[] {
  const here = state.tanks.filter((t) => t.botId === null && t.alive);
  const coming = state.survival?.arrivals.filter((a) => a.botId === null) ?? [];
  return [...here, ...coming];
}

function foesOf(state: GameState, t: Tank): Point[] {
  const here = state.tanks.filter((o) => o.alive && o.side !== t.side);
  return [...here, ...(state.survival?.arrivals ?? [])];
}

const CELLS = Array.from({ length: ARENA.cols * ARENA.rows }, (_, i) => cellCenter(i));

/** Somewhere away from the player, where nobody is or is about to be. */
function landing(state: GameState): Point {
  const near = people(state);
  const taken = [...state.tanks.filter((t) => t.alive), ...(state.survival?.arrivals ?? [])];
  const free = CELLS.filter(
    (c) =>
      near.every((p) => distance(p, c) >= SURVIVAL.distance) &&
      taken.every((o) => distance(o, c) >= ARENA.cell),
  );
  return free.length ? pickOne(state, free) : farthest(near);
}

function farthest(from: readonly Point[]): Point {
  const room = (c: Point) => Math.min(...from.map((p) => distance(p, c)));
  return CELLS.reduce((best, c) => (room(c) > room(best) ? c : best));
}
