import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import {
  hashState,
  MatchRecorder,
  nextRandom,
  type ControlMode,
  type GameMode,
  type MatchRecord,
  type TankInput,
} from "@tank/core";
import type * as Core from "@tank/core";
import { build } from "vite";

/** The core as a script that leaves its exports in `window.core`. */
async function bundleCore(): Promise<string> {
  const entry = fileURLToPath(new URL("../../../packages/core/src/index.ts", import.meta.url));
  const result = await build({
    ...{ configFile: false, logLevel: "error" },
    build: { write: false, lib: { entry, formats: ["iife"], name: "core" } },
  });
  const [bundle] = [result].flat();
  if (!bundle || !("output" in bundle)) throw new Error("nothing was built");
  return `${bundle.output[0].code};window.core = core;`;
}

/** Several rounds of bots and people who press buttons at random. */
function playMatch(control: ControlMode, mode: GameMode): { record: MatchRecord; hash: string } {
  const humans = (mode === "survival" ? ["a"] : ["a", "b"]).map((id) => ({
    id,
    name: id,
    color: "#fff",
  }));
  const run = new MatchRecorder(
    {
      ...{ rules: "arcade", control, map: "mixed", difficulty: "hard", items: true },
      ...{ mode, ghosts: true, bots: { ffa: 4, teams: 2, ctf: 2, survival: 0 }[mode], humans },
    },
    0,
    7,
  );
  const rng = { rng: 3 };
  const inputs: Record<string, TankInput> = {};
  for (let i = 0; i < 12_000; i++) {
    for (const { id } of humans)
      if (nextRandom(rng) < 0.08)
        inputs[id] = {
          move: nextRandom(rng) < 0.5,
          fire: nextRandom(rng) < 0.5,
          item: nextRandom(rng) < 0.3,
          ...(control === "free" ? { angle: (nextRandom(rng) * 2 - 1) * Math.PI } : {}),
        };
    run.step(inputs);
  }
  return { record: run.record, hash: hashState(run.match.game) };
}

declare global {
  interface Window {
    core: typeof Core;
  }
}

test("a match recorded in Node replays bit by bit in this browser", async ({ page }) => {
  await page.addScriptTag({ content: await bundleCore() });
  for (const [control, mode] of [
    ["spin", "ffa"],
    ["free", "ffa"],
    ["spin", "teams"],
    ["spin", "ctf"],
    ["spin", "survival"],
  ] as const) {
    const { record, hash } = playMatch(control, mode);
    const replayed = await page.evaluate((r) => {
      const { divergedAt, match } = window.core.replayMatch(r);
      return { divergedAt, round: match.round, hash: window.core.hashState(match.game) };
    }, record);
    expect(replayed).toMatchObject({ divergedAt: null, hash });
    expect(replayed.round).toBeGreaterThan(1);
  }
});
