import { describe, expect, test } from "vitest";
import { withBots } from "./bot.ts";
import { baseOf, isHome } from "./ctf.ts";
import { ARENA, DT } from "./data/arena.ts";
import { CTF } from "./data/ctf.ts";
import { errandOf } from "./errand.ts";
import { createMatch, dropPlayer, stepMatch } from "./match.ts";
import { edgeOf } from "./maze.ts";
import { MatchRecorder, replayMatch } from "./record.ts";
import { createGame, hashState, step } from "./simulate.ts";
import type { CtfState, GameConfig, GameEvent, GameState, HumanSpec, Tank } from "./types.ts";

const human = (id: string, side: "A" | "B"): HumanSpec => ({ id, name: id, color: "red", side });
const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  ...{ rules: "arcade", mode: "ctf", control: "spin", map: "open", difficulty: "normal" },
  ...{ items: false, bots: 0, ghosts: true },
  humans: [human("a", "A"), human("b", "A"), human("x", "B"), human("y", "B")],
  ...over,
});
/** a and b (left) against x and y (right), without walls and away from the flags. */
function game(): { s: GameState; ctf: CtfState; a: Tank; b: Tank; x: Tank; y: Tank } {
  const s = createGame(config(), 1);
  s.maze.walls = [];
  const [a, b, x, y] = s.tanks as [Tank, Tank, Tank, Tank];
  Object.assign(a, { x: 200, y: 60 });
  Object.assign(b, { x: 200, y: 500 });
  Object.assign(x, { x: 680, y: 60 });
  Object.assign(y, { x: 680, y: 500 });
  return { s, ctf: s.ctf as CtfState, a, b, x, y };
}
function run(s: GameState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(...step(s));
  return out;
}
const flags = (events: GameEvent[]) => events.filter((e) => e.type.startsWith("flag"));
function blowUp(s: GameState, t: Tank): GameEvent[] {
  Object.assign(t, { lives: 1 });
  s.bullets.push({ id: 99, x: t.x, y: t.y, vx: 1, vy: 0, owner: "?", age: 1, dead: false });
  return step(s);
}

describe("the arena", () => {
  test.each(["maze", "mixed", "open"] as const)("is the same for both sides (%s)", (map) => {
    for (let seed = 1; seed <= 20; seed++) {
      const { maze, tanks } = createGame(config({ map }), seed);
      const left = new Map(
        maze.walls.map((w) => [`${w.x},${w.y},${w.w}`, maze.bricks[edgeOf(w)]] as const),
      );
      for (const w of maze.walls)
        expect(left.get(`${ARENA.width - w.x - w.w},${w.y},${w.w}`)).toBe(maze.bricks[edgeOf(w)]);
      const at = (i: number) => [tanks[i]?.x, tanks[i]?.y];
      expect(at(2)).toEqual([ARENA.width - (tanks[0]?.x ?? 0), tanks[0]?.y]);
      expect(at(0)).not.toEqual(at(1));
    }
  });
});

describe("a flag", () => {
  test("is taken by a foe, goes along, and counts at the thief's base", () => {
    const { s, ctf, a } = game();
    Object.assign(a, baseOf("B"));
    expect(flags(run(s, DT))).toMatchObject([{ type: "flagTaken", side: "B", tank: "a" }]);
    Object.assign(a, { x: 400, y: 300 });
    run(s, DT);
    expect(ctf.flags.B).toMatchObject({ x: a.x, y: a.y, carrier: "a" });
    Object.assign(a, baseOf("A"));
    expect(flags(run(s, DT))).toMatchObject([{ type: "flagCaptured", side: "B", tank: "a" }]);
    expect(ctf.score).toEqual({ A: 1, B: 0 });
    expect(isHome(ctf.flags.B)).toBe(true);
    expect(ctf.flags.B).toMatchObject(baseOf("B"));
  });

  test("also counts while one's own is stolen", () => {
    const { s, ctf, a, x } = game();
    Object.assign(a, baseOf("B"));
    Object.assign(x, baseOf("A"));
    run(s, DT);
    Object.assign(x, { x: 400, y: 100 });
    Object.assign(a, baseOf("A"));
    run(s, DT);
    expect(ctf.score).toEqual({ A: 1, B: 0 });
    expect(ctf.flags.A.carrier).toBe("x");
  });

  test("stays at home when its own side touches it", () => {
    const { s, a } = game();
    Object.assign(a, baseOf("A"));
    expect(flags(run(s, 1))).toEqual([]);
  });

  test("falls where its thief blows up; a friend brings it home, a foe goes on with it", () => {
    for (const [who, type] of [
      ["x", "flagReturned"],
      ["b", "flagTaken"],
    ] as const) {
      const { s, ctf, a, b, x } = game();
      Object.assign(a, baseOf("B"));
      run(s, DT);
      Object.assign(a, { x: 440, y: 300 });
      expect(flags(blowUp(s, a))).toMatchObject([{ type: "flagDropped", side: "B" }]);
      expect(ctf.flags.B).toMatchObject({ x: 440, y: 300, carrier: null });
      Object.assign(who === "x" ? x : b, { x: 440, y: 300 });
      expect(flags(run(s, DT))).toMatchObject([{ type, side: "B", tank: who }]);
    }
  });

  test("goes home by itself when nobody comes for it", () => {
    const { s, ctf, a } = game();
    Object.assign(a, baseOf("B"));
    run(s, DT);
    Object.assign(a, { x: 440, y: 300 });
    blowUp(s, a);
    expect(flags(run(s, CTF.lies - 0.1))).toEqual([]);
    expect(flags(run(s, 0.2))).toMatchObject([{ type: "flagReturned", side: "B", tank: null }]);
    expect(isHome(ctf.flags.B)).toBe(true);
  });
});

