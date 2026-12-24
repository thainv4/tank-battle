import { describe, expect, test } from "vitest";
import { withBots } from "./bot.ts";
import { createMatch, dropPlayer, nextRound, stepMatch } from "./match.ts";
import { createGame, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState, HumanSpec, Tank } from "./types.ts";

const human = (id: string, side?: "A" | "B"): HumanSpec => ({
  ...{ id, name: id, color: "red" },
  ...(side ? { side } : {}),
});
const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  ...{ rules: "arcade", mode: "teams", control: "spin", map: "open", difficulty: "normal" },
  ...{ items: false, bots: 0, humans: [human("a", "A"), human("b", "A"), human("x"), human("y")] },
  ...over,
});
/** a and b against x and y, far apart in an empty arena. */
function teams(): { s: GameState; a: Tank; b: Tank; x: Tank; y: Tank } {
  const s = createGame(config(), 1);
  s.maze.walls = [];
  const [a, b, x, y] = s.tanks as [Tank, Tank, Tank, Tank];
  Object.assign(a, { x: 200, y: 280, a: 0 });
  Object.assign(b, { x: 300, y: 280, a: 0 });
  Object.assign(x, { x: 500, y: 280, a: 0 });
  Object.assign(y, { x: 700, y: 400, a: 0 });
  for (const t of s.tanks) t.lives = 1;
  return { s, a, b, x, y };
}
function run(s: GameState, steps: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < steps; i++) out.push(...step(s));
  return out;
}

test("sides are filled evenly around the wishes of the people", () => {
  const sides = (over: Partial<GameConfig>) => createGame(config(over), 1).tanks.map((t) => t.side);
  expect(sides({})).toEqual(["A", "A", "B", "B"]);
  expect(sides({ humans: [human("a"), human("b", "B")], bots: 2 }).sort()).toEqual([
    "A",
    "A",
    "B",
    "B",
  ]);
  expect(sides({ humans: [human("a", "B")], bots: 3 })).toEqual(["B", "A", "A", "B"]);
  expect(sides({ mode: "ffa" })).toEqual(["a", "b", "x", "y"]);
});

describe("weapons in a team", () => {
  test("a bullet flies through a friend and hits the foe behind", () => {
    const { s, b, x } = teams();
    s.bullets.push({ id: 99, x: 230, y: 280, vx: 300, vy: 0, owner: "a", age: 1, dead: false });
    const kills = run(s, 90).filter((e) => e.type === "tankKilled");
    expect(kills).toMatchObject([{ tank: "x", by: "a" }]);
    expect([b.alive, x.alive]).toEqual([true, false]);
  });

  test("a mine ignores friends but not the one who laid it", () => {
    const { s, a, b } = teams();
    s.mines.push({ id: 99, x: b.x, y: b.y, owner: "a", age: 2, dead: false });
    expect(run(s, 5)).toEqual([]);
    Object.assign(a, { x: b.x, y: b.y });
    b.y += 40; // still within the blast
    expect(run(s, 5).filter((e) => e.type === "tankKilled")).toMatchObject([{ tank: "a" }]);
    expect(b.alive).toBe(true);
  });

  test("a missile passes a friend for the nearest foe", () => {
    const { s, b } = teams();
    s.missiles.push({ id: 99, x: 230, y: 280, a: 0, owner: "a", age: 1, dead: false });
    const kills = run(s, 120).filter((e) => e.type === "tankKilled");
    expect(kills).toMatchObject([{ tank: "x", by: "a" }]);
    expect(b.alive).toBe(true);
  });

  test("reverse hits the other side only", () => {
    const s = createGame(config({ items: true }), 1);
    const [a] = s.tanks;
    s.pickups = [{ id: 99, x: a?.x ?? 0, y: a?.y ?? 0, type: "reverse", age: 0, taken: false }];
    step(s);
    expect(s.tanks.map((t) => t.buffs.reverse > 0)).toEqual([false, false, true, true]);
  });
});

describe("the round", () => {
  test("is won by the side that is left, with one tank or two", () => {
    const { s, x, y, b } = teams();
    x.alive = false;
    expect(run(s, 100)).toEqual([]);
    y.alive = b.alive = false;
    expect(run(s, 100)).toEqual([{ type: "roundOver", outcome: "win", winner: "A" }]);
  });

  test("is a draw when the last tanks of both sides go together", () => {
    const { s } = teams();
    for (const t of s.tanks) t.alive = false;
    expect(run(s, 100)).toEqual([{ type: "roundOver", outcome: "draw", winner: null }]);
  });
});

describe("the match", () => {
  test("counts wins per side", () => {
    const m = createMatch(config(), 1, 1);
    while (m.phase !== "play") stepMatch(m);
    for (const t of m.game.tanks) t.alive = t.side === "B";
    for (let i = 0; i < 200; i++) stepMatch(m);
    expect([m.wins, m.champion]).toEqual([{ B: 1 }, "B"]);
  });

  test("goes on when somebody leaves: a bot takes the place in the next round", () => {
    const m = createMatch(config(), 3, 1);
    while (m.phase !== "play") stepMatch(m);
    dropPlayer(m, "a");
    expect(m.phase).toBe("play");
    nextRound(m);
    const count = (side: string) => m.game.tanks.filter((t) => t.side === side).length;
    expect([count("A"), count("B")]).toEqual([2, 2]);
    expect(m.game.tanks.some((t) => t.id === "a")).toBe(false);
  });
});

test("bots fight for their side: rounds of two against two end, and never by friendly fire", () => {
  const wins = { A: 0, B: 0, none: 0 };
  for (let seed = 0; seed < 100; seed++) {
    const s = createGame(config({ humans: [], bots: 4, items: true }), seed);
    while (s.phase === "play")
      for (const e of step(s, withBots(s))) {
        if (e.type === "roundOver") wins[(e.winner ?? "none") as keyof typeof wins]++;
        if (e.type !== "tankKilled" || e.by === e.tank) continue;
        const side = (id: string) => s.tanks.find((t) => t.id === id)?.side;
        expect(side(e.by)).not.toBe(side(e.tank));
      }
  }
  expect(wins.none).toBeLessThan(10);
  expect(Math.min(wins.A, wins.B)).toBeGreaterThan(25);
});
