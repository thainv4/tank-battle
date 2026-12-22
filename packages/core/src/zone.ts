import { ARENA, ROUND } from "./data/arena.ts";
import { RULES, type ZoneRules } from "./data/rules.ts";
import { cellIndex, openNeighbours, openWall } from "./maze.ts";
import { pickOne, type RngHolder } from "./rng.ts";
import type { GameConfig, GameState, Maze } from "./types.ts";

const { cols, rows } = ARENA;

/** How the arena shrinks in a game; null = it does not. */
export function zoneOf(config: GameConfig): ZoneRules | null {
  // Waves would never end well on five cells.
  return config.mode === "survival" ? null : RULES[config.rules].zone;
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
    for (;;) {
      const reached = flood(maze, cells);
      if (reached.size === cells.length) break;
      const gaps = cells.flatMap((from) =>
        !reached.has(from)
          ? []
          : [from + 1, from + cols, from - 1, from - cols]
              .filter((to) => cells.includes(to) && !reached.has(to) && isNeighbour(from, to))
              .map((to) => [from, to] as const),
      );
      openWall(maze, ...pickOne(rng, gaps));
    }
  }
}

/** Cells among `cells` that can be reached from the first one without leaving them. */
function flood(maze: Maze, cells: readonly number[]): Set<number> {
  const seen = new Set(cells.slice(0, 1));
  for (const cell of seen)
    for (const next of openNeighbours(maze, cell)) if (cells.includes(next)) seen.add(next);
  return seen;
}

function isNeighbour(a: number, b: number): boolean {
  return Math.abs(a - b) === cols || Math.floor(a / cols) === Math.floor(b / cols);
}
