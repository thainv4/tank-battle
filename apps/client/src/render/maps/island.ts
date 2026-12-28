import { ISLAND as C } from "../../theme.ts";
import { box, dot, ellipse, polyline, type Ctx } from "../shapes.ts";
import { broadAt, hash, smooth, type Noise } from "./noise.ts";
import { boat, rock, tuft } from "./scenery.ts";
import { isCracked, pieces, rubble, seedOf, solid, TALL } from "./solids.ts";
import { mix, ramp, rgb, vary } from "./tones.ts";
import type { MapArt, Prop, View } from "./types.ts";
import { breeze } from "./weather.ts";

const FULL = Math.PI * 2;
const sand = ramp(C.sand);
const sea = ramp(C.sea);
const [worn, wet, foam, reef] = [rgb(C.worn), rgb(C.wet), rgb(C.foam), rgb(C.reef)];
/** Distance from the arena at which the sea begins, on average. */
const SHORE = 40;
/**
 * Points of the shore per stroke of foam. A line all around the arena in one stroke is slow on a
 * GPU, which has to work on everything in between as well.
 */
const STRETCH = 6;
/** How far out a point counts: the shore winds in and out by this. */
const seaward = (out: number, broad: number) => out + (broad - 0.5) * 60;

/** Coral rock that holds, and barrels that do not, on a beach with the sea all around. */
export const island: MapArt = {
  colors: C,
  light: { beams: 6, shine: 0.5 },
  weather: breeze(C.gust, C.glitter),
  spacing: { gap: 36, near: 22 },

  ground({ fine, broad, out, path }) {
    const beach = mix(sand(fine * 1.3 - 0.15), worn, path * 0.45);
    const far = seaward(out, broad);
    if (out <= 1 || far <= 26) return beach;
    if (far <= SHORE) return mix(beach, wet, smooth(26, SHORE, far));
    const water = sea(smooth(SHORE, 210, far) * 0.92 + (fine - 0.5) * 0.16);
    if (far < SHORE + 5) return mix(foam, water, smooth(SHORE + 1, SHORE + 5, far));
    return far > 70 ? mix(water, reef, smooth(0.6, 0.68, fine) * 0.4) : water;
  },

  detail(g, x, y, q, k) {
    if (k < 0.3) {
      g.save();
      g.translate(x, y);
      g.rotate(q * 6);
      for (let i = 0; i < 5; i++) {
        g.rotate(FULL / 5);
        ellipse(g, 3, 0, 3.2, 1.5, C.starfish);
      }
      dot(g, 0, 0, 2, C.starfishHi);
      g.restore();
    } else if (k < 0.5) {
      ellipse(g, x, y, 3.4, 2.8, C.shell);
      for (const side of [-2, 2]) polyline(g, [x, y + 2, x + side, y - 2], C.shellLine, 0.8);
    } else if (k < 0.72)
      polyline(g, [x - 9, y, x - 3, y - 2, x + 3, y, x + 9, y - 2], C.ripple, 1.6);
    else if (k < 0.85) tuft(g, x, y, C.weed, 6);
    else dot(g, x, y, 1.5 + q, C.grain);
  },

  steel(g, wall) {
    pieces(
      wall,
      3,
      ({ x, y, w, h }, _, q) => {
        const tall = TALL + q * 4;
        solid(g, { x: x - 0.8, y: y - 1, w: w + 1.6, h: h + 2 }, tall, vary(C.stone, q), 7);
        ellipse(g, x + w * 0.36, y - tall + h * 0.32, w * 0.2, h * 0.12, C.stoneHi);
        if (q <= 0.6 || !wall.flat) return;
        dot(g, x + w * 0.6, y + h - 4, 3.2, C.coral[0]);
        dot(g, x + w * 0.6 - 3, y + h - 6, 2, C.coral[1]);
      },
      2.4,
    );
  },

  brick(g, wall) {
    pieces(wall, 3, (at, i) => {
      if (isCracked(wall) && i === 1) rubble(g, at, C.chip, seedOf(wall));
      else barrel(g, at.x + at.w / 2, at.y + at.h / 2);
    });
  },

  /** A mooring post with a rope around it. */
  post(g, x, y) {
    const [r, tall] = [8, 24];
    ellipse(g, x, y + 1, r + 1.3, r * 0.8 + 1.3, C.barrelEdge);
    box(g, [x - r - 1.3, y - tall, r * 2 + 2.6, tall + 1, 1], C.barrelEdge);
    const wood = g.createLinearGradient(x - r, 0, x + r, 0);
    wood.addColorStop(0, C.pile[0]);
    wood.addColorStop(1, C.pile[1]);
    ellipse(g, x, y, r, r * 0.8, wood);
    g.fillRect(x - r, y - tall, r * 2, tall);
    for (const up of [5, 8, 11]) hoop(g, x, y - up, r + 0.8, C.rope, 2.4);
    ellipse(g, x, y - tall, r + 1, r * 0.8 + 1, C.barrelEdge);
    ellipse(g, x, y - tall, r, r * 0.8, C.pileTop);
    ellipse(g, x, y - tall, r * 0.55, r * 0.42, C.pileRing);
  },

  prop({ x, y, out, broad, q, k }): Prop | null {
    const far = seaward(out, broad);
    if (far < 34)
      return {
        ...{ x, y, shadow: 16 },
        paint(g) {
          if (k > 0.5) palm(g, x, y, 27 + q * 9, q);
          else if (k > 0.28) parasol(g, x, y, 14, q);
          else rock(g, x, y, 9 + q * 5, q, C.rock);
        },
      };
    if (far > 95 && k > 0.95)
      return {
        ...{ x, y, shadow: 0 },
        paint(g) {
          ellipse(g, x + 3, y + 5, 26, 12, C.boatShade);
          boat(g, x, y, 22, q, C.boats[Math.floor(q * 3)] ?? C.boats[0]);
        },
      };
    if (far <= 75 || k >= 0.12) return null;
    return {
      ...{ x, y, shadow: 0 },
      paint(g) {
        ellipse(g, x, y + 2, 15, 9, C.spray);
        rock(g, x, y, 10 + q * 4, q, C.seaRock);
      },
    };
  },

  /** Two lines of foam that come and go along the shore. */
  waves(g, view, time, noise) {
    g.strokeStyle = C.foam;
    g.lineWidth = 2.4;
    for (const [late, alpha] of [
      [0, 0.6],
      [1.6, 0.32],
    ] as const) {
      const from = SHORE + 7 + Math.sin(time * 0.9 + late) * 5 + late * 8;
      g.globalAlpha = alpha;
      const points = [...shoreline(view, noise, from)];
      for (let i = 0; i < points.length; i += STRETCH) {
        g.beginPath();
        // Up to where the next one begins; the last one ends where the first began.
        for (const [x, y] of [...points, ...points.slice(0, 1)].slice(i, i + STRETCH + 1))
          g.lineTo(x, y);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  },

  /** Gulls and their shadows. */
  air(g, { x0, y0, x1, y1 }, time) {
    for (let i = 0; i < 4; i++) {
      const x = x0 + (((hash(i, 1) + time * 0.022) % 1) * 1.2 - 0.1) * (x1 - x0);
      const y = y0 + hash(i, 2) * (y1 - y0) + Math.sin(time * 0.5 + i) * 20;
      const flap = Math.sin(time * 5 + i) * 4;
      polyline(g, [x + 14, y + 26, x + 26, y + 26], C.gullShade, 4);
      g.beginPath();
      g.moveTo(x - 14, y - flap);
      g.quadraticCurveTo(x - 6, y - 5, x, y);
      g.quadraticCurveTo(x + 6, y - 5, x + 14, y - flap);
      g.strokeStyle = C.gull;
      g.lineWidth = 3.4;
      g.stroke();
    }
  },
};

/** Points around the arena that all lie `far` out to sea. */
function* shoreline(
  { width, height }: View,
  noise: Noise,
  far: number,
): Generator<[number, number]> {
  const reach = (x: number, y: number, a: number): [number, number] => {
    let out = far;
    // Where the shore winds depends on where it is; it winds slowly, so this settles at once.
    for (let i = 0; i < 3; i++)
      out = far - seaward(0, broadAt(noise, x + Math.cos(a) * out, y + Math.sin(a) * out));
    return [x + Math.cos(a) * out, y + Math.sin(a) * out];
  };
  const corners = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ] as const;
  for (const [i, [x, y]] of corners.entries()) {
    const [nx, ny] = corners[(i + 1) % 4] ?? [0, 0];
    const out = ((i - 1) * Math.PI) / 2;
    const steps = 26;
    for (let s = 0; s < steps; s++)
      yield reach(x + ((nx - x) * s) / steps, y + ((ny - y) * s) / steps, out);
    for (let s = 0; s < 9; s++) yield reach(nx, ny, out + ((s / 9) * Math.PI) / 2);
  }
}

/** The front half of a ring around something round. */
function hoop(g: Ctx, x: number, y: number, r: number, color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.ellipse(x, y, r, r * 0.8, 0, 0.1, Math.PI - 0.1);
  g.stroke();
}

function barrel(g: Ctx, x: number, y: number): void {
  const [r, tall] = [9.6, 14];
  ellipse(g, x, y + 1, r + 1.2, r * 0.8 + 1.2, C.barrelEdge);
  box(g, [x - r - 1.2, y - tall, r * 2 + 2.4, tall + 1, 1], C.barrelEdge);
  const wood = g.createLinearGradient(x - r, 0, x + r, 0);
  wood.addColorStop(0, C.barrel[0]);
  wood.addColorStop(0.35, C.barrel[1]);
  wood.addColorStop(1, C.barrel[2]);
  ellipse(g, x, y, r, r * 0.8, wood);
  g.fillRect(x - r, y - tall, r * 2, tall);
  for (const up of [3, 9]) hoop(g, x, y - up, r, C.hoop, 2.2);
  ellipse(g, x, y - tall, r + 0.8, r * 0.8 + 0.8, C.hoop);
  ellipse(g, x, y - tall, r - 1, r * 0.8 - 1, C.lid);
  for (const dx of [-4, 0, 4])
    polyline(g, [x + dx, y - tall - 5, x + dx, y - tall + 5], C.lidLine, 0.9);
}

function palm(g: Ctx, x: number, y: number, s: number, q: number): void {
  const [tx, ty] = [x + (q - 0.5) * s * 0.9, y - s * 1.25];
  for (const [color, width, dx] of [
    [C.palmTrunk[0], 0.23, 0],
    [C.palmTrunk[1], 0.17, 0],
    [C.palmTrunk[2], 0.06, -0.04],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = s * width;
    g.beginPath();
    g.moveTo(x + dx * s, y);
    g.quadraticCurveTo(x + dx * s, y - s * 0.7, tx + dx * s, ty);
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * FULL + q * 5;
    const length = s * (0.86 + hash(i, Math.floor(q * 77)) * 0.24);
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [ex, ey] = [tx + dx * length, ty + dy * length * 0.72 + s * 0.2];
    const [mx, my] = [tx + dx * length * 0.55, ty + dy * length * 0.4 - s * 0.16];
    const leaf = (k: number, color: string) => {
      const [nx, ny] = [-dy * s * 0.17 * k, dx * s * 0.15 * k];
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(tx, ty);
      g.quadraticCurveTo(mx + nx, my + ny, ex, ey);
      g.quadraticCurveTo(mx - nx, my - ny, tx, ty);
      g.fill();
    };
    leaf(2.5, C.palmLeaf[0]);
    leaf(2, C.palmLeaf[ey < ty ? 1 : 2]);
    g.strokeStyle = C.palmLeaf[3];
    g.lineWidth = s * 0.03;
    g.beginPath();
    g.moveTo(tx, ty);
    g.quadraticCurveTo(mx, my, ex, ey);
    g.stroke();
  }
  for (const [dx, dy] of [
    [-0.09, 0.06],
    [0.09, 0.09],
    [0, 0.14],
  ] as const) {
    dot(g, tx + dx * s, ty + dy * s, s * 0.1, C.coconut[0]);
    dot(g, tx + dx * s - 1, ty + dy * s - 1, s * 0.065, C.coconut[1]);
  }
}

function parasol(g: Ctx, x: number, y: number, s: number, q: number): void {
  const top = y - s * 0.6;
  ellipse(g, x, top, s + 1.5, s * 0.86 + 1.5, C.parasolEdge);
  for (let i = 0; i < 10; i++) {
    g.beginPath();
    g.moveTo(x, top - s * 0.12);
    g.ellipse(x, top, s, s * 0.86, 0, (i / 10) * FULL + q, ((i + 1) / 10) * FULL + q);
    g.fillStyle = C.parasol[i % 2 ? 0 : q > 0.5 ? 1 : 2];
    g.fill();
  }
  dot(g, x, top - s * 0.12, s * 0.12, C.parasolEdge);
}
