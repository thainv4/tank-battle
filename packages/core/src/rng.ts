/** Anything that carries the serialisable RNG state (a 32-bit integer). */
export interface RngHolder {
  rng: number;
}

/** Advance the mulberry32 generator stored in `s.rng` and return a float in [0, 1). */
export function nextRandom(s: RngHolder): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Random integer in [0, n). */
export function randomInt(s: RngHolder, n: number): number {
  return Math.floor(nextRandom(s) * n);
}

/** Random element of a non-empty array. */
export function pickOne<T>(s: RngHolder, items: readonly T[]): T {
  const item = items[randomInt(s, items.length)];
  if (item === undefined) throw new Error("pickOne: empty array");
  return item;
}

/** In-place Fisher–Yates shuffle. */
export function shuffle<T>(s: RngHolder, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(s, i + 1);
    const a = items[i] as T;
    items[i] = items[j] as T;
    items[j] = a;
  }
  return items;
}
