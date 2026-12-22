import { expect, test } from "vitest";
import { nextRandom, shuffle } from "./rng.ts";

test("same seed gives the same 1000 numbers, another seed does not", () => {
  const draw = (seed: number) => {
    const s = { rng: seed };
    return Array.from({ length: 1000 }, () => nextRandom(s));
  };
  expect(draw(42)).toEqual(draw(42));
  expect(draw(42)).not.toEqual(draw(43));
  expect(draw(42).every((n) => n >= 0 && n < 1)).toBe(true);
});

test("shuffle keeps every element", () => {
  const out = shuffle({ rng: 7 }, [1, 2, 3, 4, 5]);
  expect(out.toSorted()).toEqual([1, 2, 3, 4, 5]);
});
