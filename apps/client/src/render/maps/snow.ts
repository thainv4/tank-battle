import { SNOW as C } from "../../theme.ts";
import { box, dot, ellipse, polyline, type Ctx } from "../shapes.ts";
import { hash, smooth } from "./noise.ts";
import { rock, tuft } from "./scenery.ts";
import { isCracked, pieces, rubble, seedOf, solid, TALL, type Footprint } from "./solids.ts";
import { mix, ramp, rgb, vary } from "./tones.ts";
import type { MapArt, Prop } from "./types.ts";
import { snowfall } from "./weather.ts";

const powder = ramp(C.snow);
const ice = ramp(C.ice);
const [worn, white] = [rgb(C.worn), rgb(C.white)];

/** Snowy stone that holds, and blocks of ice that do not, in a village among pines. */
export const snow: MapArt = {
  colors: C,
  light: { beams: 6, shine: 0.22 },
  weather: snowfall(C.white),
  spacing: { gap: 33, near: 26 },

  ground({ fine, broad, out, path }) {
    const field = mix(powder(fine * 1.4 - 0.15), worn, path * 0.6);
    if (out <= 6) return field;
    const frozen = smooth(0.54, 0.58, broad) * smooth(30, 56, out + (fine - 0.5) * 60);
    if (!frozen) return field;
    const shore = mix(field, white, Math.min(1, frozen * 4));
    return mix(shore, ice(fine * 1.5 - 0.3), smooth(0.35, 0.8, frozen));
  },

  detail(g, x, y, q, k) {
    if (k < 0.35) {
      ellipse(g, x, y, 11, 4, C.drift);
      ellipse(g, x - 1, y - 2, 10, 4, C.white);
    } else if (k < 0.55) tuft(g, x, y, C.weed, 6);
    else if (k < 0.66) {
      ellipse(g, x, y + 1, 5, 4, C.pebble);
      ellipse(g, x, y - 1, 5, 3, C.white);
    } else if (k < 0.72) {
      tuft(g, x, y, C.bush);
      for (const dx of [-3, 0, 3]) dot(g, x + dx, y - 5 - Math.abs(dx) / 3, 1.5, C.berry);
    } else dot(g, x, y, 1 + q * 0.4, C.hollow);
  },

  steel(g, wall) {
    pieces(wall, 3, (at, i, q) => {
      const { x, y, w, h } = at;
      const tall = TALL + q * 2;
      const top = y - tall;
      solid(g, at, tall, vary(C.stone, q));
      box(g, [x - 1, top - 3.5, w + 2, h + 2.5, 6], C.capShade);
      box(g, [x - 1, top - 4.5, w + 2, h + 1, 6], C.white);
      if (!wall.flat) return;
      // Snow that hangs over the front.
      for (const [j, dx] of [0.25, 0.7].entries())
        box(g, [x + w * dx - 2.5, top + h - 6, 5, 6 + 4 * hash(i, wall.col, j), 2.5], C.white);
    });
  },

  brick(g, wall) {
    pieces(wall, 3, (at, i) => {
      if (isCracked(wall) && i === 1) rubble(g, at, C.chip, seedOf(wall));
      else iceBlock(g, at, isCracked(wall));
    });
  },

  post(g, x, y, q) {
    solid(g, { x: x - 9, y: y - 9, w: 18, h: 18 }, 18, C.post, 4);
    ellipse(g, x, y - 18, 12.5, 9.5, C.postCap);
    ellipse(g, x, y - 20.5, 12, 9, C.white);
    if (q <= 0.72) return;
    // A small snowman on top.
    for (const [r, up] of [
      [8, 22],
      [5.5, 30],
    ] as const) {
      dot(g, x, y - up, r + 0.8, C.snowman);
      dot(g, x - 0.6, y - up - 0.8, r, C.white);
    }
    for (const dx of [-2, 2]) dot(g, x + dx, y - 31, 0.9, C.coal);
    fillShape(g, [x - 1, y - 29, x + 6, y - 28, x - 1, y - 27.5], C.carrot);
  },

  prop({ x, y, out, broad, q, k }): Prop | null {
    if (broad > 0.51 && out > 28) return null;
    if (out > 54 && k > 0.9)
      return {
        ...{ x, y, shadow: 36, wide: 34 },
        paint(g) {
          cabin(g, x, y, 33);
        },
      };
    if (out < 36 && k > 0.6)
      return {
        ...{ x, y, shadow: 9 },
        paint(g) {
          rock(g, x, y, 9 + q * 4, q, C.rock, C.rockCap);
        },
      };
    return {
      ...{ x, y, shadow: 18 },
      paint(g) {
        pine(g, x, y, 20 + q * 14);
      },
    };
  },

  /** Falling snow. */
  air(g, { x0, y0, x1, y1 }, time) {
    for (let i = 0; i < 46; i++) {
      const side = hash(i, 1) + Math.sin(time * 0.5 + i) * 0.012 + time * 0.012 + 1;
      const down = hash(i, 2) + time * (0.03 + hash(i, 3) * 0.05);
      const [x, y] = [x0 + (side % 1) * (x1 - x0), y0 + (down % 1) * (y1 - y0)];
      dot(g, x, y, 1.2 + hash(i, 4) * 2, C.flake);
    }
  },
};

