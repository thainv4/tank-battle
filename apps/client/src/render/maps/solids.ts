import { ARENA, BRICK_HITS } from "@tank/core";
import { SCENERY } from "../../theme.ts";
import { box, dot, polyline, type Ctx } from "../shapes.ts";
import { hash } from "./noise.ts";
import { tone, vary } from "./tones.ts";
import type { Segment } from "./types.ts";

/** Depth of a wall on the ground, and how tall it stands. */
const THICK = 15;
export const TALL = 12;
/** Left free for the post at each end of a wall. */
const END = 7;

export interface Footprint {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A block seen from above and a little from the front. The footprint is where it stands. */
export function solid(g: Ctx, { x, y, w, h }: Footprint, tall: number, color: string, r = 3): void {
  box(g, [x - 1, y - tall - 1, w + 2, h + tall + 2, r + 1], tone(color, -0.72));
  const front = g.createLinearGradient(0, y + h - tall, 0, y + h);
  front.addColorStop(0, tone(color, -0.24));
  front.addColorStop(1, tone(color, -0.5));
  box(g, [x, y - tall, w, h + tall, r], front);
  const top = g.createLinearGradient(x, y - tall, x + w * 0.5, y - tall + h);
  top.addColorStop(0, tone(color, 0.24));
  top.addColorStop(1, color);
  box(g, [x, y - tall, w, h, r], top);
  // Light along the left and the upper edge.
  const [left, upper] = [x + 1.2, y - tall + 1.2];
  g.beginPath();
  g.moveTo(left, y - tall + h - r);
  g.lineTo(left, y - tall + r);
  g.quadraticCurveTo(left, upper, x + r, upper);
  g.lineTo(x + w - r, upper);
  g.strokeStyle = tone(color, 0.55);
  g.lineWidth = 1.1;
  g.stroke();
}

/** Cut a wall into `n` pieces and paint each; `jitter` moves them out of line. */
export function pieces(
  wall: Segment,
  n: number,
  paintOne: (at: Footprint, i: number, q: number) => void,
  jitter = 0,
): void {
  const { x, y, col, row, flat } = wall;
  const length = (ARENA.cell - 2 * END) / n;
  for (let i = 0; i < n; i++) {
    const across = -THICK / 2 + (hash(col, row, i * 9 + +flat) - 0.5) * jitter;
    const along = END + i * length;
    const at = flat
      ? { x: x + along, y: y + across, w: length - 0.6, h: THICK }
      : { x: x + across, y: y + along, w: THICK, h: length - 0.6 };
    paintOne(at, i, hash(col, row, i + +flat * 4));
  }
}

/** What lies on the ground where a piece has been shot out of a wall. */
export function rubble(g: Ctx, { x, y, w, h }: Footprint, color: string, seed: number): void {
  for (let i = 0; i < 9; i++) {
    const [a, b] = [hash(i, seed, 3), hash(seed, i, 5)];
    g.save();
    g.translate(x + w * a, y + h * b);
    g.rotate(a * 9);
    box(g, [-4 - b * 2, -2, 8 + b * 4, 4, 1], tone(color, -0.65));
    box(g, [-3.4 - b * 2, -2, 7 + b * 4, 2.8, 1], tone(color, b * 0.3 - 0.1));
    g.restore();
  }
}

/** Tells the walls of a map apart. */
export const seedOf = (wall: Segment) => wall.col * 7 + wall.row;
export const isCracked = (wall: Segment) => wall.left < BRICK_HITS;

export interface Fruit {
  inside: string;
  colors: readonly [shade: string, peel: string, shine: string];
}

/** Wooden crates, closed or full of `fruit`; the middle one is gone once the wall is hit. */
export function crates(g: Ctx, wall: Segment, color: string, fruit?: Fruit): void {
  pieces(wall, 3, (at, i) => {
    const { x, y, w, h } = at;
    if (isCracked(wall) && i === 1) {
      rubble(g, at, color, seedOf(wall));
      if (fruit)
        for (let j = 0; j < 4; j++)
          dot(g, x + w * hash(j, wall.row), y + h * hash(wall.col, j), 2.6, fruit.colors[1]);
      return;
    }
    const tall = TALL + 1;
    const wood = vary(color, hash(i, wall.col, wall.row));
    solid(g, { x: x + 0.6, y, w: w - 1.2, h }, tall, wood, 1.5);
    const top = { x: x + 3, y: y - tall + 3, w: w - 6, h: h - 6 };
    if (fruit) paintFruit(g, top, fruit);
    else paintLid(g, top, color);
    if (!wall.flat) return;
    const seam = y + h - tall * 0.5;
    polyline(g, [x + 1.5, seam, x + w - 1.5, seam], tone(color, -0.62), 1);
    for (const nail of [3.5, w - 3.5]) dot(g, x + nail, y + h - tall * 0.76, 0.9, SCENERY.nail);
  });
}

/** A sunken panel of three boards with a bar across. */
function paintLid(g: Ctx, { x, y, w, h }: Footprint, color: string): void {
  box(g, [x, y, w, h, 1], tone(color, -0.18));
  const [left, right] = [x + 1, x + w - 1];
  for (let j = 1; j < 3; j++) {
    const board = y + (h * j) / 3;
    polyline(g, [left, board, right, board], tone(color, -0.5), 0.9);
  }
  const bar = [left, y + h - 1, right, y + 1];
  polyline(g, bar, tone(color, -0.45), 3.6);
  polyline(g, bar, tone(color, 0.22), 2.2);
}

function paintFruit(g: Ctx, { x, y, w, h }: Footprint, { inside, colors }: Fruit): void {
  box(g, [x, y, w, h, 1], inside);
  for (let j = 0; j < 6; j++) {
    const [fx, fy] = [x + w * (0.2 + (j % 3) * 0.3), y + h * (j < 3 ? 0.25 : 0.72)];
    dot(g, fx, fy, 3.1, colors[0]);
    dot(g, fx - 0.5, fy - 0.6, 2.5, colors[1]);
    dot(g, fx - 1.2, fy - 1.3, 0.8, colors[2]);
  }
}
