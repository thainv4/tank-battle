import { describe, expect, test } from "vitest";
import { MatchRecorder, parseRecord, replayMatch, type MatchRecord } from "./record.ts";
import { nextRandom } from "./rng.ts";
import { hashState } from "./simulate.ts";
import type { ControlMode, GameConfig, TankInput } from "./types.ts";

const config = (control: ControlMode, bots = 3): GameConfig => ({
  rules: "arcade",
  control,
  map: "mixed",
  difficulty: "normal",
  items: true,
  ghosts: true,
  humans: [
    { id: "a", name: "A", color: "#fff" },
    { id: "b", name: "B", color: "#000" },
  ],
  bots,
});

/** Two button mashers; player b leaves at tick `dropAt`. */
function record(control: ControlMode, ticks: number, dropAt = Infinity) {
  const run = new MatchRecorder(config(control), 0, 11, 1);
  const rng = { rng: 5 };
  const inputs: Record<string, TankInput> = {};
  const hashes: string[] = [];
  for (let i = 1; i <= ticks; i++) {
    for (const id of ["a", "b"])
      if (nextRandom(rng) < 0.1)
        inputs[id] = {
          move: nextRandom(rng) < 0.5,
          fire: nextRandom(rng) < 0.5,
          item: nextRandom(rng) < 0.3,
          ...(control === "free" ? { angle: nextRandom(rng) * 6 } : {}),
        };
    run.step(inputs);
    if (i === dropAt) run.drop("b");
    hashes.push(hashState(run.match.game));
  }
  return { record: JSON.parse(JSON.stringify(run.record)) as MatchRecord, hashes, run };
}

describe("a recorded match", () => {
  test.each(["spin", "spinrev", "free"] as const)("replays identically (%s)", (control) => {
    const { record: rec, hashes, run } = record(control, 4000, 2500);
    expect(run.match.round).toBeGreaterThan(1);
    const replayed: string[] = [];
    const result = replayMatch(parseRecord(rec), (m) => replayed.push(hashState(m.game)));
    expect(result.divergedAt).toBeNull();
    expect(replayed).toEqual(hashes);
    expect(JSON.stringify(result.match)).toBe(JSON.stringify(run.match));
  });

  test("changing one input is reported at its tick", () => {
    const { record: rec } = record("spin", 600);
    const change = rec.inputs.find(([tick]) => tick > 200);
    if (!change) throw new Error("no input to change");
    change[2] = { ...change[2], move: !change[2].move };
    expect(replayMatch(rec)).toMatchObject({ divergedAt: change[0], lastGoodTick: change[0] - 1 });
  });

  test("only changes are stored, and nothing for bots", () => {
    const run = new MatchRecorder(config("spin"), 0, 1);
    const go: TankInput = { move: true, fire: false, item: false };
    for (let i = 0; i < 300; i++) run.step({ a: go });
    expect(run.record.inputs).toEqual([[1, "a", go]]);
    expect(run.record.hashes).toHaveLength(5);
  });

  test("somebody leaving before the first tick is replayed, too", () => {
    const run = new MatchRecorder(config("spin", 0), 1, 1);
    run.drop("a");
    expect(run.match.champion).toBe("b");
    expect(replayMatch(run.record).match.champion).toBe("b");
  });

  test("other rules or a broken file are refused", () => {
    const { record: rec } = record("spin", 10);
    expect(() => replayMatch({ ...rec, version: rec.version + 1 })).toThrow(/rules/);
    for (const bad of [null, 3, {}, { ...rec, inputs: 1 }, { ...rec, hashEvery: 0 }])
      expect(() => parseRecord(bad)).toThrow();
  });
});
