import type { Difficulty } from "../types.ts";

/** One wave of bots in survival. */
export interface Wave {
  /** Ids from data/bots.ts; the same one may come several times. */
  readonly bots: readonly string[];
  readonly difficulty: Difficulty;
  /** Least seconds these bots take between two shots; see `Ruleset.botPause`. */
  readonly pause: number;
}

const WAVES: readonly Wave[] = [
  { difficulty: "easy", pause: 5, bots: ["doubao"] },
  { difficulty: "easy", pause: 3, bots: ["gemini"] },
  { difficulty: "easy", pause: 5, bots: ["claude", "qwen"] },
  { difficulty: "normal", pause: 3.5, bots: ["gemini", "doubao"] },
  { difficulty: "normal", pause: 2.5, bots: ["gpt", "claude"] },
  { difficulty: "normal", pause: 3, bots: ["deepseek", "doubao", "qwen"] },
  { difficulty: "normal", pause: 1.5, bots: ["gpt", "gemini", "claude"] },
  { difficulty: "hard", pause: 1, bots: ["gpt", "gpt", "qwen"] },
  { difficulty: "hard", pause: 0.5, bots: ["gemini", "gemini", "gemini", "claude"] },
  { difficulty: "hard", pause: 0, bots: ["gpt", "claude", "doubao", "deepseek", "qwen"] },
];
/** Who joins, one more every second wave, once the table has run out. */
const REINFORCEMENTS = ["gemini", "gpt", "doubao"] as const;

export const SURVIVAL = {
  lives: 3,
  /** Seconds between announcing a tank and its arrival, and between two tanks of a wave. */
  warning: 2,
  stagger: 0.7,
  /** Bots land at least this far from the player, px; closer than `clearance` they look again. */
  distance: 320,
  clearance: 160,
  /** Seconds until the player is back, and how long the shield then lasts. */
  respawn: 1.5,
  shield: 3,
} as const;

/** Wave number `n`, counted from 1. There is always another one. */
export function waveAt(n: number): Wave {
  const wave = WAVES[Math.min(n, WAVES.length) - 1] as Wave;
  const more = Math.min(REINFORCEMENTS.length, Math.floor(Math.max(0, n - WAVES.length) / 2));
  return { ...wave, bots: [...wave.bots, ...REINFORCEMENTS.slice(0, more)] };
}
