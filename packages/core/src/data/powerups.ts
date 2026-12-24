import type { ControlMode } from "../types.ts";

/** Every effect with a clock on a tank. The order is part of the network protocol. */
export const BUFF_IDS = [
  "shield",
  "rapid",
  "speed",
  "scatter",
  "reverse",
  "spinner",
  "locked",
  "safe",
] as const;
export type BuffId = (typeof BUFF_IDS)[number];
/** Seconds left per effect. */
export type Buffs = Record<BuffId, number>;
export const noBuffs = (): Buffs => Object.fromEntries(BUFF_IDS.map((id) => [id, 0])) as Buffs;

export type ItemId = "mine" | "missile" | "lock";
/**
 * Effects that come straight out of a box; a gun is `locked` by using an item, and a tank that lost
 * a life is `safe` for a moment.
 */
type BoxBuffId = Exclude<BuffId, "locked" | "safe">;
export type PowerupId = BoxBuffId | ItemId | "heart";

interface PowerupBase {
  readonly label: string;
  readonly color: string;
  readonly spawnWeight: number;
  /** Only appears with these controls; missing = with all. */
  readonly controls?: readonly ControlMode[];
}
export interface BuffDef extends PowerupBase {
  readonly id: BoxBuffId;
  readonly kind: "buff";
  readonly duration: number;
  /** Who gets the effect; missing = whoever took the box. */
  readonly on?: "foes";
}
export interface ItemDef extends PowerupBase {
  readonly id: ItemId;
  readonly kind: "item";
  readonly count: number;
}
/** Gives back one life; only for tanks that miss one, see `canTake`. */
export interface HealDef extends PowerupBase {
  readonly id: "heart";
  readonly kind: "heal";
}
export type PowerupDef = BuffDef | ItemDef | HealDef;

const SPINNING: readonly ControlMode[] = ["spin", "spinrev"];

/**
 * Every power-up. Order matters: it is the order used by the weighted spawn roll and part of the
 * network protocol. Which ones appear is up to the rules.
 */
export const POWERUPS: readonly PowerupDef[] = [
  { id: "shield", kind: "buff", label: "Khiên", color: "#38a8ff", duration: 8, spawnWeight: 1 },
  { id: "rapid", kind: "buff", label: "Bắn nhanh", color: "#ffb800", duration: 7, spawnWeight: 1 },
  { id: "speed", kind: "buff", label: "Tăng tốc", color: "#22c98b", duration: 7, spawnWeight: 1 },
  { id: "mine", kind: "item", label: "Mìn x2", color: "#7b86a3", count: 2, spawnWeight: 1 },
  { id: "missile", kind: "item", label: "Tên lửa", color: "#ff6a4d", count: 1, spawnWeight: 1 },
  {
    id: "scatter",
    kind: "buff",
    label: "Đạn chùm",
    color: "#ff8a1f",
    duration: 6,
    spawnWeight: 1.6,
  },
  {
    ...{ id: "reverse", kind: "buff", label: "Đảo chiều", color: "#e0489b", spawnWeight: 1 },
    ...{ duration: 5, on: "foes", controls: SPINNING },
  },
  {
    ...{ id: "spinner", kind: "buff", label: "Con quay", color: "#8a5cf0", spawnWeight: 1 },
    ...{ duration: 6, controls: SPINNING },
  },
  {
    ...{ id: "lock", kind: "item", label: "Khoá nòng ×2", color: "#12a5ad", spawnWeight: 0.6 },
    ...{ count: 2, controls: SPINNING },
  },
  { id: "heart", kind: "heal", label: "Thêm mạng", color: "#ff4f7b", spawnWeight: 1 },
];

/** Seconds during which a tank that just lost a life cannot lose another. */
export const HIT_GRACE = 1;
/** `scatter`: every shot is a fan of this many bullets, this far apart in rad. */
export const SCATTER = { bullets: 3, angle: 0.2 } as const;
/** `spinner`: factor on the constant rotation. */
export const SPINNER_BOOST = 2;
/** `lock`: seconds without any rotation after pressing the button. */
export const LOCK_TIME = 2;

/** Speed multiplier while the `speed` buff is active. */
export const SPEED_BOOST = 1.45;

/** How often and where boxes appear is up to the rules, see data/rules.ts. */
export const PICKUP = {
  maxAge: 25,
  /** Extra reach beyond the tank radius. */
  reach: 10,
} as const;

/** Look up a power-up definition. */
export function powerup(id: PowerupId): PowerupDef {
  const def = POWERUPS.find((p) => p.id === id);
  if (!def) throw new Error(`Unknown power-up: ${id}`);
  return def;
}
