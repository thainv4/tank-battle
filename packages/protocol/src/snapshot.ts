import {
  BUFF_IDS,
  BRICK_HITS,
  buildWalls,
  BULLET,
  damageWall,
  DT,
  noBuffs,
  POWERUPS,
  STEEL,
  TEAMS,
  type Bullet,
  type CtfState,
  type GameState,
  type MatchEvent,
  type MatchState,
  type Maze,
  type Mine,
  type Missile,
  type Pickup,
  type PowerupId,
  type Tank,
} from "@tank/core";

/**
 * A snapshot is nested arrays of integers: positions in 1/50 px (two bytes each once packed),
 * angles in milliradians, times in 1/60 s. Tanks are referred to by their index in the round.
 */
export type SnapshotWire = [
  tick: number,
  gameTick: number,
  phase: number,
  countdown: number,
  /** Per tank: the last input applied, see `TimedInput.seq`. */
  acks: number[],
  tanks: number[][],
  bullets: number[][],
  mines: number[][],
  missiles: number[][],
  pickups: number[][],
  /** Every brick wall that was hit so far: edge * `BRICK_HITS` + hits left. */
  walls: number[],
  /**
   * Captures of A and B; per flag its place, the tank that has it and the time until it goes home;
   * then tank and time for everybody who is about to come back. Empty without flags.
   */
  ctf: number[],
  /** What happened since the previous snapshot, with the tick it happened at. */
  events: [tick: number, event: MatchEvent][],
];

/**
 * The two edge grids of a maze as strings of 0 and 1, row after row, and the hits left per edge,
 * where "-" is steel.
 */
export type MazeWire = [hw: string, vw: string, bricks: string];

export interface Snapshot {
  tick: number;
  gameTick: number;
  phase: MatchState["phase"];
  countdown: number;
  acks: number[];
  tanks: Pick<
    Tank,
    | "x"
    | "y"
    | "a"
    | "alive"
    | "lives"
    | "ghost"
    | "spin"
    | "moving"
    | "kills"
    | "buffs"
    | "item"
    | "cooldown"
  >[];
  bullets: Bullet[];
  mines: Mine[];
  missiles: Missile[];
  pickups: Pickup[];
  walls: { edge: number; left: number }[];
  ctf: CtfState | null;
  events: [tick: number, event: MatchEvent][];
}

const POS = 50;
const ANGLE = 1000;
const TIME = 1 / DT;
const PHASES = ["count", "play", "over"] as const satisfies MatchState["phase"][];
const ALIVE = 1;
const CLOCKWISE = 2;
const MOVING = 4;
const GHOST = 8;
/** Index that belongs to no power-up. */
const NOTHING = -1;
/** Numbers at the start of a tank's row, before its effects. */
const TANK_FIELDS = 9;

const pos = (v: number) => Math.round(v * POS);
const ang = (v: number) => Math.round(v * ANGLE);
const time = (v: number) => Math.max(0, Math.round(v * TIME));
const typeIndex = (id: PowerupId) => POWERUPS.findIndex((p) => p.id === id);

export function encodeSnapshot(
  match: MatchState,
  tick: number,
  acks: number[],
  events: readonly [tick: number, event: MatchEvent][],
): SnapshotWire {
  const { game } = match;
  const owner = (id: string) => game.tanks.findIndex((t) => t.id === id);
  return [
    tick,
    game.tick,
    PHASES.indexOf(match.phase),
    match.countdown,
    acks,
    game.tanks.map((t) => [
      pos(t.x),
      pos(t.y),
      ang(t.a),
      (t.alive ? ALIVE : 0) |
        (t.spin > 0 ? CLOCKWISE : 0) |
        (t.moving ? MOVING : 0) |
        (t.ghost ? GHOST : 0),
      t.kills,
      time(t.cooldown),
      t.item ? typeIndex(t.item.type) : NOTHING,
      t.item?.count ?? 0,
      t.lives,
      // Most tanks have no effect at all, so only the active ones travel: index, time, …
      ...BUFF_IDS.flatMap((id, i) => (time(t.buffs[id]) > 0 ? [i, time(t.buffs[id])] : [])),
    ]),
    game.bullets.map((b) => [
      b.id,
      pos(b.x),
      pos(b.y),
      ang(Math.atan2(b.vy, b.vx)),
      owner(b.owner),
      time(b.age),
    ]),
    game.mines.map((m) => [m.id, pos(m.x), pos(m.y), owner(m.owner), time(m.age)]),
    game.missiles.map((m) => [m.id, pos(m.x), pos(m.y), ang(m.a), owner(m.owner), time(m.age)]),
    game.pickups.map((p) => [
      p.id,
      pos(p.x),
      pos(p.y),
      typeIndex(p.type),
      Math.round(p.age * TIME),
    ]),
    game.maze.bricks.flatMap((left, edge) =>
      left >= 0 && left < BRICK_HITS ? [edge * BRICK_HITS + left] : [],
    ),
    game.ctf ? encodeCtf(game.ctf, owner) : [],
    events.map(([at, e]) => [at, roundEvent(e)]),
  ];
}

