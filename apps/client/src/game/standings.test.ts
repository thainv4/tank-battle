import { createGame, type GameState } from "@tank/core";
import { beforeEach, expect, test } from "vitest";
import { Feats, standingsOf } from "./standings.ts";

let s: GameState;
let feats: Feats;
beforeEach(() => {
  s = createGame(
    {
      ...{ rules: "arcade", control: "spin", map: "open", difficulty: "normal", items: false },
      ...{ bots: 0, humans: ["a", "b", "c", "d"].map((id) => ({ id, name: id, color: "red" })) },
    },
    1,
  );
  feats = new Feats();
});
const set = (id: string, change: Partial<GameState["tanks"][number]>) => {
  const tank = s.tanks.find((t) => t.id === id);
  if (tank) Object.assign(tank, change);
};
const result = (winner: string | null) =>
  standingsOf(s, { a: 2 }, winner, feats).map((r) => [r.id, r.award]);

test("the winner comes first, the others by kills", () => {
  set("a", { kills: 0 });
  set("b", { kills: 1, alive: false });
  set("c", { kills: 2, alive: false });
  set("d", { kills: 0, alive: false });
  expect(result("a").map(([id]) => id)).toEqual(["a", "c", "b", "d"]);
  expect(standingsOf(s, { a: 2 }, "a", feats)[0]).toMatchObject({ wins: 2, alive: true });
});

test("one ace, if there is a clear one, and at most one award each", () => {
  set("b", { kills: 2 });
  feats.add({ by: "b", kind: "double" });
  feats.add({ by: "c", kind: "longShot" });
  feats.add({ by: "c", kind: "revenge" });
  feats.add({ by: "d", kind: "nearMiss" });
  expect(Object.fromEntries(result(null))).toEqual({
    ...{ a: null, b: "ace", c: "revenge", d: null },
  });
  set("a", { kills: 2 });
  expect(Object.fromEntries(result(null))).toMatchObject({ a: null, b: "double" });
});

test("winning with the last life is worth a word", () => {
  set("a", { lives: 1 });
  expect(result("a")[0]).toEqual(["a", "tough"]);
  set("a", { lives: 2 });
  expect(result("a")[0]).toEqual(["a", null]);
});
