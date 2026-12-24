import { createGame, type PowerupId } from "@tank/core";
import { expect, test } from "vitest";
import type { GameView } from "../game/view.ts";
import { FirstTimes } from "./first-time.ts";

const state = createGame(
  {
    ...{ rules: "arcade", control: "spin", map: "open", difficulty: "normal", items: true },
    ...{ bots: 1, humans: [{ id: "p1", name: "p1", color: "red" }] },
  },
  1,
);
const view = { state, localIds: ["p1"] } as unknown as GameView;
const bot = state.tanks.find((t) => t.botId)?.id ?? "";
const take = (tank: string, powerup: PowerupId) =>
  ({ type: "pickupTaken", tank, powerup, x: 0, y: 0 }) as const;
function memory(first: string | null = null) {
  let text = first;
  return { getItem: () => text, setItem: (_: string, value: string) => void (text = value) };
}

test("every power-up is explained once, also after a reload", () => {
  const store = memory();
  const lessons = new FirstTimes(store);
  expect(lessons.watch([take("p1", "shield")], view)).toBe("shield");
  expect(lessons.watch([take("p1", "shield")], view)).toBeNull();
  expect(lessons.watch([take("p1", "mine")], view)).toBe("mine");
  expect(new FirstTimes(store).watch([take("p1", "mine")], view)).toBeNull();
});

test("what others take only matters when it turns the player's tank around", () => {
  const lessons = new FirstTimes(memory());
  expect(lessons.watch([take(bot, "shield")], view)).toBeNull();
  expect(lessons.watch([take(bot, "reverse")], view)).toBe("reversed");
  expect(lessons.watch([take("p1", "reverse")], view)).toBe("reverse");
});

test("two at once: the second one waits for the next time", () => {
  const lessons = new FirstTimes(memory());
  expect(lessons.watch([take("p1", "speed"), take("p1", "rapid")], view)).toBe("speed");
  expect(lessons.watch([take("p1", "rapid")], view)).toBe("rapid");
});

test.each(["{", '{"a":1}', "[1,null]"])("bad storage content %j is no obstacle", (raw) => {
  expect(new FirstTimes(memory(raw)).watch([take("p1", "heart")], view)).toBe("heart");
});
