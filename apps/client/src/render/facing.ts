import { ARENA } from "@tank/core";

interface Point {
  x: number;
  y: number;
}

/**
 * How the arena lies on the screen. The game knows nothing of it: positions stay as they are until
 * they are drawn, and directions from the player are turned back before the game gets them.
 */
export interface Facing {
  /** Size of the arena as it is seen. */
  width: number;
  height: number;
  /** Added to every angle of the game. */
  turn: number;
  /** Where a point of the game is seen. */
  at: (p: Point) => Point;
  /** The same as `at`, for a canvas: with it, draw in the coordinates of the game. */
  matrix: [a: number, b: number, c: number, d: number, e: number, f: number];
}

const { width: W, height: H } = ARENA;

export const LYING: Facing = {
  ...{ width: W, height: H, turn: 0 },
  at: ({ x, y }) => ({ x, y }),
  matrix: [1, 0, 0, 1, 0, 0],
};

/** For phones held upright. The left side, where teams of this device begin, comes to the bottom. */
export const STANDING: Facing = {
  ...{ width: H, height: W, turn: -Math.PI / 2 },
  at: ({ x, y }) => ({ x: y, y: W - x }),
  matrix: [0, -1, 1, 0, 0, W],
};
