import { expect, test } from "vitest";
import { botInput, withBots } from "./bot.ts";
import { BOTS } from "./data/bots.ts";
import { SURVIVAL, waveAt } from "./data/waves.ts";
import { distance } from "./math.ts";
import { MatchRecorder, replayMatch } from "./record.ts";
import { createGame, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState, Tank } from "./types.ts";

const config: GameConfig = {
  ...{ rules: "arcade", mode: "survival", control: "spin", map: "mixed", difficulty: "normal" },
  ...{ items: true, bots: 0, humans: [{ id: "p1", name: "P1", color: "red" }] },
};
const [hero] = BOTS;
/** The player is a bot in disguise. */
const play = (s: GameState): GameEvent[] =>
  step(s, withBots(s, { p1: (state, id) => botInput(state, id, "hard", hero?.personality) }));
const me = (s: GameState) => s.tanks[0] as Tank;
const bots = (s: GameState) => s.tanks.filter((t) => t.botId !== null && t.alive);
function runUntil(s: GameState, done: () => boolean, advance = () => step(s)): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < 60 * 60 && !done(); i++) out.push(...advance());
  expect(done()).toBe(true);
  return out;
}

test("a wave is announced, lands far away, and the next one comes once it is gone", () => {
  const s = createGame(config, 3);
  expect(step(s)).toContainEqual({ type: "waveStarted", wave: 1 });
  expect(s.survival?.arrivals).toHaveLength(waveAt(1).bots.length);
  for (const a of s.survival?.arrivals ?? [])
    expect(distance(a, me(s))).toBeGreaterThanOrEqual(SURVIVAL.distance);
  const events = runUntil(s, () => bots(s).length > 0);
  expect(events.map((e) => e.type)).toContain("tankArrived");
  expect(s.time).toBeCloseTo(SURVIVAL.warning, 1);
  for (const t of bots(s)) t.alive = false;
  expect(step(s)).toContainEqual({ type: "waveStarted", wave: 2 });
  expect(s.phase).toBe("play");
});

test("whoever hears of the last kill of a wave can still look up the tank", () => {
  const s = createGame(config, 3);
  runUntil(s, () => s.survival?.arrivals.length === 0 && bots(s).length > 0);
  const [last, ...others] = bots(s) as [Tank, ...Tank[]];
  for (const t of others) t.alive = false;
  last.buffs.shield = 0;
  s.mines.push({ id: 999, x: last.x, y: last.y, owner: "p1", age: 2, dead: false });
  const events = step(s);
  expect(events).toContainEqual(expect.objectContaining({ type: "tankKilled", tank: last.id }));
  expect(events).toContainEqual({ type: "waveStarted", wave: 2 });
  expect(s.tanks).toContain(last);
  me(s).buffs.shield = 99;
  runUntil(s, () => bots(s).length > 0);
  expect(s.tanks).not.toContain(last);
});

test("nobody lands on the player's head", () => {
  const s = createGame(config, 3);
  step(s);
  const [a] = s.survival?.arrivals ?? [];
  Object.assign(me(s), { x: a?.x, y: a?.y });
  me(s).buffs.shield = 99;
  runUntil(s, () => bots(s).length > 0);
  expect(distance(bots(s)[0] as Tank, me(s))).toBeGreaterThan(SURVIVAL.clearance);
  expect(s.time).toBeGreaterThan(2 * SURVIVAL.warning - 0.1);
});

test("three lives: the player comes back with a shield, and the third loss ends the run", () => {
  const s = createGame(config, 3);
  const lives = [];
  for (let i = 0; i < SURVIVAL.lives; i++) {
    lives.push(s.survival?.lives);
    me(s).alive = false;
    step(s);
    if (i === SURVIVAL.lives - 1) break;
    runUntil(s, () => me(s).alive);
    expect(me(s).buffs.shield).toBeGreaterThan(SURVIVAL.shield - 0.1);
  }
  expect(lives).toEqual([3, 2, 1]);
  const end = runUntil(s, () => s.phase === "over");
  expect(end).toContainEqual({ type: "roundOver", outcome: "fallen", winner: null });
});

test("the same bot several times in a wave gets an id of its own each time", () => {
  const s = createGame(config, 3);
  for (let wave = 1; wave <= 14; wave++) {
    runUntil(s, () => s.survival?.arrivals.length === 0 && bots(s).length > 0);
    expect(s.survival?.wave).toBe(wave);
    expect(bots(s).map((t) => t.botId)).toEqual(waveAt(wave).bots);
    expect(new Set(s.tanks.map((t) => t.id)).size).toBe(s.tanks.length);
    expect(s.tanks.length).toBeLessThan(20);
    for (const t of bots(s)) t.alive = false;
    me(s).buffs.shield = 99;
    step(s);
  }
});

test("200 runs all come to an end", () => {
  for (let seed = 0; seed < 200; seed++) {
    const s = createGame(config, seed);
    // A quarter of an hour is more than any of these runs should take.
    while (s.phase === "play" && s.time < 900) play(s);
    expect(s.phase).toBe("over");
  }
});

test("later waves cost more lives than earlier ones", () => {
  const cost = (waves: number[]) => {
    let lost = 0;
    for (const wave of waves)
      for (let seed = 0; seed < 25; seed++) {
        const s = createGame(config, seed);
        s.survival = { wave: wave - 1, lives: 99, arrivals: [] };
        while (s.survival.wave <= wave && s.time < 300) play(s);
        lost += 99 - s.survival.lives;
      }
    return lost / waves.length;
  };
  const [early, middle, late] = [cost([1, 2]), cost([4, 5, 6]), cost([8, 9, 10])];
  expect(early).toBeLessThan(middle / 1.5);
  expect(middle).toBeLessThan(late / 1.5);
});

test("a recorded run replays", () => {
  const recorder = new MatchRecorder(config, 0, 5);
  for (let i = 0; i < 3600; i++)
    recorder.step({ p1: { move: i % 90 < 40, fire: i % 20 === 0, item: i % 50 === 0 } });
  expect(replayMatch(recorder.record).divergedAt).toBeNull();
});

test("no bot has the colour of the player, and each one lands in the colour it was announced in", () => {
  const [first] = waveAt(1).bots;
  const color = BOTS.find((b) => b.id === first)?.color ?? "";
  const s = createGame({ ...config, humans: [{ id: "p1", name: "P1", color }] }, 3);
  step(s);
  const announced = s.survival?.arrivals.map((a) => [a.id, a.color]);
  expect(announced?.map(([, c]) => c)).not.toContain(color);
  runUntil(s, () => s.survival?.arrivals.length === 0);
  expect(bots(s).map((t) => [t.id, t.color])).toEqual(announced);
});
