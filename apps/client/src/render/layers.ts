import type { Look } from "@tank/protocol";
import { paintTrack } from "./art.ts";
import { BLAST, SCENERY } from "../theme.ts";
import { LYING, type Facing } from "./facing.ts";
import { paintChunk, type Chunk } from "./particles.ts";
import type { Ctx } from "./shapes.ts";

/** Decal resolution: independent of the screen so that a resize keeps the marks. */
const DECAL_SCALE = 2;

/** Marks that stay on the ground for the whole round: tracks and scorches. */
export class Decals {
  /** As it is seen: turning the picture again in every frame would take too long on phones. */
  canvas = document.createElement("canvas");
  /** Draws in the coordinates of the game. */
  private facing = LYING;
  private g = this.clear();

  clear(): Ctx {
    const { canvas } = this;
    const { width, height, matrix } = this.facing;
    canvas.width = Math.round(width * DECAL_SCALE);
    canvas.height = Math.round(height * DECAL_SCALE);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D is not available");
    g.setTransform(DECAL_SCALE, 0, 0, DECAL_SCALE, 0, 0);
    g.transform(...matrix);
    g.lineCap = g.lineJoin = "round";
    return g;
  }

  /** The phone was turned: so are the marks. */
  face(facing: Facing): void {
    if (facing === this.facing) return;
    const { canvas: old, facing: before } = this;
    this.canvas = document.createElement("canvas");
    this.facing = facing;
    this.g = this.clear();
    this.g.save();
    const { a, b, c, d, e, f } = new DOMMatrix(before.matrix).inverse();
    this.g.transform(a, b, c, d, e, f);
    this.g.drawImage(old, 0, 0, before.width, before.height);
    this.g.restore();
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
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    BLAST.burnt.forEach((color, i) => {
      fade.addColorStop(i / 2, color);
    });
    g.fillStyle = fade;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.strokeStyle = BLAST.streak;
    for (let i = 0; i < 13; i++) {
      const a = ((i + Math.random() * 0.6) / 13) * Math.PI * 2;
      const [from, to] = [r * (0.3 + Math.random() * 0.2), r * (0.75 + Math.random() * 0.5)];
      g.lineWidth = 1.5 + Math.random() * 3;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from);
      g.lineTo(x + Math.cos(a) * to, y + Math.sin(a) * to);
      g.stroke();
    }
  }

  /** A piece of wreckage that has come to rest. */
  litter(chunk: Chunk): void {
    this.g.globalAlpha = 0.55;
    paintChunk(this.g, chunk, chunk);
    this.g.globalAlpha = 1;
  }
}
