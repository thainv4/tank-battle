import type { Difficulty } from "../types.ts";
import type { PowerupId } from "./powerups.ts";

/** `classic` is the prototype, number by number; `arcade` is what people play. */
export type RulesId = "classic" | "arcade";

export interface PickupRules {
  /** Seconds until the first box, then between boxes: `spawnMin` plus up to `spawnSpread`. */
  readonly firstSpawn: number;
  readonly spawnMin: number;
  readonly spawnSpread: number;
  readonly maxOnField: number;
  /** Boxes lying there when the round begins. */
  readonly initial: number;
  /** Share of the boxes that appear in the middle, `CENTER` in data/arena.ts. */
  readonly centerShare: number;
  /** Keep boxes off cells that hold another box or a tank. */
  readonly ownCell: boolean;
  /** How far, in px, a bot that likes boxes leaves its way for one it can see. */
  readonly botDetour: number;
}

export interface ZoneRules {
  /** Seconds at which the outermost ring of cells still there falls away. */
  readonly closes: readonly number[];
  /** How long before that everybody can see it coming. */
  readonly warning: number;
}

/** Everything that differs between two sets of rules. Constants shared by all live elsewhere. */
export interface Ruleset {
  /** Share of the inner walls that are brick and can be shot down; the others are steel. */
  readonly bricks: number;
  /** Hits a tank takes in one round until it blows up; in `survival` it is always one. */
  readonly lives: number;
  /**
   * Factor on the turning of a tank that aims: the fire button is held, and the shot leaves when it
   * is let go. null = no aiming, holding the button shoots as fast as the gun reloads.
   */
  readonly aimTurn: number | null;
  /** What can be in a box. */
  readonly powerups: readonly PowerupId[];
  readonly pickups: PickupRules;
  /**
   * Least distance, in px, between any two tanks when a round begins; it shrinks when the tanks do
   * not all fit. 0 = anywhere, even next to each other.
   */
  readonly startGap: number;
  /** The arena shrinks from the border; null = it stays as it is. */
  readonly zone: ZoneRules | null;
  /** Factor on the distance each bot likes to keep: below 1 they fight at closer quarters. */
  readonly botKeep: number;
  /** Bots that like another distance than in data/bots.ts while tanks have several lives, by id. */
  readonly botKeepOf: Readonly<Record<string, number>>;
  /**
   * Least seconds between two shots of a bot. With the spin controls this is what makes bots weak
   * or strong: they get one chance per turn, and up close even a bad aim hits.
   */
  readonly botPause: Readonly<Record<Difficulty, number>>;
}

const CLASSIC: Ruleset = {
  lives: 1,
  aimTurn: null,
  bricks: 0,
  powerups: ["shield", "rapid", "speed", "mine", "missile"],
  pickups: {
    ...{ firstSpawn: 3, spawnMin: 5, spawnSpread: 4, maxOnField: 3 },
    ...{ initial: 0, centerShare: 0, ownCell: false, botDetour: 0 },
  },
  startGap: 0,
  zone: null,
  botKeep: 1,
  botKeepOf: {},
  botPause: { easy: 0, normal: 0, hard: 0 },
};

export const RULES: Record<RulesId, Ruleset> = {
  classic: CLASSIC,
  arcade: {
    lives: 3,
    aimTurn: 0.5,
    bricks: 0.6,
    powerups: [...CLASSIC.powerups, "scatter", "reverse", "spinner", "lock", "heart"],
    pickups: {
      ...{ firstSpawn: 1.5, spawnMin: 1.5, spawnSpread: 1.5, maxOnField: 6 },
      ...{ initial: 4, centerShare: 0.7, ownCell: true, botDetour: 120 },
    },
    startGap: 200,
    zone: { closes: [30, 40, 50], warning: 4 },
    botKeep: 0.5,
    // With three lives, staying out of trouble pays off so much that the sniper won a third of all.
    botKeepOf: { gpt: 220 },
    botPause: { easy: 3.5, normal: 0, hard: 0 },
  },
};
