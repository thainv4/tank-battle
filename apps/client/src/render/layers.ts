import type { Look } from "@tank/protocol";
import { paintTrack } from "./art.ts";
import { ARENA } from "@tank/core";
import { SCENERY } from "../theme.ts";
import { ellipse, spikes, type Ctx } from "./shapes.ts";

const { width: W, height: H } = ARENA;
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
