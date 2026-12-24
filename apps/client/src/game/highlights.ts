import { isSpared, livingSides, TANK, type GameState, type Tank } from "@tank/core";
import type { SessionEvent } from "./session.ts";

export type HighlightKind = "double" | "revenge" | "longShot" | "nearMiss" | "finalKill";
/** A moment worth a word on the screen and a sound of its own. */
export interface Highlight {
  kind: HighlightKind;
  /** Tank that did it. */
  by: string;
  x: number;
  y: number;
}

/** Two kills within this many seconds make a double. */
const DOUBLE_TIME = 3;
const LONG_SHOT = 400;
/** A bullet that leaves again after coming this close to the hull was a near miss. */
const NEAR = TANK.radius + 14;
/** Seconds between two near misses, so that rapid fire does not fill the screen. */
const NEAR_PAUSE = 2;

/**
 * Finds the highlights of a match in its events and states. Only watches, so it works the same
 * for a game in this page and for one on a server.
 */
export class Highlights {
  private readonly lastKill = new Map<string, number>();
  /** Who destroyed whom, in this round and in the one before: victim → killer. */
  private killers = new Map<string, string>();
  private before = new Map<string, string>();
  /** Bullets that are close to a local tank right now. */
  private near = new Set<number>();
  private lastNear = -Infinity;
  private decided = false;

  /** Look at one frame: what happened, and the state after it. */
  watch(
    events: readonly SessionEvent[],
    state: GameState,
    localIds: readonly string[],
  ): Highlight[] {
    const out: Highlight[] = [];
    for (const e of events) {
      if (e.type === "roundStarted") this.startRound();
      if (e.type !== "tankKilled") continue;
      const kind = this.judge(e, state, localIds);
      if (kind) out.push({ kind, by: e.by, x: e.x, y: e.y });
      if (!this.decided && e.cause !== "forfeit" && isDecided(state)) {
        this.decided = true;
        out.push({ kind: "finalKill", by: e.by, x: e.x, y: e.y });
      }
    }
    out.push(...this.nearMisses(state, localIds));
    return out;
  }

  private startRound(): void {
    this.before = this.killers;
    this.killers = new Map();
    this.lastKill.clear();
    this.near.clear();
    this.lastNear = -Infinity;
    this.decided = false;
  }

  /** At most one word per kill: the rarest that fits. */
  private judge(
    { tank, by, cause, x, y }: Extract<SessionEvent, { type: "tankKilled" }>,
    state: GameState,
    localIds: readonly string[],
  ): HighlightKind | null {
    if (by === tank) return null;
    this.killers.set(tank, by);
    const last = this.lastKill.get(by) ?? -Infinity;
    this.lastKill.set(by, state.time);
    if (state.time - last <= DOUBLE_TIME) return "double";
    // Among bots somebody always has a score to settle; it only means something to people.
    if (localIds.includes(by) && this.before.get(by) === tank) return "revenge";
    const killer = state.tanks.find((t) => t.id === by);
    const far = killer?.alive && Math.hypot(killer.x - x, killer.y - y) >= LONG_SHOT;
    return cause === "bullet" && far ? "longShot" : null;
  }

  private nearMisses(state: GameState, localIds: readonly string[]): Highlight[] {
    const out: Highlight[] = [];
    const near = new Set<number>();
    for (const t of state.tanks) {
      if (!t.alive || !localIds.includes(t.id)) continue;
      for (const b of state.bullets) {
        if (b.owner === t.id || isSpared(state, t, b.owner)) continue;
        const [dx, dy] = [b.x - t.x, b.y - t.y];
        const leaving = dx * b.vx + dy * b.vy > 0;
        if (Math.hypot(dx, dy) < NEAR && !leaving) near.add(b.id);
        else if (this.near.has(b.id) && leaving && state.time - this.lastNear > NEAR_PAUSE) {
          this.lastNear = state.time;
          out.push({ kind: "nearMiss", by: t.id, x: t.x, y: t.y });
        }
      }
    }
    this.near = near;
    return out;
  }
}

const isDownOrBot = (t: Tank) => t.botId !== null || !t.alive;

/** Nobody is left to fight against. */
export function isDecided(state: GameState): boolean {
  // Between two waves there is nobody either, but more are coming.
  if (state.survival) return state.survival.lives <= 0 && state.tanks.every(isDownOrBot);
  if (state.ctf) return false; // flags decide, and everybody comes back
  return livingSides(state).size <= 1;
}
