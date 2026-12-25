/** A number from 0 to 1 that depends on the three integers only. */
export function hash(a: number, b: number, c = 0): number {
  let h =
    Math.imul(a + 71, 374761393) ^ Math.imul(b + 13, 668265263) ^ Math.imul(c + 7, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 0 up to `a`, 1 from `b` on, and a soft S between them. */
export function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const SIZE = 256;
const MASK = SIZE - 1;

export interface Noise {
  /** Hills and valleys about one unit wide, from 0 to 1. */
  soft(x: number, y: number): number;
  /** The same with ever smaller hills on top. */
  rough(x: number, y: number): number;
}

/** The same seed gives the same noise, so a round looks the same whenever it is painted. */
export function createNoise(seed: number): Noise {
  const lattice = Float32Array.from({ length: SIZE * SIZE }, (_, i) =>
    hash(i & MASK, i >> 8, seed),
  );
  const at = (i: number) => lattice[i] ?? 0;
  const soft = (x: number, y: number) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [x - x0, y - y0];
    const u = a * a * (3 - 2 * a);
    const v = b * b * (3 - 2 * b);
    const [left, right] = [x0 & MASK, (x0 + 1) & MASK];
    const [top, bottom] = [(y0 & MASK) << 8, ((y0 + 1) & MASK) << 8];
    return (
      (at(left | top) * (1 - u) + at(right | top) * u) * (1 - v) +
      (at(left | bottom) * (1 - u) + at(right | bottom) * u) * v
    );
  };
  const rough = (x: number, y: number) =>
    soft(x, y) * 0.5 +
    soft(x * 2.1 + 9, y * 2.1) * 0.27 +
    soft(x * 4.3, y * 4.3 + 5) * 0.15 +
    soft(x * 9, y * 9) * 0.08;
  return { soft, rough };
}

/** Large patches of the ground: lakes, shores and cliffs follow them. */
export const broadAt = (noise: Noise, x: number, y: number): number =>
  noise.rough(x / 170 + 40, y / 170 + 40);
