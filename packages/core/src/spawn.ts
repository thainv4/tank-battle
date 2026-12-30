import { BOT_TUNING, BOTS } from "./data/bots.ts";
import { PLAYER_COLORS } from "./data/players.ts";
import { noBuffs } from "./data/powerups.ts";
import { distance } from "./math.ts";
import { cellCenter, lineOfSight } from "./maze.ts";
import { nextRandom, type RngHolder } from "./rng.ts";
import type { HumanSpec, Tank, Wall } from "./types.ts";

/** How much closer together the tanks are allowed with every try, in px. */
const GAP_STEP = 20;

/**
 * The cells in which `count` tanks start, at least `gap` px from each other and, where the walls
 * allow it, out of each other's sight. `cells` is shuffled by the caller: the first of the equally
 * good ones wins. When the tanks do not all fit, the gap shrinks; 0 takes the cells as they come.
 */
export function startCells(
  cells: readonly number[],
  walls: readonly Wall[],
  count: number,
  gap: number,
): number[] {
  if (count > cells.length) throw new Error("createGame: more tanks than cells");
  for (let least = gap; least > 0; least -= GAP_STEP) {
    const chosen: number[] = [];
    // `watched`: how many of the chosen cells can see this one.
    let free = cells.map((cell) => ({ cell, at: cellCenter(cell), watched: 0 }));
    while (chosen.length < count) {
      const [first, ...rest] = free;
      if (!first) break;
      const next = rest.reduce((best, c) => (c.watched < best.watched ? c : best), first);
      chosen.push(next.cell);
      free = free.filter((c) => distance(c.at, next.at) >= least);
      for (const c of free) if (lineOfSight(walls, next.at, c.at)) c.watched++;
    }
    if (chosen.length === count) return chosen;
  }
  return cells.slice(0, count);
}

/**
 * The colour of every bot of the roster, by its id: its own, or a free one when a person has that.
 * Depends on nothing but the people, so a bot looks the same in every round.
 */
export function botColors(humans: readonly HumanSpec[]): Record<string, string> {
  const taken = new Set(humans.map((h) => h.color));
  const spare = PLAYER_COLORS.filter((c) => !taken.has(c));
  return Object.fromEntries(
    BOTS.map(({ id, color }) => [id, taken.has(color) ? (spare.shift() ?? color) : color]),
  );
}

/** A fresh tank at a point, facing anywhere. */
export function createTank(
  rng: RngHolder,
  spec: HumanSpec,
  team: string,
  botId: string | null,
  { x, y }: { x: number; y: number },
  lives: number,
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
    lives,
    ghost: false,
    cooldown: 0,
    kills: 0,
    spin,
    moving: false,
    item: null,
    itemHeld: false,
    aiming: false,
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
