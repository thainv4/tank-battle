import { JUNGLE as C, SCENERY } from "../../theme.ts";
import { box, dot, ellipse, polyline } from "../shapes.ts";
import { hash, smooth } from "./noise.ts";
import { fern, rock, statue, tree, tuft } from "./scenery.ts";
import { crates, pieces, solid, TALL } from "./solids.ts";
import { mix, ramp, rgb, vary } from "./tones.ts";
import type { MapArt, Prop } from "./types.ts";
import { rain } from "./weather.ts";

const grass = ramp(C.grass);
const dirt = ramp(C.dirt);
const forest = ramp(C.forest);
const pond = ramp(C.pond);
const bank = rgb(C.bank);

/** An overgrown temple: mossy stone that holds, wooden crates that do not. */
export const jungle: MapArt = {
  colors: C,
  light: { beams: 9, shine: 1 },
  weather: rain(...C.rain),
  spacing: { gap: 34, near: 30 },

  ground({ fine, broad, out, path }) {
    const inside = mix(grass(fine * 1.5 - 0.25), dirt(broad), path * 0.78);
    if (out <= 4) return inside;
    const wild = mix(inside, forest(fine), smooth(4, 90, out));
    const wet = smooth(0.55, 0.6, broad) * smooth(34, 66, out + (fine - 0.5) * 70);
    if (!wet) return wild;
    const shore = mix(wild, bank, Math.min(1, wet * 3));
    return mix(shore, pond(fine * 1.4 - 0.2), smooth(0.3, 0.9, wet));
  },

  detail(g, x, y, q, k) {
    if (k < 0.55) tuft(g, x, y, C.tufts[q > 0.5 ? 0 : 1]);
    else if (k < 0.7) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        dot(g, x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.2, 1.6, C.petals[q > 0.5 ? 0 : 1]);
      }
      dot(g, x, y, 1.3, C.pollen);
    } else if (k < 0.82) {
      box(g, [x - 9, y - 6, 18, 12, 3], C.slabShade);
      box(g, [x - 9, y - 7, 18, 12, 3], C.slab);
      polyline(g, [x - 5, y - 4, x + 1, y - 1, x + 5, y - 3], C.slabCrack, 1);
    } else ellipse(g, x, y, 2 + q * 2, 1.5 + q, C.pebble);
  },

  steel(g, wall) {
    pieces(
      wall,
      3,
      (at, _, q) => {
        const { x, y, w, h } = at;
        const tall = TALL + q * 3;
        const top = y - tall;
        solid(g, at, tall, vary(C.stone, q), 3.5);
        if (q > 0.35) {
          const moss = x + w * q;
          ellipse(g, moss, top + 2, w * 0.3, 3.2, SCENERY.moss);
          ellipse(g, moss - 1, top + 1, w * 0.18, 1.6, SCENERY.mossHi);
          if (wall.flat) box(g, [moss - 2, top + h - 2, 3, 6 + q * 5, 2], SCENERY.mossDark);
        } else {
          const crack = [
            x + w * 0.3,
            top + 3,
            x + w * 0.5,
            top + h * 0.5,
            x + w * 0.4,
            top + h - 2,
          ];
          polyline(g, crack, C.stoneCrack, 1.1);
        }
      },
      1.6,
    );
  },

  brick(g, wall) {
    crates(g, wall, C.crate);
  },

  post(g, x, y, q) {
    solid(g, { x: x - 10, y: y - 10, w: 20, h: 20 }, 17, C.post, 4);
    solid(g, { x: x - 6.5, y: y - 7, w: 13, h: 13 }, 21, C.postTop);
    if (q <= 0.4) return;
    ellipse(g, x - 4, y - 25, 6, 3, SCENERY.moss);
    ellipse(g, x - 5, y - 26, 3, 1.4, SCENERY.mossHi);
  },

  prop({ x, y, out, broad, q, k }): Prop | null {
    if (broad > 0.53) {
      if (out <= 60 || k <= 0.6) return null;
      return {
        ...{ x, y, shadow: 0 },
        paint(g) {
          ellipse(g, x, y, 7, 5, C.lily[0]);
          ellipse(g, x - 1, y - 1, 5, 3.4, C.lily[1]);
          if (q > 0.5) dot(g, x + 1, y - 3, 2.6, C.lotus);
        },
      };
    }
    if (out < 44)
      return {
        ...{ x, y, shadow: 9 },
        paint(g) {
          if (k > 0.35) fern(g, x, y, 13 + q * 7, q, C.fern);
          else rock(g, x, y, 9 + q * 5, q, C.rock);
        },
      };
    if (k > 0.93)
      return {
        ...{ x, y, shadow: 20 },
        paint(g) {
          statue(g, x, y, 24);
        },
      };
    const color = C.trees[Math.floor(k * 3.2) % 3] ?? C.trees[0];
    return {
      ...{ x, y, shadow: 26 },
      paint(g) {
        tree(g, x, y, 25 + q * 15, q, color);
      },
    };
  },

  /** A few leaves on the wind. */
  air(g, { x0, y0, x1, y1 }, time) {
    for (let i = 0; i < 14; i++) {
      const q = hash(i, 3);
      g.save();
      g.translate(
        x0 + ((hash(i, 1) + time * 0.016) % 1) * (x1 - x0),
        y0 + ((hash(i, 2) + time * (0.02 + q * 0.02)) % 1) * (y1 - y0),
      );
      g.rotate(time * (q + 0.4) + i);
      ellipse(g, 0, 0, 5, 2.2, C.leaves[i % 2 ? 1 : 0]);
      g.restore();
    }
  },
};
