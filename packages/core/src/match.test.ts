import { describe, expect, test } from "vitest";
import { withBots } from "./bot.ts";
import { COUNTDOWN } from "./data/arena.ts";
import {
  createMatch,
  dropPlayer,
  nextRound,
  stepMatch,
  type MatchEvent,
  type MatchState,
} from "./match.ts";
import { hashState } from "./simulate.ts";
import type { GameConfig } from "./types.ts";

const BOTS_ONLY: GameConfig = {
  rules: "arcade",
  control: "spin",
  map: "mixed",
  difficulty: "normal",
  items: true,
  humans: [],
  bots: 4,
};
const DUEL: GameConfig = {
  ...BOTS_ONLY,
  items: false,
  bots: 0,
  humans: [
    { id: "a", name: "A", color: "#fff" },
    { id: "b", name: "B", color: "#000" },
  ],
};
const COUNT_TICKS = COUNTDOWN.from * COUNTDOWN.beatTicks;

/** Step with the built-in AI until the current round is over. */
function playRound(m: MatchState): MatchEvent[] {
  const out: MatchEvent[] = [];
  for (let i = 0; i < 1e5 && m.phase !== "over"; i++) out.push(...stepMatch(m, withBots(m.game)));
  return out;
}

/** Kill everybody but `winner` so that the round ends with that winner. */
function finishWith(m: MatchState, winner: string | null): MatchEvent[] {
  for (let i = 0; i < COUNT_TICKS; i++) stepMatch(m);
  for (const t of m.game.tanks) t.alive = t.id === winner;
  const out: MatchEvent[] = [];
  for (let i = 0; i < 1e4 && m.phase !== "over"; i++) out.push(...stepMatch(m));
  return out;
}

describe("countdown", () => {
  test("a round opens with 3, 2, 1, go, one beat apart, and the game waits for it", () => {
    const m = createMatch(DUEL, 3, 1);
    const seen: [number, MatchEvent][] = [];
    for (let tick = 1; tick <= COUNT_TICKS; tick++)
      for (const e of stepMatch(m)) seen.push([tick, e]);
    const beat = COUNTDOWN.beatTicks;
    expect(seen).toEqual([
      [1, { type: "roundStarted" }],
      [1, { type: "countdown", n: 3 }],
      [beat, { type: "countdown", n: 2 }],
      [2 * beat, { type: "countdown", n: 1 }],
      [COUNT_TICKS, { type: "go" }],
    ]);
    expect(m.game.tick).toBe(0);
    expect(m.phase).toBe("play");
    stepMatch(m);
    expect(m.game.tick).toBe(1);
  });
});

describe("rounds and the match", () => {
  test("wins are counted, draws are not, and reaching the target crowns a champion", () => {
    const m = createMatch(DUEL, 2, 1);
    finishWith(m, "a");
    expect([m.phase, m.wins, m.champion]).toEqual(["over", { a: 1 }, null]);
    nextRound(m);
    finishWith(m, null);
    expect(m.wins).toEqual({ a: 1 });
    nextRound(m);
    const events = finishWith(m, "a");
    expect(events.at(-1)).toEqual({ type: "matchOver", winner: "a" });
    expect([m.round, m.wins, m.champion]).toEqual([3, { a: 2 }, "a"]);
  });

  test("after a champion, nextRound starts a fresh match", () => {
    const m = createMatch(DUEL, 1, 1);
    finishWith(m, "b");
    expect(m.champion).toBe("b");
    nextRound(m);
    expect([m.round, m.wins, m.champion, m.phase]).toEqual([1, {}, null, "count"]);
  });

  test("target 0 never ends", () => {
    const m = createMatch(DUEL, 0, 1);
    for (let r = 0; r < 5; r++) {
      expect(finishWith(m, "a").some((e) => e.type === "matchOver")).toBe(false);
      nextRound(m);
    }
    expect(m.wins).toEqual({ a: 5 });
  });

  test("nothing happens between the end of a round and nextRound", () => {
    const m = createMatch(DUEL, 3, 1);
    finishWith(m, "a");
    const before = hashState(m.game);
    expect(stepMatch(m)).toEqual([]);
    expect(hashState(m.game)).toBe(before);
  });

  test("every round gets a new maze", () => {
    const m = createMatch(DUEL, 0, 1);
    const first = JSON.stringify(m.game.maze);
    nextRound(m);
    expect(JSON.stringify(m.game.maze)).not.toBe(first);
  });
});

describe("a player leaving", () => {
  test("loses the round and is missing from the next", () => {
    const m = createMatch({ ...DUEL, bots: 2 }, 3, 1);
    for (let i = 0; i < COUNT_TICKS; i++) stepMatch(m);
    expect(dropPlayer(m, "b")).toMatchObject([{ type: "tankKilled", tank: "b", cause: "forfeit" }]);
    expect(dropPlayer(m, "b")).toEqual([]);
    expect(m.phase).toBe("play");
    for (const t of m.game.tanks) t.alive = t.id === "a";
    playRound(m);
    nextRound(m);
    expect(m.game.tanks.map((t) => t.id)).not.toContain("b");
    expect(m.game.tanks).toHaveLength(3);
  });

  test("the last one standing takes the match", () => {
    const m = createMatch(DUEL, 3, 1);
    expect(dropPlayer(m, "a").at(-1)).toEqual({ type: "matchOver", winner: "b" });
    expect([m.phase, m.champion]).toEqual(["over", "b"]);
  });

  test("bots are not dropped", () => {
    const m = createMatch(BOTS_ONLY, 3, 1);
    expect(dropPlayer(m, m.game.tanks[0]?.id ?? "")).toEqual([]);
  });
});

describe("determinism", () => {
  test("the same seed replays the same whole match; another seed does not", () => {
    const play = (seed: number) => {
      const m = createMatch(BOTS_ONLY, 2, seed);
      const log: MatchEvent[] = [];
      // A function, so that the compiler re-reads what playRound may have changed.
      const decided = () => m.champion !== null;
      for (let r = 0; r < 20 && !decided(); r++) {
        log.push(...playRound(m));
        if (!decided()) nextRound(m);
      }
      return { hash: hashState(m.game), log: JSON.stringify(log), champion: m.champion };
    };
    const once = play(7);
    expect(once.champion).not.toBeNull();
    expect(play(7)).toEqual(once);
    expect(play(8).log).not.toBe(once.log);
  });

  test("a match restored from JSON continues identically", () => {
    const m = createMatch(BOTS_ONLY, 0, 3);
    for (let i = 0; i < 500; i++) stepMatch(m, withBots(m.game));
    const copy = JSON.parse(JSON.stringify(m)) as MatchState;
    for (const x of [m, copy]) {
      playRound(x);
      nextRound(x);
      for (let i = 0; i < 300; i++) stepMatch(x, withBots(x.game));
    }
    expect(JSON.stringify(copy)).toBe(JSON.stringify(m));
  });
});
