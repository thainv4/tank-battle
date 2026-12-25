import type { Buffs, ItemId, PowerupId } from "./data/powerups.ts";
import type { RulesId } from "./data/rules.ts";
import type { TeamId } from "./sides.ts";

export type ControlMode = "spin" | "spinrev" | "free";
export type MapStyle = "maze" | "mixed" | "open";
export type Difficulty = "easy" | "normal" | "hard";

/**
 * `ffa`: everybody for themselves; `teams`: two sides, whose weapons spare their own;
 * `ctf`: two sides that steal each other's flag; `survival`: one human against waves of bots.
 */
export type GameMode = "ffa" | "teams" | "ctf" | "survival";

export interface HumanSpec {
  id: string;
  name: string;
  color: string;
  /** Wanted side in a team game; missing = wherever somebody is needed. */
  side?: TeamId;
}

export interface GameConfig {
  /** Missing = `ffa`. */
  mode?: GameMode;
  rules: RulesId;
  control: ControlMode;
  map: MapStyle;
  difficulty: Difficulty;
  items: boolean;
  humans: HumanSpec[];
  /** Number of bots, drawn at random from the roster (capped at its size). */
  bots: number;
  /** Destroyed players stay as ghosts that drop boxes; needs `items`. */
  ghosts?: boolean;
}

/** The only way to influence a tank: humans, bots, network players and LLMs all produce this. */
export interface TankInput {
  /** Drive forward. */
  move: boolean;
  /** Shoot; under rules with `aimTurn` holding it aims, and the shot leaves on the falling edge. */
  fire: boolean;
  /** Use the held item; acts on the rising edge. */
  item: boolean;
  /** Wanted heading, `free` control only. */
  angle?: number | null;
}

/**
 * Decides a tank's input at the moment its turn comes within a step, so it sees the tanks before
 * it already moved. The built-in AI (`botInput`) is one; anything that needs to look at the
 * state at that moment can be another.
 */
export type Controller = (state: GameState, tankId: string) => TankInput;

/**
 * What every tank does in one step, keyed by tank id. A tank without an entry idles, bot or not:
 * use `withBots` to hand the bots to the built-in AI. Plain `TankInput` values may come from the
 * network and are not trusted.
 */
export type Inputs = Readonly<Record<string, TankInput | Controller | undefined>>;

/** Bot memory. Lives in the state so that a saved state resumes identically. */
export interface BotMemory {
  think: number;
  side: number;
  lastX: number;
  lastY: number;
  check: number;
  wander: number;
  wanderAngle: number;
  seeker: boolean;
  angle: number | null;
  thrust: boolean;
  fire: boolean;
  aim: boolean;
  aimTolerance: number;
}

export interface Tank {
  id: string;
  name: string;
  color: string;
  /** Who it fights for: its own id, or a `TeamId`. Sides win rounds, not tanks. */
  side: string;
  /** Bot roster id, or null for a human. */
  botId: string | null;
  x: number;
  y: number;
  a: number;
  alive: boolean;
  /** Hits left, this one included; 0 once destroyed. Not the lives of a run, see `SurvivalState`. */
  lives: number;
  /** Destroyed, but still flying around; see `GameConfig.ghosts`. */
  ghost: boolean;
  /** Seconds until the next shot, or a ghost's next box, is allowed (keeps counting below 0). */
  cooldown: number;
  kills: number;
  /** Rotation direction, 1 or -1. */
  spin: number;
  moving: boolean;
  item: { type: ItemId; count: number } | null;
  itemHeld: boolean;
  /** Holds the fire button to aim, see `Ruleset.aimTurn`. */
  aiming: boolean;
  /** Remaining seconds per buff. */
  buffs: Buffs;
  memory: BotMemory;
}

export interface Bullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: string;
  age: number;
  dead: boolean;
}
export interface Mine {
  id: number;
  x: number;
  y: number;
  owner: string;
  age: number;
  dead: boolean;
}
export interface Missile {
  id: number;
  x: number;
  y: number;
  a: number;
  owner: string;
  age: number;
  dead: boolean;
}
export interface Pickup {
  id: number;
  x: number;
  y: number;
  type: PowerupId;
  /** Below 0 it is still on its way and cannot be taken. */
  age: number;
  taken: boolean;
}

