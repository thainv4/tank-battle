import { ARENA, ROUND } from "./data/arena.ts";
import { RULES, type ZoneRules } from "./data/rules.ts";
import { cellIndex, connectCells } from "./maze.ts";
import type { RngHolder } from "./rng.ts";
import type { GameConfig, GameState, Maze } from "./types.ts";

const { cols, rows } = ARENA;

/** How the arena shrinks in a game; null = it does not. */
export function zoneOf(config: GameConfig): ZoneRules | null {
  // Waves would never end well on five cells, and the bases are at the border.
  return config.mode === "survival" || config.mode === "ctf" ? null : RULES[config.rules].zone;
}

/** Rings are counted from the border, which is ring 0. */
export function ringOf(cell: number): number {
  const c = cell % cols;
  const r = Math.floor(cell / cols);
  return Math.min(c, r, cols - 1 - c, rows - 1 - r);
}

/** Number of rings that are gone at `time`. */
export function closedRings(zone: ZoneRules | null, time: number): number {
  return zone?.closes.filter((at) => at <= time).length ?? 0;
}

/** Like `closedRings`, with the ring that is about to go: cells below this are no place to be. */
export function unsafeRings(zone: ZoneRules | null, time: number): number {
  return zone ? closedRings(zone, time + zone.warning) : 0;
}

/**
 * The time that counts for the zone: once the round is decided the ground holds, so that nobody
 * loses it after having won.
 */
export function zoneTime({ time, endAt }: Pick<GameState, "time" | "endAt">): number {
  return endAt === null ? time : Math.min(time, endAt - ROUND.endDelay);
}

/** Whether a point lies on one of the outer `rings` rings. */
export function isOutside(p: { x: number; y: number }, rings: number): boolean {
  return rings > 0 && ringOf(cellIndex(p)) < rings;
}

/**
 * Knock down walls until what is left of the arena after each closing ring is connected in
 * itself: nobody may be cut off by ground that has gone.
 */
export function connectRings(rng: RngHolder, maze: Maze, zone: ZoneRules): void {
  // From the inside out, as the walls opened for the inner part help the outer ones as well.
  for (let ring = zone.closes.length; ring > 0; ring--) {
    const cells = Array.from({ length: cols * rows }, (_, i) => i).filter((c) => ringOf(c) >= ring);
    connectCells(rng, maze, cells);
  }
}
