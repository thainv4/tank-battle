import { describe, expect, test } from "vitest";
import { withBots } from "./bot.ts";
import { ARENA, DT } from "./data/arena.ts";
import { RULES } from "./data/rules.ts";
import { buildWalls, cellCenter, openNeighbours } from "./maze.ts";
import { createGame, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState } from "./types.ts";
import { closedRings, isOutside, ringOf, unsafeRings, zoneTime } from "./zone.ts";

const zone = RULES.arcade.zone;
if (!zone) throw new Error("arcade has a zone");
const [first = 0, second = 0] = zone.closes;
const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  ...{ rules: "arcade", control: "spin", map: "maze", difficulty: "normal", items: false, bots: 0 },
  humans: ["a", "b", "c"].map((id) => ({ id, name: id, color: "red" })),
  ...over,
});
const cell = (c: number, r: number) => cellCenter(r * ARENA.cols + c);
function runTo(s: GameState, time: number): GameEvent[] {
  const out: GameEvent[] = [];
  while (s.time < time && s.phase === "play") out.push(...step(s));
  return out;
}

test("rings are counted from the border and close on time, with a warning", () => {
  expect([ringOf(0), ringOf(ARENA.cols + 1), ringOf(3 * ARENA.cols + 5)]).toEqual([0, 1, 3]);
  expect([closedRings(zone, first - 0.1), closedRings(zone, first)]).toEqual([0, 1]);
  expect(unsafeRings(zone, first - zone.warning)).toBe(1);
  expect([closedRings(null, 1e9), unsafeRings(null, 1e9)]).toEqual([0, 0]);
});

test("whatever is left of the arena is connected, on 1000 mazes", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const { maze } = createGame(config(), seed);
    expect(maze.walls).toEqual(buildWalls(maze.hw, maze.vw));
    for (let ring = 0; ring <= zone.closes.length; ring++) {
      const cells = Array.from({ length: ARENA.cols * ARENA.rows }, (_, i) => i).filter(
        (c) => ringOf(c) >= ring,
      );
      const seen = new Set(cells.slice(0, 1));
      for (const c of seen)
        for (const n of openNeighbours(maze, c)) if (ringOf(n) >= ring) seen.add(n);
      expect(seen.size, `seed ${seed}, ring ${ring}`).toBe(cells.length);
    }
  }
});

describe("closing", () => {
  test("takes the tanks and boxes on the ring, shield or not; nobody scores", () => {
    const s = createGame(config(), 1);
    const [a, b, c] = s.tanks;
    if (!a || !b || !c) throw new Error("three tanks expected");
    Object.assign(a, cell(0, 3));
    Object.assign(b, cell(5, 3));
    Object.assign(c, cell(6, 2));
    a.buffs.shield = 99;
    s.pickups.push({ id: 99, ...cell(0, 0), type: "mine", age: 0, taken: false });
    s.mines.push({ id: 98, ...cell(10, 6), owner: "b", age: 0, dead: false });
    const events = runTo(s, first + 0.1);
    expect(events).toEqual([
      { type: "zoneWarning", ring: 1 },
      { type: "zoneClosed", ring: 1 },
      { type: "tankKilled", tank: "a", by: "a", cause: "zone", x: a.x, y: a.y },
    ]);
    expect([s.pickups, s.mines]).toEqual([[], []]);
    expect(s.tanks.map((t) => t.kills)).toEqual([0, 0, 0]);
  });

  test("spares the winner once the round is decided", () => {
    const s = createGame(config(), 1);
    const [a, b, c] = s.tanks;
    if (!a || !b || !c) throw new Error("three tanks expected");
    Object.assign(a, cell(0, 3));
    runTo(s, first - 0.5);
    b.alive = c.alive = false;
    runTo(s, first + 0.5);
    expect(closedRings(zone, zoneTime(s))).toBe(0);
    expect(runTo(s, second).at(-1)).toEqual({ type: "roundOver", outcome: "win", winner: "a" });
  });

  test("the classic rules have none", () => {
    const s = createGame(config({ rules: "classic" }), 1);
    Object.assign(s.tanks[0] ?? {}, cell(0, 0));
    expect(runTo(s, 60)).toEqual([]);
  });
});

test("bots walk out in time, and no box appears on doomed ground", () => {
  let caught = 0;
  let deaths = 0;
  for (let seed = 0; seed < 150; seed++) {
    const s = createGame(config({ humans: [], bots: 6, items: true }), seed);
    while (s.phase === "play")
      for (const e of step(s, withBots(s))) {
        if (e.type === "pickupSpawned")
          expect(isOutside(e, unsafeRings(zone, s.time - DT))).toBe(false);
        if (e.type !== "tankKilled") continue;
        deaths++;
        if (e.cause === "zone") caught++;
      }
  }
  expect(caught / deaths).toBeLessThan(0.1);
});