export interface Wall {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Maze {
  /**
   * Hits left per edge, see `edgeOf`: 0 = this brick wall is gone, `STEEL` = no brick wall was ever
   * here, so whatever stands holds for good.
   */
  bricks: number[];
  /** hw[r][c]: wall on the top edge of cell (c, r); r runs 0..rows. */
  hw: boolean[][];
  /** vw[r][c]: wall on the left edge of cell (c, r); c runs 0..cols. */
  vw: boolean[][];
  walls: Wall[];
}

/** Plain JSON: can be serialised, hashed, sent over the network and resumed. */
export interface GameState {
  config: GameConfig;
  rng: number;
  tick: number;
  time: number;
  phase: "play" | "over";
  /** Time at which the round closes, once decided. */
  endAt: number | null;
  spawnTimer: number;
  nextId: number;
  maze: Maze;
  tanks: Tank[];
  bullets: Bullet[];
  mines: Mine[];
  missiles: Missile[];
  pickups: Pickup[];
  /** Only in `survival`. */
  survival?: SurvivalState;
  /** Only in `ctf`. */
  ctf?: CtfState;
}

export interface Flag {
  x: number;
  y: number;
  /** Id of the tank that has it; it is always one of the other side. */
  carrier: string | null;
  /** Seconds until a flag lying around goes home; 0 while it is there or carried. */
  left: number;
}
export interface CtfState {
  /** Flags brought home, by the side that stole them. */
  score: Record<TeamId, number>;
  /** By the side they belong to. */
  flags: Record<TeamId, Flag>;
  /** Destroyed tanks that are back in `left` seconds. */
  respawns: { id: string; left: number }[];
}

export interface SurvivalState {
  /** Number of the wave that is on, from 1; 0 before the first step. */
  wave: number;
  /** Including the one being played; the run ends at 0. */
  lives: number;
  /** Tanks that will land at a point in `left` seconds, for everybody to see. */
  arrivals: {
    id: string;
    botId: string | null;
    color: string;
    x: number;
    y: number;
    left: number;
  }[];
}

/** `zone`: the ground fell away; `forfeit`: the player left the match. Both count as one's own doing. */
export type KillCause = "bullet" | "mine" | "missile" | "zone" | "forfeit";
/** `fallen`: the end of every run in `survival`. */
export type RoundOutcome = "win" | "draw" | "timeout" | "fallen";

/** Things that happened during a step; clients turn them into sound and effects. */
export type GameEvent =
  | { type: "shoot"; tank: string; x: number; y: number }
  | { type: "bulletImpact"; x: number; y: number; nx: number; ny: number }
  /** A brick wall was hit; at 0 `left` it is gone. The point is its middle. */
  | { type: "wallHit"; left: number; x: number; y: number }
  | { type: "bulletClash"; x: number; y: number }
  | { type: "minePlaced"; tank: string; x: number; y: number }
  | { type: "mineExploded"; x: number; y: number }
  | { type: "missileLaunched"; tank: string; x: number; y: number }
  | { type: "gunLocked"; tank: string; x: number; y: number }
  | { type: "missileExploded"; x: number; y: number }
  | { type: "shieldBlocked"; tank: string; x: number; y: number }
  /** A tank lost a life and goes on with `lives` more. */
  | {
      type: "tankHit";
      tank: string;
      by: string;
      cause: KillCause;
      lives: number;
      x: number;
      y: number;
    }
  | {
      type: "tankKilled";
      tank: string;
      by: string;
      cause: KillCause;
      x: number;
      y: number;
    }
  | { type: "pickupSpawned"; powerup: PowerupId; x: number; y: number }
  /** A ghost wanted to drop a box where or when it may not. */
  | { type: "dropRefused"; tank: string }
  | { type: "pickupTaken"; powerup: PowerupId; tank: string; x: number; y: number }
  /** Ring number `ring` of the arena, counted from 1 at the border, is about to go; is gone. */
  | { type: "zoneWarning"; ring: number }
  | { type: "zoneClosed"; ring: number }
  | { type: "waveStarted"; wave: number }
  /** A tank joined in the middle of a round, or came back. */
  | { type: "tankArrived"; tank: string; x: number; y: number }
  /** `side` is the one whose flag it is; `tank` null: it lay there for too long. */
  | { type: "flagTaken"; side: TeamId; tank: string; x: number; y: number }
  | { type: "flagDropped"; side: TeamId; x: number; y: number }
  | { type: "flagReturned"; side: TeamId; tank: string | null; x: number; y: number }
  | { type: "flagCaptured"; side: TeamId; tank: string; x: number; y: number }
  /** `winner` is a side, see `Tank.side`. */
  | { type: "roundOver"; outcome: RoundOutcome; winner: string | null };