/** `tankIds`: ids of the round's tanks in order, see `RoundInit`. */
export function decodeSnapshot(wire: SnapshotWire, tankIds: readonly string[]): Snapshot {
  const [tick, gameTick, phase, countdown, acks, tanks, bullets, mines, missiles, ...rest] = wire;
  const [pickups, walls, ctf, events] = rest;
  const owner = (i: number) => tankIds[i] ?? "";
  return {
    tick,
    gameTick,
    phase: PHASES[phase] ?? "over",
    countdown,
    acks,
    tanks: tanks.map((row) => {
      const [x, y, a, flags, kills, cooldown, item, count, lives] = numbers(row);
      const def = POWERUPS[item];
      const buffs = noBuffs();
      for (let i = TANK_FIELDS; i + 1 < row.length; i += 2) {
        const id = BUFF_IDS[row[i] ?? NOTHING];
        if (id) buffs[id] = (row[i + 1] ?? 0) * DT;
      }
      return {
        x: x / POS,
        y: y / POS,
        a: a / ANGLE,
        alive: (flags & ALIVE) !== 0,
        lives,
        ghost: (flags & GHOST) !== 0,
        spin: flags & CLOCKWISE ? 1 : -1,
        moving: (flags & MOVING) !== 0,
        kills,
        cooldown: cooldown * DT,
        buffs,
        item: def?.kind === "item" ? { type: def.id, count } : null,
      };
    }),
    bullets: bullets.map((row) => {
      const [id, x, y, a, by, age] = numbers(row);
      return {
        id,
        x: x / POS,
        y: y / POS,
        vx: Math.cos(a / ANGLE) * BULLET.speed,
        vy: Math.sin(a / ANGLE) * BULLET.speed,
        owner: owner(by),
        age: age * DT,
        dead: false,
      };
    }),
    mines: mines.map((row) => {
      const [id, x, y, by, age] = numbers(row);
      return { id, x: x / POS, y: y / POS, owner: owner(by), age: age * DT, dead: false };
    }),
    missiles: missiles.map((row) => {
      const [id, x, y, a, by, age] = numbers(row);
      const at = { x: x / POS, y: y / POS, a: a / ANGLE };
      return { id, ...at, owner: owner(by), age: age * DT, dead: false };
    }),
    pickups: pickups.flatMap((row) => {
      const [id, x, y, type, age] = numbers(row);
      const def = POWERUPS[type];
      return def ? [{ id, x: x / POS, y: y / POS, type: def.id, age: age * DT, taken: false }] : [];
    }),
    walls: walls.map((n) => ({ edge: Math.floor(n / BRICK_HITS), left: n % BRICK_HITS })),
    ctf: ctf.length ? decodeCtf(ctf, tankIds) : null,
    events,
  };
}

/** Numbers per flag, and in front of those who come back. */
const FLAG_FIELDS = 4;
const CTF_FIELDS = 2 + 2 * FLAG_FIELDS;

function encodeCtf({ score, flags, respawns }: CtfState, indexOf: (id: string) => number) {
  return [
    ...TEAMS.map((side) => score[side]),
    ...TEAMS.flatMap((side) => {
      const { x, y, carrier, left } = flags[side];
      return [pos(x), pos(y), carrier === null ? NOTHING : indexOf(carrier), time(left)];
    }),
    ...respawns.flatMap((r) => [indexOf(r.id), time(r.left)]),
  ];
}

function decodeCtf(wire: number[], tankIds: readonly string[]): CtfState {
  const at = (i: number) => wire[i] ?? 0;
  const flag = (i: number) => ({
    ...{ x: at(i) / POS, y: at(i + 1) / POS },
    ...{ carrier: tankIds[at(i + 2)] ?? null, left: at(i + 3) * DT },
  });
  const respawns: CtfState["respawns"] = [];
  for (let i = CTF_FIELDS; i + 1 < wire.length; i += 2)
    respawns.push({ id: tankIds[at(i)] ?? "", left: at(i + 1) * DT });
  return {
    score: { A: at(0), B: at(1) },
    flags: { A: flag(2), B: flag(2 + FLAG_FIELDS) },
    respawns,
  };
}

type Row = [number, number, number, number, number, number, number, number, number];
/** The row's length is fixed by `encodeSnapshot`; shorter rows are only read up to their end. */
const numbers = (row: number[]) => row as Row;

export function encodeMaze({ hw, vw, bricks }: Maze): MazeWire {
  const bits = (grid: boolean[][]) => grid.map((row) => row.map(Number).join("")).join("");
  return [bits(hw), bits(vw), bricks.map((n) => (n < 0 ? "-" : String(n))).join("")];
}

export function decodeMaze([hw, vw, bricks]: MazeWire, cols: number): Maze {
  const grid = (bits: string, width: number) =>
    Array.from({ length: bits.length / width }, (_, r) =>
      Array.from({ length: width }, (_, c) => bits[r * width + c] === "1"),
    );
  const h = grid(hw, cols);
  const v = grid(vw, cols + 1);
  const hits = Array.from(bricks, (n) => (n === "-" ? STEEL : Number(n)));
  return { hw: h, vw: v, bricks: hits, walls: buildWalls(h, v) };
}

/** Tenths of a pixel are plenty for sounds and sparks. */
function roundEvent(e: MatchEvent): MatchEvent {
  const out: Record<string, unknown> = { ...e };
  for (const [key, value] of Object.entries(out))
    if (typeof value === "number") out[key] = Math.round(value * 10) / 10;
  return out as MatchEvent;
}

/** Copy a decoded snapshot into the state that the round started with. */
export function applySnapshot(state: GameState, s: Snapshot): void {
  state.tick = s.gameTick;
  state.time = s.gameTick * DT;
  state.tanks.forEach((t, i) => Object.assign(t, s.tanks[i]));
  state.bullets = s.bullets;
  state.mines = s.mines;
  state.missiles = s.missiles;
  state.pickups = s.pickups;
  if (s.ctf) state.ctf = s.ctf;
  for (const { edge, left } of s.walls)
    if (state.maze.bricks[edge] !== left) damageWall(state.maze, edge, left);
}
