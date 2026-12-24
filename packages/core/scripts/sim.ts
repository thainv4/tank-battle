import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  parseRecord,
  replayMatch,
  type ControlMode,
  type Difficulty,
  type MapStyle,
  type RulesId,
} from "../src/index.ts";
import { runBatch } from "./batch.ts";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== "--"),
  options: {
    rules: { type: "string", default: "arcade" },
    rounds: { type: "string", default: "200" },
    mode: { type: "string", default: "spin" },
    format: { type: "string", default: "ffa" },
    map: { type: "string", default: "mixed" },
    difficulty: { type: "string", default: "normal" },
    bots: { type: "string", default: "6" },
    seed: { type: "string", default: "1" },
    "no-items": { type: "boolean", default: false },
    json: { type: "boolean", default: false },
    replay: { type: "string" },
  },
});

function oneOf<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  const found = allowed.find((a) => a === value);
  if (!found) throw new Error(`--${name} must be one of: ${allowed.join(", ")}`);
  return found;
}
function int(name: string, value: string, min: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} must be an integer >= ${min}`);
  return n;
}

if (values.replay !== undefined) {
  const record = parseRecord(JSON.parse(readFileSync(values.replay, "utf8")));
  const { match, divergedAt, lastGoodTick } = replayMatch(record);
  const wins = Object.entries(match.wins).map(([id, n]) => `${id} ${n}`);
  console.log(
    `${record.ticks} ticks · round ${match.round} · champion ${match.champion ?? "none"}`,
    wins.length ? `· wins ${wins.join(", ")}` : "",
  );
  if (divergedAt === null) console.log("Replay matches the record.");
  else {
    const where = divergedAt - lastGoodTick > 1 ? `ticks ${lastGoodTick + 1}–` : "tick ";
    console.log(`Replay DIVERGES at ${where}${divergedAt}.`);
  }
  process.exit(divergedAt === null ? 0 : 1);
}

const started = performance.now();
const result = runBatch({
  rounds: int("rounds", values.rounds, 1),
  rules: oneOf<RulesId>("rules", values.rules, ["classic", "arcade"]),
  mode: oneOf("format", values.format, ["ffa", "teams", "ctf"]),
  control: oneOf<ControlMode>("mode", values.mode, ["spin", "spinrev", "free"]),
  map: oneOf<MapStyle>("map", values.map, ["maze", "mixed", "open"]),
  difficulty: oneOf<Difficulty>("difficulty", values.difficulty, ["easy", "normal", "hard"]),
  bots: values.format === "ffa" ? int("bots", values.bots, 2) : 4,
  seed: int("seed", values.seed, 0),
  items: !values["no-items"],
});

if (values.json) console.log(JSON.stringify(result, null, 2));
else {
  const pct = (n: number, of: number) => `${((100 * n) / (of || 1)).toFixed(1)}%`;
  console.table(
    result.bots.map((b) => ({
      bot: b.name,
      played: b.played,
      winRate: pct(b.wins, b.played),
      avgKills: (b.kills / (b.played || 1)).toFixed(2),
    })),
  );
  console.log(
    [
      `rounds ${result.rounds}`,
      `avg ${result.avgSeconds.toFixed(1)}s`,
      `kills/round ${result.avgKills.toFixed(2)}`,
      `pickups/round ${(result.pickups / result.rounds).toFixed(2)}`,
      `draws ${pct(result.draws, result.rounds)}`,
      `timeouts ${pct(result.timeouts, result.rounds)}`,
      `self-kills ${pct(result.selfKills, result.deaths)}`,
      `zone ${pct(result.zoneKills, result.deaths)}`,
      ...(values.format === "ffa"
        ? []
        : [
            `A wins ${pct(result.teams.A, result.teams.A + result.teams.B)} of the decided`,
            `captures/round ${(result.captures / result.rounds).toFixed(2)}`,
          ]),
      `took ${((performance.now() - started) / 1000).toFixed(1)}s`,
    ].join(" · "),
  );
}
