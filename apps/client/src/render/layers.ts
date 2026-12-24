import type { Look } from "@tank/protocol";
import { paintTrack } from "./art.ts";
import { ARENA, BRICK_HITS, edgeOf, nextRandom, STEEL, type Maze, type Wall } from "@tank/core";
import { SCENERY } from "../theme.ts";
import { box, dot, ellipse, lines, OUTLINE, paint, spikes, type Ctx } from "./shapes.ts";

const { cols, rows, cell, width: W, height: H, wall: WT } = ARENA;
/** Decal resolution: independent of the screen so that a resize keeps the marks. */
const DECAL_SCALE = 2;

/** An off-screen canvas in world coordinates. */
export class Layer {
  readonly canvas = document.createElement("canvas");
  readonly g: Ctx;

  constructor() {
    const g = this.canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D is not available");
    this.g = g;
  }

  /** Resize (which also clears) and map world units onto pixels. */
  reset(scale: number): void {
    this.canvas.width = Math.round(W * scale);
    this.canvas.height = Math.round(H * scale);
    this.g.setTransform(scale, 0, 0, scale, 0, 0);
    this.g.lineCap = this.g.lineJoin = "round";
  }
}

/** Checkered grass with tufts and flowers. `seed` only varies the decoration. */
export function paintFloor(g: Ctx, seed: number): void {
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 ? SCENERY.grassDark : SCENERY.grass;
      g.fillRect(c * cell, r * cell, cell + 0.5, cell + 0.5);
    }
  const rng = { rng: seed };
  for (let i = 0; i < 46; i++) {
    const x = 15 + nextRandom(rng) * (W - 30);
    const y = 15 + nextRandom(rng) * (H - 30);
    if (i % 3) {
      g.strokeStyle = SCENERY.tuft;
      g.lineWidth = 2.2;
      g.stroke(new Path2D(`M${x - 5} ${y}q1 -5 -1 -8M${x} ${y}v-10M${x + 5} ${y}q-1 -5 1 -8`));
    } else {
      const color = SCENERY.petals[(i / 3) % SCENERY.petals.length] ?? SCENERY.grass;
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5;
        dot(g, x + 4 * Math.cos(a), y + 4 * Math.sin(a), 2.9, color);
      }
      dot(g, x, y, 2.3, SCENERY.pollen);
    }
  }
}

/** Half the thickness of a wall as it is drawn, a little more than what stops a tank. */
const THICK = 5.5;
/** Bricks per wall and row. */
const BRICKS = 5;

/**
 * Brick and steel for the inner walls; the border is the picture frame around the canvas. Bricks
 * come first, so that steel posts cover their ends.
 */
export function paintWalls(g: Ctx, maze: Maze): void {
  const inner = maze.walls
    .filter((w) => (w.w > w.h ? w.y > 0 && w.y < H - 10 : w.x > 0 && w.x < W - 10))
    .map((w) => ({ w, left: maze.bricks[edgeOf(w)] ?? STEEL }));
  const along = (w: Wall, paintOne: (length: number) => void) => {
    g.save();
    g.translate(w.x + WT / 2, w.y + WT / 2);
    if (w.h > w.w) g.rotate(Math.PI / 2);
    paintOne(Math.max(w.w, w.h) - WT);
    g.restore();
  };
  for (const { w } of inner) {
    const [x, y] = [w.x + WT / 2, w.y + WT / 2];
    lines(g, [[x, y, x + w.w - WT, y + w.h - WT]], SCENERY.shadow, 11, 3, 7);
  }
  for (const { w, left } of inner)
    if (left !== STEEL)
      along(w, (length) => {
        paintBricks(g, length, left < BRICK_HITS);
      });
  for (const { w, left } of inner)
    if (left === STEEL)
      along(w, (length) => {
        paintSteel(g, length);
      });
}

/** Two rows of bricks along the x axis; `cracked` once hit. */
function paintBricks(g: Ctx, length: number, cracked: boolean): void {
  box(g, [-THICK, -THICK, length + THICK * 2, THICK * 2, 2], SCENERY.mortar, 4.4);
  const size = length / BRICKS;
  for (const [row, y] of [-THICK + 0.6, 0.6].entries())
    for (let i = 0; i <= BRICKS; i++) {
      // Every other row is half a brick further on; a hit has knocked a few out.
      const from = Math.max(-THICK + 0.6, (i - (row ? 0 : 0.5)) * size + 0.6);
      const to = Math.min(length + THICK - 0.6, (i + (row ? 1 : 0.5)) * size - 0.6);
      if (to - from < 2) continue;
      const gone = cracked && (i * 2 + row) % 5 === 2;
      const color = gone ? OUTLINE : (i + row) % 2 ? SCENERY.brick : SCENERY.brickDark;
      box(g, [from, y, to - from, THICK - 1.2, 1], color);
      if (!gone) lines(g, [[from + 1.5, y + 1, to - 1.5, y + 1]], SCENERY.brickHi, 1);
    }
  if (!cracked) return;
  const x = length / 2;
  g.beginPath();
  g.moveTo(x - 3, -THICK);
  for (const [dx, y] of [
    [3, -1.5],
    [-2, 1.5],
    [2, THICK],
  ] as const)
    g.lineTo(x + dx, y);
  paint(g, null, 2.4);
}

/** A riveted steel beam along the x axis. */
function paintSteel(g: Ctx, length: number): void {
  box(g, [-THICK, -THICK, length + THICK * 2, THICK * 2, 3], SCENERY.steelDark, 4.4);
  box(g, [-THICK, -THICK, length + THICK * 2, THICK * 1.5, 3], SCENERY.steel);
  lines(g, [[0, -THICK + 2, length, -THICK + 2]], SCENERY.steelHi, 1.8);
  for (let i = 0; i <= 4; i++) dot(g, (length * i) / 4, 0.8, 1.7, SCENERY.steelHi, 1.2);
}

/** Marks that stay on the ground for the whole round: tracks and scorches. */
export class Decals extends Layer {
  clear(): void {
    this.reset(DECAL_SCALE);
  }

  track(x: number, y: number, angle: number, style: Look["track"] = "plain"): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.translate(0, -10.25);
    paintTrack(g, style, SCENERY.track);
    g.restore();
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.translate(0, 10.25);
    paintTrack(g, style, SCENERY.track);
    g.restore();
  }

  scorch(x: number, y: number, r: number): void {
    const { g } = this;
    spikes(g, x, y, 9, r, r * 0.7, x % 1);
    g.fillStyle = g.strokeStyle = SCENERY.scorch;
    g.lineWidth = 5;
    g.fill();
    g.stroke();
    ellipse(g, x, y, r * 0.48, r * 0.36, SCENERY.scorchCore);
  }
}
