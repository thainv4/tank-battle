import { expect, test } from "vitest";
import { placeNames, type NameTag } from "./names.ts";

const ARENA = { width: 880, height: 560 };
const tag = (id: string, x: number, y: number, own = false): NameTag => ({
  ...{ id, x, y, own },
  ...{ w: 60, h: 20, gap: 33 },
});
const sides = (tags: NameTag[], before?: Map<string, "above" | "below">) =>
  Object.fromEntries([...placeNames(tags, ARENA, before)].map(([id, p]) => [id, p.side]));

test("names go above their tanks, and below at the upper border", () => {
  expect(sides([tag("a", 200, 300), tag("b", 500, 30)])).toEqual({ a: "above", b: "below" });
});

test("a name stays inside the arena", () => {
  expect(placeNames([tag("a", 5, 300)], ARENA).get("a")?.left).toBe(4);
  expect(placeNames([tag("a", 878, 300)], ARENA).get("a")?.left).toBe(816);
});

test("of two names in one place the player's stays and the other moves", () => {
  const tags = [tag("bot", 300, 300), tag("me", 320, 305, true)];
  expect(sides(tags)).toEqual({ me: "above", bot: "below" });
});

test("no name covers the player's own tank", () => {
  const placed = placeNames([tag("bot", 300, 350), tag("me", 300, 300, true)], ARENA);
  expect(placed.get("bot")).toMatchObject({ side: "below", crowded: false });
});

test("where neither side is free, the name of the bot is marked", () => {
  const tags = [tag("a", 300, 300), tag("b", 310, 300), tag("c", 320, 300)];
  const crowded = [...placeNames(tags, ARENA)].filter(([, p]) => p.crowded).map(([id]) => id);
  expect(crowded).toEqual(["c"]);
});

test("a name only moves back up once there is some room", () => {
  const at = (x: number) => [tag("a", 300, 300), tag("b", x, 300)];
  const below = new Map([["b", "below"]] as const);
  expect(sides(at(363)).b).toBe("above");
  expect(sides(at(363), below).b).toBe("below");
  expect(sides(at(370), below).b).toBe("above");
});
