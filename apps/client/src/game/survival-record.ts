import type { ControlMode, GameState } from "@tank/core";

/** How far a run got: the wave it reached, then the tanks destroyed on the way. */
export interface Run {
  wave: number;
  kills: number;
}

const STORAGE_KEY = "tank.survival.v1";

export function runOf(state: GameState, me: string): Run {
  const kills = state.tanks.find((t) => t.id === me)?.kills ?? 0;
  return { wave: state.survival?.wave ?? 0, kills };
}

export function isBetter(a: Run, b: Run | null): boolean {
  return !b || a.wave > b.wave || (a.wave === b.wave && a.kills > b.kills);
}

/** Best run per control mode, as they are not equally hard. Kept on this device only. */
export function loadBest(control: ControlMode): Run | null {
  return read()[control] ?? null;
}

/** Keep the run if it is the best one so far. */
export function noteRun(control: ControlMode, run: Run): void {
  const all = read();
  if (!isBetter(run, all[control] ?? null)) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...all, [control]: run }));
  } catch {
    // Storage full or blocked: the record lasts as long as the page.
  }
}

function read(): Partial<Record<ControlMode, Run>> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof data !== "object" || data === null) return {};
    return Object.fromEntries(Object.entries(data).filter(([, run]) => isRun(run)));
  } catch {
    return {}; // blocked or damaged
  }
}

function isRun(raw: unknown): raw is Run {
  const { wave, kills } = (raw ?? {}) as Partial<Record<keyof Run, unknown>>;
  return Number.isInteger(wave) && Number.isInteger(kills);
}