test("the destroyed come back at their start: whole, without ghost, and safe for a moment", () => {
  const { s, a, b } = game();
  const start = createGame(config(), 1).tanks[0];
  blowUp(s, a);
  blowUp(s, b); // nobody left: that does not end this round
  expect([a.alive, a.ghost]).toEqual([false, false]);
  expect(run(s, CTF.respawn - 0.1)).toEqual([]);
  expect(run(s, 0.2).map((e) => e.type)).toEqual(["tankArrived", "tankArrived"]);
  expect(a).toMatchObject({ alive: true, lives: 3, x: start?.x, y: start?.y });
  blowUp(s, a);
  expect(a.alive).toBe(true);
  run(s, CTF.grace);
  blowUp(s, a);
  expect(a.alive).toBe(false);
});

describe("the round", () => {
  const over = (events: GameEvent[]) => events.filter((e) => e.type === "roundOver");

  test("is over with the last flag needed", () => {
    const { s, ctf, a } = game();
    ctf.score.A = CTF.goal - 1;
    Object.assign(a, baseOf("B"));
    run(s, DT);
    Object.assign(a, baseOf("A"));
    expect(over(run(s, 2))).toEqual([{ type: "roundOver", outcome: "win", winner: "A" }]);
  });

  test("goes to the side with more flags when time is up, to nobody when even", () => {
    for (const [B, outcome, winner] of [
      [1, "win", "B"],
      [0, "timeout", null],
    ] as const) {
      const { s, ctf } = game();
      ctf.score.B = B;
      s.time = CTF.timeLimit - 1;
      expect(over(run(s, 0.9))).toEqual([]);
      expect(over(run(s, 2))).toEqual([{ type: "roundOver", outcome, winner }]);
    }
  });
});

test("a bot drives on at once for somebody who leaves", () => {
  const m = createMatch(config({ humans: [human("a", "A"), human("x", "B")], bots: 2 }), 1, 1);
  while (m.phase !== "play") stepMatch(m);
  expect(dropPlayer(m, "a")).toEqual([]);
  const a = m.game.tanks.find((t) => t.id === "a");
  expect(a).toMatchObject({ alive: true, side: "A" });
  const start = { x: a?.x, y: a?.y };
  for (let i = 0; i < 300; i++) stepMatch(m, withBots(m.game));
  expect({ x: a?.x, y: a?.y }).not.toEqual(start);
  expect(new Set(m.game.tanks.map((t) => t.botId)).size).toBe(4); // three bots, one player
});

test("a recorded match with somebody leaving replays the same", () => {
  const humans = [human("a", "A"), human("x", "B")];
  const rec = new MatchRecorder(config({ humans, bots: 2, items: true }), 1, 3);
  for (let i = 0; i < 6000; i++) {
    const go = { move: true, fire: i % 30 < 10, item: false };
    rec.step({ a: go, x: go });
    if (i === 1500) rec.drop("a");
  }
  const replay = replayMatch(rec.record);
  expect(replay.divergedAt).toBeNull();
  expect(hashState(replay.match.game)).toBe(hashState(rec.match.game));
});

test("a bot steals flags while its partner stays at home, but guards while they attack", () => {
  let score = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const s = createGame(config({ humans: [human("a", "A")], bots: 3 }), seed);
    for (const t of s.tanks) if (t.side === "B") t.botId = null; // nobody in the way
    while (s.phase === "play") step(s, withBots(s));
    score += s.ctf?.score.A ?? 0;
  }
  expect(score).toBeGreaterThan(12);

  const { s, a, b } = game();
  b.botId = "claude";
  expect(errandOf(s, b)).toMatchObject({ ...baseOf("B"), urgent: true });
  Object.assign(a, { x: 700, y: 280 });
  expect(errandOf(s, b)).toMatchObject({ ...baseOf("A"), urgent: false });
});

test("bots steal flags and bring them home, on either side", () => {
  const score = { A: 0, B: 0 };
  for (let seed = 1; seed <= 12; seed++) {
    const s = createGame(config({ humans: [], bots: 4, items: true, map: "mixed" }), seed);
    while (s.phase === "play") step(s, withBots(s));
    score.A += s.ctf?.score.A ?? 0;
    score.B += s.ctf?.score.B ?? 0;
  }
  expect(score.A + score.B).toBeGreaterThan(24);
  expect(Math.min(score.A, score.B)).toBeGreaterThan(6);
});
