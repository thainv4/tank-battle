import { BOT_TUNING } from "./data/bots.ts";
import { noBuffs } from "./data/powerups.ts";
import { nextRandom, type RngHolder } from "./rng.ts";
import type { HumanSpec, Tank } from "./types.ts";

/** A fresh tank at a point, facing anywhere. */
export function createTank(
  rng: RngHolder,
  spec: HumanSpec,
  team: string,
  botId: string | null,
  { x, y }: { x: number; y: number },
): Tank {
  // The order of the random draws below is part of the replay format.
  const a = nextRandom(rng) * Math.PI * 2;
  const spin = nextRandom(rng) < 0.5 ? 1 : -1;
  const think = nextRandom(rng) * BOT_TUNING.firstThinkSpread;
  const side = nextRandom(rng) < 0.5 ? 1 : -1;
  const seeker = nextRandom(rng) < BOT_TUNING.seekerChance;
  return {
    id: spec.id,
    name: spec.name,
    color: spec.color,
    side: team,
    botId,
    x,
    y,
    a,
    alive: true,
    ghost: false,
    cooldown: 0,
    kills: 0,
    spin,
    moving: false,
    item: null,
    itemHeld: false,
    buffs: noBuffs(),
    memory: {
      think,
      side,
      lastX: 0,
      lastY: 0,
      check: 0,
      wander: 0,
      wanderAngle: 0,
      seeker,
      angle: null,
      thrust: false,
      fire: false,
      aim: false,
      aimTolerance: BOT_TUNING.aimTolerance,
    },
  };
}
