import { ARENA, BRICK_HITS, STEEL } from "@tank/core";
import { aim, bakeGround, bakeWalls, createSheet } from "./bake.ts";
import { createNoise } from "./noise.ts";
import type { MapArt, Segment, View } from "./types.ts";

const SEED = 7;
/** How much of the world is on the picture: the lower right corner and what is around it. */
const SHOWN = { right: 130, below: -55, height: 420 };
/** Walls of a little maze, the same on every map: column, row, whether it is flat, hits left. */
const WALLS: readonly [col: number, row: number, flat: boolean, left: number][] = [
  [8, 1, true, STEEL],
  [9, 1, true, BRICK_HITS],
  [8, 1, false, STEEL],
  [7, 3, true, BRICK_HITS],
  [8, 3, true, BRICK_HITS],
  [9, 2, false, STEEL],
  [10, 3, true, STEEL],
  [7, 4, false, STEEL],
  [8, 5, true, STEEL],
  [9, 5, true, 1],
  [9, 5, false, BRICK_HITS],
];

/** A small picture of a map, `w` by `h` pixels, to choose it by. */
export function mapPicture(art: MapArt, w: number, h: number): string {
  const { width, height, cell } = ARENA;
  const scale = h / SHOWN.height;
  const [x1, y1] = [width + SHOWN.right, height + SHOWN.below];
  const view: View = {
    ...{ width, height, scale, w, h },
    ...{ x0: x1 - w / scale, y0: y1 - SHOWN.height, x1, y1 },
  };
  const at = (col: number, row: number, flat: boolean, left: number): Segment => ({
    ...{ col, row, flat, left },
    ...{ x: col * cell, y: row * cell },
  });
  const [cols, rows] = [width / cell, height / cell];
  const walls = [
    ...Array.from({ length: cols }, (_, i) => [at(i, 0, true, STEEL), at(i, rows, true, STEEL)]),
    ...Array.from({ length: rows }, (_, i) => [at(0, i, false, STEEL), at(cols, i, false, STEEL)]),
    WALLS.map((wall) => at(...wall)),
  ].flat();
  const noise = createNoise(SEED);
  const [floor, solids] = [createSheet(w, h), createSheet(w, h)];
  const ground = bakeGround(art, view, walls, SEED, noise);
  bakeWalls(art, view, walls, ground, { floor: floor.g, solids: solids.g });
  const { canvas, g } = floor;
  aim(g, view);
  art.waves?.(g, view, 0, noise);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(solids.canvas, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.86);
}
