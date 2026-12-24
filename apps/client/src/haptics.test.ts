import { expect, test } from "vitest";
import { strongest } from "./haptics.ts";

const at = { x: 0, y: 0 };
const shot = (tank: string) => ({ type: "shoot", tank, ...at }) as const;
const kill = (tank: string, by: string) =>
  ({ type: "tankKilled", cause: "bullet", tank, by, ...at }) as const;

test("only what happens to, or is done by, the people at this device is felt", () => {
  expect(strongest([shot("p1")], ["p1"])).not.toBeNull();
  expect(strongest([shot("bot"), kill("bot", "other")], ["p1"])).toBeNull();
  expect(strongest([kill("bot", "p1")], ["p1"])).not.toBeNull();
  expect(strongest([], ["p1"])).toBeNull();
});

test("the strongest of a frame wins, whatever the order", () => {
  const lost = strongest([kill("p1", "bot")], ["p1"]);
  expect(strongest([shot("p1"), kill("p1", "bot")], ["p1"])).toEqual(lost);
  expect(strongest([kill("p1", "bot"), shot("p1")], ["p1"])).toEqual(lost);
});
