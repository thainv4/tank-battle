import { createSheet } from "./maps/bake.ts";
import type { Ctx } from "./shapes.ts";

/** More than ever show at a time; past it, all are painted again. */
const MOST = 120;

/** Small pictures that stay the same for many frames, such as names: painted once and kept. */
export class Stamps {
  private readonly stamps = new Map<string, HTMLCanvasElement>();
  private scale = 0;

  /**
   * Put what `paint` draws at (x, y), on whole pixels so that writing stays sharp. `paint` has `w`
   * by `h` world units from the origin on. `key` stands for all that it depends on; `scale` is
   * what the canvas has when the view is not zoomed.
   */
  draw(
    g: Ctx,
    key: string,
    [x, y, w, h]: readonly [number, number, number, number],
    scale: number,
    paint: (g: Ctx) => void,
  ): void {
    const { stamps } = this;
    if (scale !== this.scale || stamps.size > MOST) stamps.clear();
    this.scale = scale;
    // Parts that lie on top of each other must be as see-through as they were.
    const { globalAlpha } = g;
    const full = `${key},${globalAlpha.toFixed(2)}`;
    let stamp = stamps.get(full);
    if (!stamp) {
      const sheet = createSheet(Math.ceil(w * scale), Math.ceil(h * scale));
      sheet.g.scale(scale, scale);
      sheet.g.globalAlpha = globalAlpha;
      paint(sheet.g);
      stamps.set(full, (stamp = sheet.canvas));
    }
    const { a, e, f } = g.getTransform();
    g.save();
    g.globalAlpha = 1;
    g.setTransform(a / scale, 0, 0, a / scale, Math.round(x * a + e), Math.round(y * a + f));
    g.drawImage(stamp, 0, 0);
    g.restore();
  }
}
