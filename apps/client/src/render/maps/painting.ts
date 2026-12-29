import { bakeGround, bakeWalls, createSheet, type Sheet } from "./bake.ts";
import { createNoise } from "./noise.ts";
import type { Light, MapArt, Segment, View } from "./types.ts";

/** What the pictures of a round depend on, apart from the map. */
export interface Order {
  view: View;
  walls: readonly Segment[];
  seed: number;
}

/** The pictures that a map consists of, each as large as the canvas of the game. */
export interface Painting {
  /** The ground with the shadows of the walls. */
  floor: Sheet;
  solids: Sheet;
  /** The ground without them, for when a wall falls. */
  ground: { canvas: HTMLCanvasElement | ImageBitmap; lights: readonly Light[] };
}

/** Paints now or later, and says when it is done. */
export type Painter = (order: Order, done: (painting: Painting) => void) => void;

/** Takes up to half a second on a large screen. */
export function paintMap(art: MapArt, { view, walls, seed }: Order): Painting {
  const [floor, solids] = [createSheet(view.w, view.h), createSheet(view.w, view.h)];
  const ground = bakeGround(art, view, walls, seed, createNoise(seed));
  bakeWalls(art, view, walls, ground, { floor: floor.g, solids: solids.g });
  return { floor, solids, ground };
}
