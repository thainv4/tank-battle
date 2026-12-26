import { CANYON as C } from "../../theme.ts";
import { box, dot, ellipse, polyline, type Ctx } from "../shapes.ts";
import { hash, smooth } from "./noise.ts";
import { fern, rock, tuft } from "./scenery.ts";
import { isCracked, pieces, rubble, seedOf, solid, TALL } from "./solids.ts";
import { mix, ramp, rgb, tone, vary } from "./tones.ts";
import type { MapArt, Prop } from "./types.ts";
import { duststorm } from "./weather.ts";

const sand = ramp(C.sand);
const cliff = ramp(C.cliff);
const [worn, streak, dark, lit] = [rgb(C.worn), rgb(C.streak), rgb(C.cliffDark), rgb(C.cliffLit)];
/** Width of a ledge of the cliffs around the arena. */
const LEDGE = 54;

/** Red sandstone that holds, and sandbags that do not, at the bottom of a gorge. */
export const canyon: MapArt = {
  colors: C,
  light: { beams: 7, shine: 0.8 },
  weather: duststorm(C.storm, C.tumbleweed, C.shade),
  spacing: { gap: 46, near: 24 },

  ground({ x, y, fine, broad, out, path }, noise) {
    const wind = 0.18 * smooth(0.5, 0.75, noise.soft(x / 60 + fine * 2, y / 9));
    const floor = mix(mix(sand(fine * 1.4 - 0.2), worn, path * 0.5), streak, wind);
    const up = out + (broad - 0.5) * 120 + (fine - 0.5) * 22 - 34;
    if (out <= 6 || up <= 0) return floor;
    // Each ledge: dark at its foot, a bright rim, then flat rock of its own shade.
    const ledge = Math.floor(up / LEDGE);
    const at = up / LEDGE - ledge;
    const stone = cliff(((ledge * 0.37) % 1) * 0.5 + 0.15 + fine * 0.4);
    if (at < 0.3) return mix(stone, dark, 0.8 - at * 1.6);
    return at < 0.42 ? mix(stone, lit, 0.6) : stone;
  },

  detail(g, x, y, q, k) {
    if (k < 0.3) tuft(g, x, y, C.weeds[q > 0.5 ? 0 : 1], 6);
    else if (k < 0.42) {
      polyline(g, [x - 9, y + 3, x - 3, y, x + 1, y + 3, x + 8, y - 2], C.crack, 1.2);
      polyline(g, [x - 3, y, x - 1, y - 6], C.crack, 1);
    } else if (k < 0.47) {
      // A skull with horns.
      ellipse(g, x, y, 5, 4, C.bone);
      box(g, [x - 3, y + 1, 6, 5, 2], C.bone);
      for (const side of [-1, 1]) {
        dot(g, x + side * 1.8, y + 0.5, 1.3, C.boneEye);
        polyline(g, [x + side * 5, y - 2, x + side * 10, y - 5], C.bone, 2);
      }
    } else {
      ellipse(g, x + 1, y + 1.5, 2.4 + q * 2, 1.8 + q, C.pebbleShade);
      ellipse(g, x, y, 2.4 + q * 2, 1.8 + q, C.pebble);
    }
  },

  steel(g, wall) {
    pieces(
      wall,
      2,
      ({ x, y, w, h }, _, q) => {
        const tall = TALL + 1 + q * 5;
        const top = y - tall;
        solid(g, { x: x - 0.8, y: y - 0.5, w: w + 1.6, h: h + 1 }, tall, vary(C.stone, q), 5);
        if (wall.flat)
          for (const [i, up] of [0.35, 0.68].entries()) {
            const at = y + h - tall * up;
            const layer = [x + 2, at, x + w * 0.5, at + 1.2, x + w - 2, at];
            polyline(g, layer, C.layers[i ? 1 : 0], 1.3);
          }
        const crack = [x + w * 0.25, top + 4, x + w * 0.55, top + h * 0.55];
        polyline(g, [...crack, x + w * 0.8, top + h * 0.45], C.stoneCrack, 1.1);
      },
      2,
    );
  },

  /** Two layers of sandbags. */
  brick(g, wall) {
    for (const upper of [false, true])
      pieces(wall, wall.flat ? 3 : 4, (at, i) => {
        const { x, y, w, h } = at;
        if (isCracked(wall) && i === 1) {
          if (!upper) rubble(g, at, C.chip, seedOf(wall));
          return;
        }
        const color = vary(C.sack, hash(i, wall.col, wall.row + +upper));
        if (wall.flat && upper) sandbag(g, x + 4, y - 9, w - 5, 13, color);
        else if (wall.flat) sandbag(g, x, y + 4, w, 11, color);
        else if (upper) sandbag(g, x, y - 10, w, h - 1, color);
        else sandbag(g, x - 2, y, w + 4, h - 1, color);
      });
  },

  post(g, x, y, q) {
    rock(g, x, y + 2, 13.5, q * 6, C.post);
    rock(g, x - 1, y - 9, 9, q * 4 + 1, C.postTop);
  },

  prop({ x, y, q, k }): Prop {
    if (k > 0.6)
      return {
        ...{ x, y, shadow: 9 },
        paint(g) {
          cactus(g, x, y, 15 + q * 8);
        },
      };
    if (k > 0.22)
      return {
        ...{ x, y, shadow: 15 },
        paint(g) {
          rock(g, x, y, 13 + q * 12, q * 6, C.rock);
          if (q > 0.55) rock(g, x - 2, y - 13, 9 + q * 5, q * 3, C.rockTop);
        },
      };
    return {
      ...{ x, y, shadow: 6 },
      paint(g) {
        fern(g, x, y, 11, q, C.fern);
      },
    };
  },

  /** Sand on the wind. */
  air(g, { x0, y0, x1, y1 }, time) {
    g.fillStyle = C.wind;
    for (let i = 0; i < 25; i++) {
      const along = (hash(i, 1) + time * (0.05 + hash(i, 3) * 0.06)) % 1;
      const y = y0 + hash(i, 2) * (y1 - y0) + Math.sin(time + i) * 6;
      g.fillRect(x0 + along * (x1 - x0), y, 14 + hash(i, 4) * 20, 1.3);
    }
  },
};

function sandbag(g: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  box(g, [x - 1, y - 1, w + 2, h + 2, 5], C.sackEdge);
  const cloth = g.createLinearGradient(0, y, 0, y + h);
  cloth.addColorStop(0, tone(color, 0.28));
  cloth.addColorStop(1, tone(color, -0.28));
  box(g, [x, y, w, h, 4.5], cloth);
  for (const seam of [x + 3, x + w - 3])
    polyline(g, [seam, y + h * 0.35, seam, y + h * 0.65], C.sackSeam, 1.2);
}

function cactus(g: Ctx, x: number, y: number, s: number): void {
  const trunk = (width: number, color: string, dx: number) => {
    const at = x + dx * s;
    polyline(g, [at, y, at, y - s * 1.5], color, s * width);
    const [left, right] = [at - s * 0.48, at + s * 0.46];
    polyline(g, [at, y - s * 0.5, left, y - s * 0.55, left, y - s * 1.05], color, s * width);
    polyline(g, [at, y - s * 0.72, right, y - s * 0.76, right, y - s * 1.25], color, s * width);
  };
  trunk(0.42, C.cactus[0], 0);
  trunk(0.32, C.cactus[1], 0);
  trunk(0.07, C.cactus[2], -0.07);
  dot(g, x, y - s * 1.66, s * 0.13, C.bloom[0]);
  dot(g, x + s * 0.46, y - s * 1.4, s * 0.1, C.bloom[1]);
}
