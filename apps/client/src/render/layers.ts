import type { Look } from "@tank/protocol";
import { paintTrack } from "./art.ts";
import { SCENERY } from "../theme.ts";
import { LYING, type Facing } from "./facing.ts";
import { ellipse, spikes, type Ctx } from "./shapes.ts";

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
    spikes(g, x, y, 9, r, r * 0.7, x % 1);
    g.fillStyle = g.strokeStyle = SCENERY.scorch;
    g.lineWidth = 5;
    g.fill();
    g.stroke();
    ellipse(g, x, y, r * 0.48, r * 0.36, SCENERY.scorchCore);
  }
}
