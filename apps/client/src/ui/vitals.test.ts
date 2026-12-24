import { LOCK_TIME, noBuffs } from "@tank/core";
import { expect, test } from "vitest";
import { effectsOf } from "./vitals.ts";

test("effects come with the share of their time that is left", () => {
  const buffs = { ...noBuffs(), shield: 4, locked: LOCK_TIME, safe: 1 };
  expect(effectsOf({ buffs })).toMatchObject([
    { id: "shield", left: 0.5 },
    { id: "lock", left: 1 },
  ]);
  expect(effectsOf({ buffs: noBuffs() })).toEqual([]);
});