function fillShape(g: Ctx, points: readonly number[], color: string): void {
  g.beginPath();
  for (let i = 0; i + 1 < points.length; i += 2) g.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function iceBlock(g: Ctx, { x, y, w, h }: Footprint, cracked: boolean): void {
  const top = y - TALL;
  box(g, [x - 1, top - 1, w + 2, h + TALL + 2, 4], C.blockEdge);
  const front = g.createLinearGradient(0, top + h, 0, y + h);
  front.addColorStop(0, C.block[0]);
  front.addColorStop(1, C.block[1]);
  box(g, [x, top, w, h + TALL, 3], front);
  const lid = g.createLinearGradient(x, top, x + w, top + h);
  lid.addColorStop(0, C.blockTop[0]);
  lid.addColorStop(0.5, C.blockTop[1]);
  lid.addColorStop(1, C.blockTop[2]);
  box(g, [x, top, w, h, 3], lid);
  // Reflections.
  g.save();
  g.beginPath();
  g.rect(x, top, w, h + TALL);
  g.clip();
  g.globalAlpha = 0.75;
  polyline(g, [x + w * 0.2, top + h, x + w * 0.65, top], C.white, 3);
  polyline(g, [x + w * 0.5, top + h, x + w * 0.85, top + 2], C.white, 1.2);
  g.restore();
  if (!cracked) return;
  const crack = [x + w * 0.2, top + 2, x + w * 0.5, top + h * 0.5, x + w * 0.35, top + h];
  polyline(g, [...crack, x + w * 0.6, y + h - 3], C.blockEdge, 1.3);
}

function pine(g: Ctx, x: number, y: number, s: number): void {
  box(g, [x - s * 0.09, y - s * 0.2, s * 0.18, s * 0.3, 2], C.pineTrunk);
  for (let i = 0; i < 4; i++) {
    const w = s * (0.72 - i * 0.15);
    const base = y - s * 0.12 - i * s * 0.4;
    const top = base - s * 0.72;
    const tier = (grow: number, color: string) => {
      g.beginPath();
      g.moveTo(x, top - grow);
      for (let j = 0; j <= 6; j++) {
        const at = x + w * (1 - j / 3);
        const dip = j % 2;
        g.quadraticCurveTo(
          ...([at + w * 0.12, base + grow + 1 + (dip ? 0 : 3)] as const),
          ...([at, base + grow - dip * s * 0.09] as const),
        );
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
    };
    tier(1.5, C.pine[0]);
    tier(0, C.pine[1]);
    // The side towards the light.
    g.save();
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x - w * 1.05, base + 4);
    g.lineTo(x - w * 0.05, base - s * 0.08);
    g.closePath();
    g.clip();
    tier(0, C.pine[2]);
    g.restore();
    g.beginPath();
    g.moveTo(x, top - 1);
    g.quadraticCurveTo(x - w * 0.42, top + s * 0.34, x - w * 0.78, base - s * 0.1);
    g.quadraticCurveTo(x - w * 0.36, base - s * 0.26, x - w * 0.2, base - s * 0.13);
    g.quadraticCurveTo(x + w * 0.05, base - s * 0.36, x + w * 0.36, base - s * 0.2);
    g.quadraticCurveTo(x + w * 0.24, top + s * 0.24, x, top - 1);
    g.fillStyle = C.pineSnow;
    g.fill();
  }
}

function cabin(g: Ctx, x: number, y: number, s: number): void {
  const [w, h] = [s * 1.7, s * 0.62];
  box(g, [x - w / 2, y - h, w, h, 2], C.cabin);
  for (let i = 0; i < 4; i++)
    box(
      g,
      [x - w / 2 + 1.5, y - h + 1 + (i * h) / 4, w - 3, h / 4 - 1.4, 2],
      C.logs[i % 2 ? 1 : 0],
    );
  box(g, [x - s * 0.16, y - h * 0.8, s * 0.32, h * 0.8, 2], C.door);
  for (const side of [-0.52, 0.52]) {
    const at = x + side * s;
    box(g, [at - s * 0.17, y - h * 0.78, s * 0.34, h * 0.46, 2], C.cabin);
    box(g, [at - s * 0.13, y - h * 0.72, s * 0.26, h * 0.34, 1], C.window);
    polyline(g, [at, y - h * 0.72, at, y - h * 0.38], C.windowBar, 1.6);
  }
  box(g, [x + w * 0.2, y - h - s * 1.02, s * 0.28, s * 0.5, 1], C.chimney);
  box(g, [x + w * 0.2 - 2, y - h - s * 1.08, s * 0.28 + 4, s * 0.12, 3], C.white);
  const ridge = y - h - s * 0.82;
  const eaves = [x - w * 0.6, y - h * 0.86, x - w * 0.42, ridge, x + w * 0.42, ridge];
  fillShape(g, [...eaves, x + w * 0.6, y - h * 0.86], C.eaves);
  const roof = g.createLinearGradient(0, y - h - s * 0.9, 0, y - h);
  roof.addColorStop(0, C.roof[0]);
  roof.addColorStop(1, C.roof[1]);
  g.beginPath();
  g.moveTo(x - w * 0.6, y - h * 1.02);
  g.lineTo(x - w * 0.42, ridge - s * 0.04);
  g.lineTo(x + w * 0.42, ridge - s * 0.04);
  g.lineTo(x + w * 0.6, y - h * 1.02);
  for (let i = 0; i < 6; i++) {
    const at = x + w * (0.6 - i * 0.2);
    g.quadraticCurveTo(at - w * 0.1, y - h * (i % 2 ? 0.7 : 0.86), at - w * 0.2, y - h * 1.02);
  }
  g.fillStyle = roof;
  g.fill();
}
