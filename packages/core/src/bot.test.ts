import { expect, test } from "vitest";
import { botInput, withBots } from "./bot.ts";
import { BOTS } from "./data/bots.ts";
import { createGame } from "./simulate.ts";
import { runBatch } from "../scripts/batch.ts";

test("six bots play 200 rounds; at least 90% finish before the time limit", () => {
  const r = runBatch({
    rules: "arcade",
    rounds: 200,
    mode: "ffa",
    control: "spin",
    map: "mixed",
    difficulty: "normal",
    bots: 6,
    items: true,
    seed: 1,
  });
  expect(r.bots).toHaveLength(BOTS.length);
  expect(r.timeouts / r.rounds).toBeLessThanOrEqual(0.1);
  expect(r.bots.reduce((n, b) => n + b.wins, 0) + r.draws + r.timeouts).toBe(200);
});

test("withBots hands every bot to the AI, keeps explicit entries and leaves humans alone", () => {
  const s = createGame(
    {
      rules: "arcade",
      control: "spin",
      map: "mixed",
      difficulty: "normal",
      items: false,
      bots: 3,
      humans: [{ id: "p1", name: "A", color: "#fff" }],
    },
    1,
  );
  const [, first, second, third] = s.tanks.map((t) => t.id);
  if (!first || !second || !third) throw new Error("expected three bots");
  const mine = { move: true, fire: false, item: false };
  const inputs = { [first]: mine };
  const out = withBots(s, inputs);
  expect(out).toEqual({ [first]: mine, [second]: botInput, [third]: botInput });
  expect(inputs).toEqual({ [first]: mine });
});
