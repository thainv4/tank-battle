import { hasEarned, type AchievementId, type PlayerTotals } from "./achievements.ts";

/**
 * What can be changed about how a tank looks, and which achievement opens it (null = free). None
 * of it touches the game: size, speed and the hull colour, which tells the tanks apart, stay.
 */
export const LOOKS = {
  /** What the tank is drawn as; free for everybody, and chosen in the menu. */
  model: { plain: null, crab: null, cat: null, dino: null, elephant: null },
  pattern: {
    plain: null,
    stripes: "kills10",
    dots: "wins1",
    zigzag: "days3",
    camo: "kills50",
    star: "wins10",
    crown: "wins50",
  },
  track: { plain: null, paws: "matches20", hearts: "days7", stars: "kills200" },
  boom: { plain: null, confetti: "kills50", hearts: "days30", stars: "matches100" },
} as const satisfies Record<string, Record<string, AchievementId | null>>;

export type LookSlot = keyof typeof LOOKS;
/** Model, hull pattern, marks left by the tracks, and how the tanks one destroys blow up. */
export type Look = { [S in LookSlot]: keyof (typeof LOOKS)[S] };

export const LOOK_SLOTS = Object.keys(LOOKS) as LookSlot[];
export const PLAIN_LOOK: Look = { model: "plain", pattern: "plain", track: "plain", boom: "plain" };

/** Keep only known items; anything else falls back to the plain one. */
export function parseLook(raw: unknown): Look {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const known = LOOK_SLOTS.map((slot) => {
    const item = source[slot];
    return [slot, typeof item === "string" && Object.hasOwn(LOOKS[slot], item) ? item : "plain"];
  });
  return Object.fromEntries(known) as Look;
}

/** The achievement an item waits for; null when it is free. */
export function neededFor(slot: LookSlot, item: string): AchievementId | null {
  return (LOOKS[slot] as Record<string, AchievementId | null>)[item] ?? null;
}

export function mayWear(look: Look, totals: PlayerTotals): boolean {
  return LOOK_SLOTS.every((slot) => {
    const needs = neededFor(slot, look[slot]);
    return needs === null || hasEarned(needs, totals);
  });
}
