import { hashState, replayMatch } from "@tank/core";
import { dailyConfig, DailyTally } from "@tank/protocol";
import { isDecided } from "./highlights.ts";
import { expect, test } from "vitest";
import { DEFAULTS, type Settings } from "../settings.ts";
import { interpolate, Session, type SessionEvent } from "./session.ts";

const FRAME = 1 / 60;
const make = (over: Partial<Settings> = {}, seed = 1) =>
  new Session({ ...DEFAULTS, ...over }, seed);
function play(s: Session, seconds: number, dt = FRAME): SessionEvent[] {
  const out: SessionEvent[] = [];
  for (let t = 0; t < seconds; t += dt) out.push(...s.advance(dt, () => ({})));
  return out;
}
const types = (events: SessionEvent[]) => events.map((e) => e.type);

test("a round starts with 3, 2, 1, go", () => {
  const s = make();
  const events = play(s, 1.9).filter((e) => ["roundStarted", "countdown", "go"].includes(e.type));
  expect(events).toEqual([
    { type: "roundStarted" },
    { type: "countdown", n: 3 },
    { type: "countdown", n: 2 },
    { type: "countdown", n: 1 },
    { type: "go" },
  ]);
  expect(s.phase).toBe("play");
});

test("the result does not depend on the frame rate", () => {
  const finish = (dt: number) => {
    const s = make({}, 3);
    for (let i = 0; i < 1e5 && s.phase !== "over"; i++) s.advance(dt, () => ({}));
    return hashState(s.state);
  };
  expect(finish(1 / 144)).toBe(finish(1 / 60));
  expect(finish(1 / 30)).toBe(finish(1 / 60));
});

test("pause freezes the game; speed multiplies it; a long hitch does not skip ahead", () => {
  const s = make();
  play(s, 1.9);
  const t = s.state.time;
  s.setPaused(true);
  play(s, 1);
  expect(s.state.time).toBe(t);
  s.setPaused(false);
  s.speed = 3;
  play(s, 1);
  expect(s.state.time - t).toBeCloseTo(3, 0);
  const before = s.state.time;
  s.speed = 1;
  s.advance(60, () => ({}));
  expect(s.state.time - before).toBeLessThan(0.15);
});

test("rounds go on until somebody takes the match, then a new one starts", () => {
  const s = make({ target: 3 });
  s.speed = 3;
  const events: SessionEvent[] = [];
  for (let i = 0; i < 60 && !s.champion; i++) {
    if (s.phase === "over") s.nextRound();
    while (s.phase !== "over") events.push(...s.advance(FRAME, () => ({})));
  }
  s.nextRound();
  events.push(...play(s, 1));
  const champion = events.findIndex((e) => e.type === "matchOver");
  expect(champion).toBeGreaterThan(0);
  const rounds = events.slice(0, champion).filter((e) => e.type === "roundStarted").length;
  expect(rounds).toBeGreaterThanOrEqual(3);
  expect(types(events.slice(champion))).toContain("roundStarted");
});

test("solo mode waits on the result screen", () => {
  const s = make({ mode: "solo", bots: 0 });
  play(s, 5);
  expect(s.phase).toBe("over");
  play(s, 20);
  expect(s.match.round).toBe(1);
  s.nextRound();
  expect([s.match.round, s.phase]).toEqual([2, "count"]);
});

test("interpolation blends poses and leaves new objects alone", () => {
  const now = { x: 10, y: 20, a: 2 };
  expect(interpolate({ x: 0, y: 0, a: 0 }, now, 0.5)).toEqual({ x: 5, y: 10, a: 1 });
  expect(interpolate(undefined, now, 0.5)).toEqual(now);
});

test("without ghosts the rest of a round is fast-forwarded, with them it is not", () => {
  const speed = (mode: "solo" | "duo") => {
    const s = make({ mode, bots: 4 });
    play(s, 2);
    for (const t of s.state.tanks) {
      t.buffs.shield = t.botId === null ? 0 : 99;
      t.lives = 1;
      if (t.botId === null)
        s.state.mines.push({ id: 900, x: t.x, y: t.y, owner: "x", age: 2, dead: false });
    }
    play(s, 0.05);
    expect(s.humansDown).toBe(true);
    const from = s.state.time;
    play(s, 1);
    return s.state.time - from;
  };
  expect(speed("solo")).toBeCloseTo(2.5, 1);
  expect(speed("duo")).toBeCloseTo(1, 1);
});

