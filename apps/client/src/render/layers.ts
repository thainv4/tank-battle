import type { Look } from "@tank/protocol";
import { paintTrack } from "./art.ts";
import { ARENA, nextRandom, type Maze } from "@tank/core";
import { SCENERY } from "../theme.ts";
import { dot, ellipse, lines, OUTLINE, spikes, type Ctx, type Segment } from "./shapes.ts";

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

/** Log fences for the inner walls; the border is the picture frame around the canvas. */
export function paintWalls(g: Ctx, maze: Maze): void {
  const logs = maze.walls
    .filter((w) => (w.w > w.h ? w.y > 0 && w.y < H - 10 : w.x > 0 && w.x < W - 10))
    .map((w): Segment => {
      const half = WT / 2;
      return [w.x + half, w.y + half, w.x + w.w - half, w.y + w.h - half];
    });
  if (!logs.length) return;
  lines(g, logs, SCENERY.shadow, 11, 3, 7);
  lines(g, logs, OUTLINE, 13.5, 0, 1.8);
  lines(g, logs, SCENERY.logDark, 9, 0, 1.8);
  lines(g, logs, SCENERY.log, 9, 0, -0.4);
  for (const [x, y, x2, y2] of logs) {
    const flat = y === y2;
    lines(
      g,
      [flat ? [x + 12, y - 2.6, x2 - 12, y - 2.6] : [x - 2.3, y + 11, x - 2.3, y2 - 11]],
      SCENERY.logHi,
      2.2,
    );
    const grain: Segment[] = flat
      ? [
          [x + 22, y + 1.4, x + 34, y + 1.4],
          [x + 46, y + 1.8, x + 54, y + 1.8],
        ]
      : [
          [x + 1.7, y + 22, x + 1.7, y + 34],
          [x + 1.3, y + 46, x + 1.3, y + 54],
        ];
    lines(g, grain, SCENERY.grain, 1.5);
  }
  for (const [x1, y1, x2, y2] of logs)
    for (const [x, y] of [
      [x1, y1],
      [x2, y2],
    ] as const) {
      dot(g, x, y, 6.9, SCENERY.logEnd, 2.1);
      dot(g, x, y, 3.4, null, 1.5, SCENERY.logRing);
      dot(g, x, y, 1, SCENERY.logRing);
    }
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
