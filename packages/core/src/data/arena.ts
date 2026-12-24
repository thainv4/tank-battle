import type { MapStyle } from "../types.ts";

/** Fixed simulation step, in seconds. */
export const DT = 1 / 60;

const COLS = 11;
const ROWS = 7;
const CELL = 80;

/** World geometry, in world units (px at scale 1). */
export const ARENA = {
  cols: COLS,
  rows: ROWS,
  cell: CELL,
  width: COLS * CELL,
  height: ROWS * CELL,
  wall: 7,
} as const;

/** The middle of the arena, in cells: where most boxes appear. */
export const CENTER = { col: 3, row: 2, cols: 5, rows: 3 } as const;

/** Chance to knock down each inner wall that the maze generator left standing. */
export const WALL_REMOVAL: Record<MapStyle, number> = { maze: 0.38, mixed: 0.62, open: 0.86 };

/** Hits that a brick wall takes; `STEEL` marks edges without one. */
export const BRICK_HITS = 2;
export const STEEL = -1;

/** Round timing, in seconds. */
export const ROUND = { timeLimit: 90, endDelay: 1.2 } as const;

/** The 3-2-1 before a round: `from` beats of `beatTicks` simulation steps each. */
export const COUNTDOWN = { from: 3, beatTicks: 36 } as const;