test("survival: losing a life is neither fast-forwarded nor the end, losing the last one is", () => {
  const s = make({ format: "survival" });
  play(s, 2);
  const lose = () => {
    for (const t of s.state.tanks) if (t.botId === null) t.alive = false;
    const from = s.state.time;
    play(s, 1);
    return s.state.time - from;
  };
  expect(lose()).toBeCloseTo(1, 1);
  expect(isDecided(s.state)).toBe(false);
  play(s, 2);
  expect(s.humansDown).toBe(false);
  lose();
  play(s, 2);
  lose();
  expect(isDecided(s.state)).toBe(true);
  play(s, 2);
  expect(s.phase).toBe("over");
});

test("with flags, being destroyed is neither fast-forwarded nor the end", () => {
  const s = make({ format: "ctf" });
  play(s, 2);
  for (const t of s.state.tanks) if (t.botId === null) t.alive = false;
  const from = s.state.time;
  play(s, 1);
  expect(s.state.time - from).toBeCloseTo(1, 1);
  expect(isDecided(s.state)).toBe(false);
  play(s, 4);
  expect(s.humansDown).toBe(false);
});

test("a challenge ends after its last round, and its record gives the same score", () => {
  const challenge = { config: dailyConfig("2026-12-24"), rounds: 2 };
  const s = new Session({ ...DEFAULTS, mode: "solo" }, 7, challenge);
  const tally = new DailyTally();
  for (let i = 0; i < 60 * 400 && !s.finished; i++) {
    const input = { move: i % 90 < 30, fire: i % 25 === 0, item: false };
    tally.watch(s.advance(1 / 60, () => ({ p1: input })));
    if (s.phase === "over") s.nextRound(); // does nothing after the last one
  }
  expect([s.finished, tally.rounds]).toEqual([true, 2]);
  const hash = hashState(s.state);
  s.nextRound();
  expect(hashState(s.state)).toBe(hash);
  const { match } = replayMatch(s.record);
  expect(hashState(match.game)).toBe(hash);
});

test("the deciding shot plays in slow motion, unless that is switched off or fast-forwarded", () => {
  const after = (setup: (s: Session) => void) => {
    const s = make({ mode: "duo", bots: 0, items: false });
    setup(s);
    play(s, 2);
    const [a, b] = s.state.tanks;
    if (!a || !b) throw new Error("two tanks expected");
    b.lives = 1;
    s.state.mines.push({ id: 99, x: b.x, y: b.y, owner: a.id, age: 2, dead: false });
    while (b.alive) s.advance(FRAME, () => ({}));
    const from = s.state.time;
    play(s, 0.4);
    return s.state.time - from;
  };
  expect(after(() => undefined)).toBeCloseTo(0.1, 1);
  expect(after((s) => (s.slowMotion = false))).toBeCloseTo(0.4, 1);
  expect(after((s) => (s.speed = 2))).toBeCloseTo(0.8, 1);
});

/** Until everybody at the device is out, which with idle hands does not take long. */
function untilDown(s: Session): void {
  for (let i = 0; i < 1e5 && !s.canSkip && s.phase !== "over"; i++) s.advance(FRAME, () => ({}));
}

test("skipping the rest of a round ends it the way it would have ended", () => {
  const [watched, skipped] = [make({}, 4), make({}, 4)];
  untilDown(watched);
  untilDown(skipped);
  expect(skipped.canSkip).toBe(true);
  for (let i = 0; i < 1e5 && watched.phase !== "over"; i++) watched.advance(FRAME, () => ({}));
  skipped.skip();
  expect(skipped.phase).toBe("over");
  expect(hashState(skipped.state)).toBe(hashState(watched.state));
  expect(skipped.match.wins).toEqual(watched.match.wins);
  expect(types(skipped.advance(FRAME, () => ({})))).toEqual(["roundOver"]);
  expect(skipped.advance(FRAME, () => ({}))).toEqual([]);
  // The record is that of a match played to the end.
  expect(hashState(replayMatch(skipped.record).match.game)).toBe(hashState(skipped.state));
});

test("there is nothing to skip while somebody at the device still plays", () => {
  const s = make();
  play(s, 1.9);
  expect(s.canSkip).toBe(false);
  const { time } = s.state;
  s.skip();
  expect(s.state.time).toBe(time);
  const wave = make({ format: "survival" });
  play(wave, 30);
  expect(wave.canSkip).toBe(false);
});
