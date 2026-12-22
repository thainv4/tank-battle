import { expect, test } from "vitest";
import { isBetter } from "./survival-record.ts";

test("the wave counts first, then the tanks destroyed", () => {
  const best = { wave: 4, kills: 7 };
  expect(isBetter(best, null)).toBe(true);
  expect(isBetter({ wave: 5, kills: 0 }, best)).toBe(true);
  expect(isBetter({ wave: 4, kills: 8 }, best)).toBe(true);
  expect(isBetter({ wave: 4, kills: 7 }, best)).toBe(false);
  expect(isBetter({ wave: 3, kills: 99 }, best)).toBe(false);
});
