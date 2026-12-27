import { ARENA } from "@tank/core";
import { LANTERN as C } from "../../theme.ts";
import { box, dot, ellipse, polyline, type Ctx } from "../shapes.ts";
import { hash } from "./noise.ts";
import { boat, tree, tuft } from "./scenery.ts";
import { crates, solid } from "./solids.ts";
import { mix, ramp, rgb, tone } from "./tones.ts";
import type { MapArt, Prop, View } from "./types.ts";
import { fireworks } from "./weather.ts";

const FULL = Math.PI * 2;
const { cell } = ARENA;
const paving = ramp(C.paving);
const river = ramp(C.river);
const [worn, kerb] = [rgb(C.worn), rgb(C.kerb)];

/** How far a point is towards the river, which flows where there is most room to see it. */
function riverward({ width, height, x1, y1 }: View, x: number, y: number): number {
  return y1 - height > x1 - width ? y - height : x - width;
}
/** Posts above this carry lanterns, and above the second one, orange ones. */
const LAMP = [0.45, 0.75] as const;

/** Tiled walls that hold, and crates of oranges that do not, in an old town at night. */
export const lantern: MapArt = {
  colors: C,
  light: { beams: 0, shine: 1 },
  weather: fireworks(C.rocket, C.fireworks),
  spacing: { gap: 54, near: 34 },

  night: {
    dark: C.dark,
    firefly: C.firefly,
    lamp: (x, y, q) =>
      q > LAMP[0] ? { x, y: y - 2, r: 105, color: C.glows[q > LAMP[1] ? 1 : 0] } : null,
  },

  ground({ x, y, fine, broad, path }, _, view) {
    const at = riverward(view, x, y) + (broad - 0.5) * 16;
    if (at > 68) return river(fine * 1.5 - 0.25);
    return at > 62 ? kerb : mix(paving(fine * 1.4 - 0.2), worn, path * 0.35);
  },

  /** Paving stones, up to the river. */
  floor(g, view) {
    const [w, h] = [40, 20];
    for (let row = Math.floor(view.y0 / h); row * h < view.y1; row++)
      for (let col = Math.floor(view.x0 / w); col * w < view.x1 + w; col++) {
        const [x, y] = [col * w - (row & 1) * (w / 2), row * h];
        if (Math.max(riverward(view, x, y), riverward(view, x + w, y + h)) > 54) continue;
        const q = hash(col, row, 4) - 0.5;
        g.globalAlpha = Math.abs(q) * 0.27;
        box(g, [x + 1, y + 1, w - 2, h - 2, 3], C.slabs[q > 0 ? 0 : 1]);
        g.globalAlpha = 1;
        g.fillStyle = C.joint;
        g.fillRect(x, y + h - 1.4, w, 1.5);
        g.fillRect(x + w - 1.2, y, 1.4, h);
      }
  },

  detail(g, x, y, q, k) {
    if (k < 0.4)
      for (let i = 0; i < 4; i++) {
        const [dx, dy] = [Math.cos(i * 2 + q) * 3 * i, Math.sin(i * 2 + q) * 2.4 * i];
        ellipse(g, x + dx, y + dy, 1.9, 1.4, C.petals[i % 2 ? 0 : 1]);
      }
    else if (k < 0.55) {
      ellipse(g, x, y, 14, 7, C.puddle);
      ellipse(g, x - 3, y - 1, 7, 3, C.puddleHi);
    } else if (k < 0.62) tuft(g, x, y, C.weed);
  },

  steel(g, { x, y, flat }) {
    if (flat) {
      const long = cell - 8;
      box(g, [x + 4, y - 8, long, 16.5, 1], C.edge);
      const plaster = g.createLinearGradient(0, y - 6, 0, y + 8);
      plaster.addColorStop(0, C.wall[0]);
      plaster.addColorStop(1, C.wall[1]);
      box(g, [x + 5, y - 7, long - 2, 14.5, 1], plaster);
      box(g, [x + 5, y + 4.5, long - 2, 3, 0], C.wallBase);
      tiles(g, x + 4, y - 22, long, 18, C.tile);
      box(g, [x + 3, y - 17, long + 2, 5, 2], C.ridge);
      box(g, [x + 3, y - 17, long + 2, 2, 2], C.ridgeHi);
      return;
    }
    box(g, [x - 8, y + 4, 16, cell - 4, 1], C.edge);
    box(g, [x - 7, y + cell - 14, 14, 13, 1], C.wall[1]);
    // The roof falls off to both sides, the right one in the shade.
    for (let i = 0; i < 12; i++)
      for (const [dx, light] of [
        [-10, 0.12],
        [0, -0.24],
      ] as const) {
        const at = y - 8 + i * 6.1;
        box(g, [x + dx, at, 10, 6.6, 1], tone(C.tile, light - 0.3));
        box(g, [x + dx, at, 10, 4.6, 2], tone(C.tile, light));
      }
    box(g, [x - 2.6, y - 9, 5.2, cell - 5, 2], C.ridge);
    box(g, [x - 2.6, y - 9, 2.2, cell - 5, 2], C.ridgeHi);
  },

  brick(g, wall) {
    crates(g, wall, C.crate, { inside: C.crateInside, colors: C.orange });
  },

  post(g, x, y, q) {
    const lit = q > LAMP[0];
    solid(g, { x: x - 9, y: y - 9, w: 18, h: 18 }, 17, C.posts[lit ? 1 : 0]);
    tiles(g, x - 11, y - 30, 22, 15, C.postRoof);
    ellipse(g, x, y - 32, 4, 3.4, C.gold);
    if (!lit) return;
    for (const dx of [-13, 13]) lamp(g, x + dx, y - 7, 5.6, C.lamps[q > LAMP[1] ? 1 : 0]);
  },

  prop({ x, y, out, q, k }, view): Prop | null {
    const at = riverward(view, x, y);
    if (at > 84 && k > 0.5)
      return {
        ...{ x, y, shadow: 0, light: { x, y, r: 58, color: C.glows[1] } },
        paint(g) {
          if (k > 0.85) boat(g, x, y, 24, q, C.boat);
          // A paper flower with a candle.
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * FULL;
            const color = C.floats[Math.floor(q * 3)] ?? C.floats[0];
            ellipse(g, x + Math.cos(a) * 6, y + Math.sin(a) * 4, 3.4, 2.4, color);
          }
          dot(g, x, y - 1, 3, C.candle);
        },
      };
    if (at > 40) return null;
    if (k > 0.3 && out > 52)
      return {
        ...{ x, y: y + 10, shadow: 36, wide: 34 },
        light: { x, y: y - 6, r: 88, color: C.glows[1] },
        paint(g) {
          house(g, x, y + 10, 31, q);
        },
      };
    return {
      ...{ x, y, shadow: 18 },
      paint(g) {
        tree(g, x, y, 20 + q * 8, q, C.trees[k > 0.12 ? 0 : 1]);
      },
    };
  },

  /** Fireflies. */
  air(g, { x0, y0, x1, y1 }, time) {
    for (let i = 0; i < 46; i++) {
      const x = x0 + (hash(i, 1) + Math.sin(time * 0.3 + i) * 0.02) * (x1 - x0);
      const y = y0 + (hash(i, 2) + Math.cos(time * 0.24 + i * 2) * 0.025) * (y1 - y0);
      const bright = 0.5 + 0.5 * Math.sin(time * 2 + i);
      g.globalAlpha = bright * 0.22;
      dot(g, x, y, 4.5, C.firefly);
      g.globalAlpha = bright * 0.8;
      dot(g, x, y, 1.5, C.firefly);
    }
    g.globalAlpha = 1;
  },
};

