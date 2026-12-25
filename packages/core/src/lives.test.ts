import { describe, expect, test } from "vitest";
import { botInput } from "./bot.ts";
import { DT } from "./data/arena.ts";
import { BOTS, personalityOf } from "./data/bots.ts";
import { HIT_GRACE } from "./data/powerups.ts";
import { SURVIVAL } from "./data/waves.ts";
import { keepOf } from "./lives.ts";
import { cellCenter } from "./maze.ts";
import { createGame, forfeitTank, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState, Tank } from "./types.ts";

const config: GameConfig = {
  ...{ rules: "arcade", control: "free", map: "open", difficulty: "normal", items: true, bots: 0 },
  humans: ["a", "b", "c"].map((id) => ({ id, name: id, color: "red" })),
};
/** Three tanks far apart on safe ground, no walls and no boxes. */
function arena(over: Partial<GameConfig> = {}): { s: GameState; a: Tank; b: Tank } {
  const s = createGame({ ...config, ...over }, 1);
  s.maze.walls = [];
  s.pickups = [];
  s.spawnTimer = 999;
  const [a, b, c] = s.tanks as [Tank, Tank, Tank];
  Object.assign(a, { x: 200, y: 280, a: 0 });
  Object.assign(b, { x: 440, y: 280, a: 0 });
  Object.assign(c, { x: 680, y: 440, a: 0 });
  return { s, a, b };
}
function run(s: GameState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(...step(s));
  return out;
}
/** A bullet of tank a that hits in the next step. */
const shoot = (s: GameState, t: Tank) =>
  s.bullets.push({
    ...{ id: s.nextId++, x: t.x - 10, y: t.y, vx: 300, vy: 0 },
    ...{ owner: "a", age: 1, dead: false },
  });
const heart = (s: GameState, t: { x: number; y: number }) =>
  s.pickups.push({ id: s.nextId++, x: t.x, y: t.y, type: "heart", age: 0, taken: false });
const types = (events: GameEvent[]) => events.map((e) => e.type);

describe("three lives", () => {
  test("the third hit destroys, and only that one counts", () => {
    const { s, a, b } = arena();
    for (const lives of [2, 1]) {
      shoot(s, b);
      expect(step(s)).toContainEqual(
        expect.objectContaining({ type: "tankHit", tank: "b", by: "a", cause: "bullet", lives }),
      );
      expect([b.alive, b.lives, a.kills]).toEqual([true, lives, 0]);
      run(s, HIT_GRACE + 0.1);
    }
    shoot(s, b);
    expect(types(step(s))).toContain("tankKilled");
    expect([b.alive, b.lives, a.kills]).toEqual([false, 0, 1]);
  });

  test("a tank that was hit is safe for a moment, and keeps its shield meanwhile", () => {
    const { s, b } = arena();
    shoot(s, b);
    step(s);
    b.buffs.shield = 8;
    run(s, HIT_GRACE - 0.1);
    shoot(s, b);
    expect(step(s)).toEqual([]);
    expect([b.lives, b.buffs.shield > 0, s.bullets.length]).toEqual([2, true, 0]);
    b.buffs.shield = 0;
    run(s, 0.2);
    shoot(s, b);
    expect(types(step(s))).toEqual(["tankHit"]);
  });

  test("a scatter shot costs one life", () => {
    const { s, a, b } = arena();
    b.x = a.x + 50;
    a.buffs.scatter = 6;
    step(s, { a: { move: false, fire: true, item: false } });
    step(s);
    expect(types(run(s, 0.5)).filter((t) => t === "tankHit")).toHaveLength(1);
    expect(b.lives).toBe(2);
  });

  test("a shield that is not needed does not stop the rest of a scatter shot", () => {
    for (const shield of [0, 8]) {
      const { s, b } = arena();
      const c = s.tanks[2] as Tank;
      Object.assign(c, { x: b.x, y: b.y + 60 });
      b.buffs.safe = 0.5;
      b.buffs.shield = shield;
      shoot(s, b);
      shoot(s, c);
      step(s);
      expect([b.lives, c.lives, b.buffs.shield > 0]).toEqual([3, 2, shield > 0]);
    }
  });

  test("mines and missiles cost one as well", () => {
    const { s, b } = arena();
    s.mines.push({ id: 900, x: b.x, y: b.y, owner: "a", age: 2, dead: false });
    expect(step(s)).toContainEqual(expect.objectContaining({ type: "tankHit", cause: "mine" }));
    run(s, HIT_GRACE + 0.1);
    s.missiles.push({ id: 901, x: b.x - 15, y: b.y, a: 0, owner: "a", age: 1, dead: false });
    expect(step(s)).toContainEqual(expect.objectContaining({ type: "tankHit", cause: "missile" }));
    expect(b.lives).toBe(1);
  });

  test("falling off or leaving ends it at once", () => {
    const { s, a, b } = arena();
    s.time = 30;
    Object.assign(b, cellCenter(0));
    expect(step(s)).toContainEqual(expect.objectContaining({ type: "tankKilled", cause: "zone" }));
    expect(types(forfeitTank(s, "a"))).toEqual(["tankKilled"]);
    expect([a.lives, b.lives]).toEqual([0, 0]);
  });

  test("the classic rules know one life only", () => {
    const { s, b } = arena({ rules: "classic" });
    expect(b.lives).toBe(1);
    shoot(s, b);
    expect(types(step(s))).toContain("tankKilled");
  });
});

