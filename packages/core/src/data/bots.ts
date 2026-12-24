import type { Difficulty, Tank } from "../types.ts";

/** What makes one bot play differently from another. */
export interface Personality {
  /** Aim error, rad. */
  readonly err: number;
  /** Preferred distance to the enemy, px. */
  readonly keep: number;
  /** Range at which bullets are dodged, px. */
  readonly dodge: number;
  /** Chance per decision to drop a mine when an enemy is near. */
  readonly mine: number;
  /** Fire cooldown multiplier. */
  readonly cd: number;
  /** Speed multiplier. */
  readonly spd: number;
}
export interface BotDef {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly tag: string;
  readonly personality: Personality;
}

export const BOTS: readonly BotDef[] = [
  {
    id: "claude",
    name: "Cáo Lửa",
    color: "#ff8a3c",
    tag: "Cân bằng",
    personality: { err: 0.05, keep: 170, dodge: 95, mine: 0.15, cd: 1, spd: 1 },
  },
  {
    id: "gemini",
    name: "Sói Xanh",
    color: "#3f8cff",
    tag: "Thợ săn: áp sát liên tục",
    personality: { err: 0.07, keep: 90, dodge: 85, mine: 0.1, cd: 1, spd: 1.1 },
  },
  {
    id: "gpt",
    name: "Đại Bàng",
    color: "#4a5169",
    tag: "Bắn tỉa: giữ khoảng cách, ngắm chuẩn",
    personality: { err: 0.025, keep: 300, dodge: 100, mine: 0.05, cd: 1.25, spd: 0.95 },
  },
  {
    id: "deepseek",
    name: "Nhện Độc",
    color: "#12c2c9",
    tag: "Gài mìn",
    personality: { err: 0.06, keep: 200, dodge: 90, mine: 0.6, cd: 1, spd: 1 },
  },
  {
    id: "doubao",
    name: "Trâu Điên",
    color: "#ff4d5e",
    tag: "Cuồng nộ: bắn dày nhưng lệch",
    personality: { err: 0.12, keep: 120, dodge: 70, mine: 0.1, cd: 0.65, spd: 1.05 },
  },
  {
    id: "qwen",
    name: "Bóng Ma",
    color: "#a65cf0",
    tag: "Né đạn cực tốt",
    personality: { err: 0.07, keep: 220, dodge: 130, mine: 0.2, cd: 1, spd: 1 },
  },
];

/** Personality of a tank's bot; undefined for humans. */
export function personalityOf(tank: Tank): Personality | undefined {
  return BOTS.find((b) => b.id === tank.botId)?.personality;
}

/** Multipliers per difficulty; `think` is the delay between decisions, in seconds. */
export const DIFFICULTY: Record<Difficulty, { err: number; dodge: number; think: number }> = {
  easy: { err: 1.8, dodge: 0.7, think: 0.2 },
  normal: { err: 1, dodge: 1, think: 0.12 },
  hard: { err: 0.55, dodge: 1.2, think: 0.08 },
};

/** How bots go about the flags, distances in px. */
export const CTF_BOT = {
  /** The defender stays this close to its base. */
  guard: 130,
  /** Shoot in passing at what is this close to the way ahead, rad. */
  passing: 0.2,
} as const;

/** Behaviour thresholds shared by every bot. */
export const BOT_TUNING = {
  mineIgnoreAge: 0.4,
  mineAvoidDist: 36,
  ownBulletIgnoreAge: 0.6,
  /** Cosine of the angle within which a bullet counts as incoming. */
  bulletThreatCos: 0.7,
  dodgeFlipChance: 0.1,
  /** How far ahead, in px, a bot checks that it does not run off the safe ground. */
  lookAhead: 50,
  /** An enemy this close behind nothing but brick is shot at through the wall, px. */
  breachDist: 300,
  missileFleeDist: 130,
  mineDropDist: 230,
  fireTolerance: 0.12,
  aimTolerance: 0.1,
  aimErrFactor: 0.6,
  missileMinDist: 120,
  missileAngle: 0.35,
  /** Stop the rotation when the target is this close to the line of fire. */
  lockAngle: 0.14,
  /** Spin controls: start / keep driving while the heading error is below these. */
  startDriveAngle: 0.2,
  keepDriveAngle: 0.45,
  stuckCheckEvery: 0.6,
  stuckDist: 10,
  wanderTime: 0.7,
  /** Upper bound for a random heading, rad (the prototype's rounded 2π). */
  randomTurn: 6.283,
  firstThinkSpread: 0.2,
  seekerChance: 0.7,
} as const;