/** Rows of roof tiles that run down towards the viewer. */
function tiles(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  box(g, [x - 1.5, y - 1.5, w + 3, h + 3, 2], C.edge);
  const n = Math.max(2, Math.round(w / 6));
  const wide = w / n;
  for (let i = 0; i < n; i++) {
    const at = x + i * wide;
    const round = g.createLinearGradient(at, 0, at + wide, 0);
    round.addColorStop(0, tone(color, 0.2));
    round.addColorStop(0.55, color);
    round.addColorStop(1, tone(color, -0.5));
    g.fillStyle = round;
    g.fillRect(at, y, wide, h);
    dot(g, at + wide / 2, y + h, wide * 0.42, tone(color, 0.12));
  }
  g.fillStyle = C.tileLine;
  for (let down = 5; down < h; down += 5) g.fillRect(x, y + down, w, 1);
}

function lamp(g: Ctx, x: number, y: number, s: number, color: string): void {
  polyline(g, [x, y - s * 1.5, x, y - s * 0.9], C.cord, 1.2);
  ellipse(g, x, y, s * 1.05, s * 0.95, tone(color, -0.6));
  const light = g.createRadialGradient(x, y, 0, x, y, s);
  light.addColorStop(0, C.flame);
  light.addColorStop(0.5, tone(color, 0.3));
  light.addColorStop(1, color);
  ellipse(g, x, y, s * 0.94, s * 0.85, light);
  g.strokeStyle = tone(color, -0.3);
  g.lineWidth = 0.8;
  for (const k of [0.35, 0.72]) {
    g.beginPath();
    g.ellipse(x, y, s * k, s * 0.84, 0, 0, FULL);
    g.stroke();
  }
  for (const end of [-1, 0.76]) box(g, [x - s * 0.4, y + end * s, s * 0.8, s * 0.24, 1], C.gold);
  polyline(g, [x, y + s, x, y + s * 1.7], C.gold, 1.4);
}

function house(g: Ctx, x: number, y: number, s: number, q: number): void {
  const [w, h] = [s * 2.1, s * 0.95];
  const color = C.houses[Math.floor(q * 3)] ?? C.houses[0];
  box(g, [x - w / 2 - 1, y - h - 1, w + 2, h + 2, 1], C.edge);
  const plaster = g.createLinearGradient(0, y - h, 0, y);
  plaster.addColorStop(0, tone(color, -0.3));
  plaster.addColorStop(1, color);
  box(g, [x - w / 2, y - h, w, h, 1], plaster);
  for (const side of [-0.68, 0, 0.68]) {
    const at = x + side * s;
    box(g, [at - s * 0.2, y - h * 0.68, s * 0.4, h * 0.68, 1], C.frame);
    box(g, [at - s * 0.15, y - h * 0.62, s * 0.3, h * (side ? 0.34 : 0.62), 1], C.window);
    polyline(g, [at, y - h * 0.62, at, y - 1], C.windowBar, 1.6);
  }
  tiles(g, x - w * 0.57, y - h - s * 0.78, w * 1.14, s * 0.92, C.roofs[q > 0.5 ? 1 : 0]);
  box(g, [x - w * 0.6, y - h - s * 0.87, w * 1.2, s * 0.15, 3], C.ridge);
  box(g, [x - w * 0.6, y - h - s * 0.87, w * 1.2, s * 0.06, 3], C.ridgeHi);
  for (const side of [-1, 1])
    lamp(g, x + side * s * 0.36, y - h * 0.55, s * 0.15, C.lamps[side < 0 ? 0 : 1]);
}
