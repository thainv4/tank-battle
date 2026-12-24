import type { TeamId } from "../sides.ts";
import { ARENA } from "./arena.ts";

/** Everything that can be tuned about capture the flag; distances in px, times in seconds. */
export const CTF = {
  /** Captures that win the round. */
  goal: 3,
  timeLimit: 180,
  /** How close the middle of a tank must come to a flag, or to its own base with one. */
  reach: 30,
  /** A flag left lying goes home by itself after this long. */
  lies: 10,
  respawn: 4,
  /** Nobody can hurt a tank for this long after it came back. */
  grace: 2,
} as const;

const cell = (col: number, row: number) => row * ARENA.cols + col;
const [RIGHT, MIDDLE] = [ARENA.cols - 1, (ARENA.rows - 1) / 2];

/** Cell of each side's base, and those where its tanks start and come back. */
export const BASES: Readonly<Record<TeamId, { home: number; starts: readonly number[] }>> = {
  A: { home: cell(0, MIDDLE), starts: [cell(0, MIDDLE - 2), cell(0, MIDDLE + 2)] },
  B: { home: cell(RIGHT, MIDDLE), starts: [cell(RIGHT, MIDDLE - 2), cell(RIGHT, MIDDLE + 2)] },
};
