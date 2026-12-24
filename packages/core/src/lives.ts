import type { PowerupId } from "./data/powerups.ts";
import { RULES } from "./data/rules.ts";
import { SURVIVAL } from "./data/waves.ts";
import type { GameConfig, GameState, Tank } from "./types.ts";

/** Hits a tank can take. In survival it is one: there the player has the lives of the run. */
export function maxLives({ mode, rules }: GameConfig): number {
  return mode === "survival" ? 1 : RULES[rules].lives;
}

/** How far from its enemy a bot likes to stay, before `Ruleset.botKeep`. */
export function keepOf({ config }: GameState, t: Tank, usual: number): number {
  // Tuned for tanks with several lives, so survival keeps the usual distance.
  if (maxLives(config) <= 1) return usual;
  return RULES[config.rules].botKeepOf[t.botId ?? ""] ?? usual;
}

/** Whether a box is of any use to a tank; if not, it stays where it is for somebody else. */
export function canTake(state: GameState, t: Tank, id: PowerupId): boolean {
  if (id !== "heart") return true;
  const { survival } = state;
  if (survival) return t.botId === null && survival.lives < SURVIVAL.lives;
  return t.lives < maxLives(state.config);
}

/** Give back one life, to the tank or to the run. */
export function heal(state: GameState, t: Tank): void {
  if (state.survival) state.survival.lives++;
  else t.lives++;
}
