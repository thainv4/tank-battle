import type { Account, PlayerTotals } from "@tank/protocol";
import { expect, test } from "vitest";
import { newsOf, Progress } from "./progress.ts";

const totals = (matches: number, wins = 0, kills = 0, days = 1): PlayerTotals => ({
  ...{ matches, wins, kills, days },
});
const ids = (before: PlayerTotals, after: PlayerTotals) => newsOf(before, after).map((a) => a.id);

test("goals reached with this match come first, then the closest one", () => {
  expect(ids(totals(5, 0, 8), totals(6, 1, 11))).toEqual(["kills10", "wins1", "days3"]);
  expect(ids(totals(18, 0, 1), totals(19, 0, 2))).toEqual(["matches20"]);
});

function setUp(answers: (PlayerTotals | null)[]) {
  const shown: string[][] = [];
  const progress = new Progress(
    {
      current: () => Promise.resolve({ id: "me" } as Account),
      totals: () => {
        const next = answers.shift();
        return next ? Promise.resolve(next) : Promise.reject(new Error("offline"));
      },
    },
    (goals) => {
      if (goals.length) shown.push(goals.map((g) => g.id));
    },
    [0, 0, 0],
  );
  return { progress, shown };
}

test("waits until the match has been saved", async () => {
  const { progress, shown } = setUp([totals(1), totals(1), totals(2, 1)]);
  progress.begin();
  await progress.end();
  expect(shown).toEqual([["wins1", "days3"]]);
});

test("says nothing about a match that was left, or without the service", async () => {
  for (const answers of [[totals(1), totals(1), totals(1), totals(1)], [totals(1), null], [null]]) {
    const { progress, shown } = setUp(answers);
    progress.begin();
    await progress.end();
    expect(shown).toEqual([]);
  }
});

test("news about one match do not turn up during the next", async () => {
  const { progress, shown } = setUp([totals(1), totals(1), totals(2, 1)]);
  progress.begin();
  const late = progress.end();
  progress.begin();
  await late;
  expect(shown).toEqual([]);
});