test("the sniper comes closer where tanks have several lives, but not in survival", () => {
  const { s, a } = arena();
  a.botId = "gpt";
  const usual = personalityOf(a)?.keep ?? 0;
  expect(keepOf(s, a, usual)).toBeLessThan(usual);
  s.config.mode = "survival";
  expect(keepOf(s, a, usual)).toBe(usual);
});

describe("heart", () => {
  test("gives back one life, and stays where it is for a tank that has them all", () => {
    const { s, b } = arena();
    b.lives = 1;
    for (const lives of [2, 3]) {
      heart(s, b);
      expect(types(step(s))).toEqual(["pickupTaken"]);
      expect(b.lives).toBe(lives);
    }
    heart(s, b);
    expect(step(s)).toEqual([]);
    expect([b.lives, s.pickups.length]).toEqual([3, 1]);
  });

  test("bots only go for one they can use", () => {
    const heading = (lives: number) => {
      const { s, a, b } = arena();
      a.lives = lives;
      a.memory.seeker = true;
      a.memory.think = 0;
      b.y = 200; // the foe is up, the box is down
      Object.assign(b, { x: a.x });
      heart(s, { x: a.x, y: a.y + 80 });
      return botInput(s, "a", "normal", BOTS[0]?.personality).angle ?? 0;
    };
    expect(heading(2)).toBeGreaterThan(1);
    expect(heading(3)).toBeLessThan(-1);
  });

  test("in survival it is a life of the run, for the player only, and bots fall at the first hit", () => {
    const s = createGame({ ...config, mode: "survival", humans: config.humans.slice(0, 1) }, 3);
    const [me] = s.tanks as [Tank];
    me.buffs.shield = 999;
    for (let i = 0; i < 600 && s.tanks.length < 2; i++) step(s);
    const bot = s.tanks[1] as Tank;
    const run = s.survival;
    if (!run) throw new Error("no survival");
    expect([me.lives, bot.lives, run.lives]).toEqual([1, 1, SURVIVAL.lives]);
    s.pickups = [];
    s.spawnTimer = 999;
    run.lives = 2;
    heart(s, bot);
    step(s);
    expect([run.lives, s.pickups.length]).toEqual([2, 1]);
    for (const lives of [3, 3]) {
      s.pickups = [];
      heart(s, me);
      step(s);
      expect(run.lives).toBe(lives);
    }
    expect([me.lives, s.pickups.length]).toEqual([1, 1]);
    bot.buffs.shield = 0;
    shoot(s, bot);
    step(s);
    expect(bot.alive).toBe(false);
  });

  test("a player who comes back in survival can be hit again", () => {
    const s = createGame({ ...config, mode: "survival", humans: config.humans.slice(0, 1) }, 3);
    const [me] = s.tanks as [Tank];
    step(s);
    s.mines.push({ id: 900, x: me.x, y: me.y, owner: "x", age: 2, dead: false });
    step(s);
    expect([me.alive, me.lives, s.survival?.lives]).toEqual([false, 0, 2]);
    for (let i = 0; i < 200 && !me.alive; i++) step(s);
    expect([me.alive, me.lives]).toEqual([true, 1]);
  });
});
