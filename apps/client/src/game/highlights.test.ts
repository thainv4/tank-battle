import {
  createGame,
  type Bullet,
  type GameEvent,
  type GameState,
  type KillCause,
} from "@tank/core";
import { beforeEach, expect, test } from "vitest";
import { Highlights } from "./highlights.ts";

let s: GameState;
let h: Highlights;
beforeEach(() => {
  s = createGame(
    {
      ...{ rules: "arcade", control: "spin", map: "open", difficulty: "normal", items: false },
      ...{ bots: 0, humans: ["a", "b", "c", "d"].map((id) => ({ id, name: id, color: "red" })) },
    },
    1,
  );
  s.tanks.forEach((t, i) => Object.assign(t, { x: 100 + 100 * i, y: 100 }));
  h = new Highlights();
});

function kill(by: string, tank: string, cause: KillCause = "bullet"): string[] {
  const t = s.tanks.find((o) => o.id === tank);
  if (!t) throw new Error("no such tank");
  t.alive = false;
  const e: GameEvent = { type: "tankKilled", tank, by, cause, x: t.x, y: t.y };
  return h.watch([e], s, ["a"]).map((x) => x.kind);
}
function newRound(): void {
  for (const t of s.tanks) t.alive = true;
  s.time = 0;
  h.watch([{ type: "roundStarted" }], s, ["a"]);
}

test("two kills within three seconds are a double, later ones are not", () => {
  expect(kill("a", "b")).toEqual([]);
  s.time = 2.9;
  expect(kill("a", "c")).toEqual(["double"]);
  newRound();
  kill("a", "b");
  s.time = 3.1;
  expect(kill("a", "c")).toEqual([]);
});

test("a kill from afar counts for bullets only", () => {
  const [, , , d] = s.tanks;
  if (d) d.x = 600;
  expect(kill("a", "d")).toEqual(["longShot"]);
  newRound();
  expect(kill("a", "d", "missile")).toEqual([]);
});

test("revenge is for people, on whoever got them in the round before", () => {
  kill("b", "a");
  newRound();
  expect(kill("a", "b")).toEqual(["revenge"]);
  newRound();
  kill("c", "d");
  newRound();
  expect(kill("d", "c")).toEqual([]);
});

test("the kill that decides the round is marked once; blowing oneself up earns no word", () => {
  expect(kill("b", "b")).toEqual([]);
  s.time = 10;
  kill("a", "c");
  s.time = 20;
  expect(kill("a", "d")).toEqual(["finalKill"]);
  expect(kill("a", "a")).toEqual([]);
});

test("a bullet that passes close by is a near miss, once, and only for the people here", () => {
  const pass = (y: number, owner = "b") => {
    const b: Bullet = { id: ++s.nextId, x: 60, y, vx: 300, vy: 0, owner, age: 1, dead: false };
    s.bullets = [b];
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      b.x += 5;
      seen.push(...h.watch([], s, ["a"]).map((x) => x.kind));
    }
    return seen;
  };
  expect(pass(120)).toEqual(["nearMiss"]);
  expect(pass(120)).toEqual([]);
  s.time = 5;
  expect(pass(140)).toEqual([]);
  expect(pass(120, "a")).toEqual([]);
  expect(pass(120)).toEqual(["nearMiss"]);
});

test("a highlight belongs to whoever did it", () => {
  kill("b", "c");
  const [, , , d] = s.tanks;
  const e = { type: "tankKilled", tank: "d", by: "b", cause: "bullet", x: 0, y: 0 } as const;
  if (d) d.alive = false;
  expect(h.watch([e], s, ["a"])).toMatchObject([{ kind: "double", by: "b" }]);
});
