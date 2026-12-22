import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MatchRecord } from "@tank/core";

/** Keeps the record of a finished match for later inspection. */
export type SaveRecord = (matchId: string, record: MatchRecord) => Promise<void>;

/**
 * Write records as `<time>-<match id>.json` and keep the newest `limit` of them. Replay one with
 * `pnpm sim -- --replay <file>`.
 */
export function recordSaver(dir: string, limit: number, now: () => Date): SaveRecord {
  if (!dir) return () => Promise.resolve();
  return async (matchId, record) => {
    await mkdir(dir, { recursive: true });
    const stamp = now().toISOString().replace(/[:.]/g, "-");
    await writeFile(join(dir, `${stamp}-${matchId}.json`), JSON.stringify(record));
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
    for (const old of files.slice(0, -limit)) await rm(join(dir, old), { force: true });
  };
}
