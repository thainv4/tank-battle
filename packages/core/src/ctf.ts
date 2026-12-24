import { DT, ROUND } from "./data/arena.ts";
import { BASES, CTF } from "./data/ctf.ts";
import { noBuffs } from "./data/powerups.ts";
import { maxLives } from "./lives.ts";
import { distance } from "./math.ts";
import { cellCenter } from "./maze.ts";
import { isTeamId, TEAMS, type TeamId } from "./sides.ts";
import type { CtfState, Flag, GameConfig, GameEvent, GameState, Tank } from "./types.ts";

type Point = Pick<Tank, "x" | "y">;

export function baseOf(side: TeamId): Point {
  return cellCenter(BASES[side].home);
}

export function otherTeam(side: TeamId): TeamId {
  return side === "A" ? "B" : "A";
}

export function isHome(flag: Flag): boolean {
  return flag.carrier === null && flag.left <= 0;
}

export function startCtf(): CtfState {
  const flag = (side: TeamId): Flag => ({ ...baseOf(side), carrier: null, left: 0 });
  return { score: { A: 0, B: 0 }, flags: { A: flag("A"), B: flag("B") }, respawns: [] };
}

/** Longest time a round takes, in seconds. */
export function timeLimitOf({ mode }: GameConfig): number {
  return mode === "ctf" ? CTF.timeLimit : ROUND.timeLimit;
}

/** The cell where a tank starts; `index`: its place among those of its side. */
export function startCellOf(side: TeamId, index: number): number {
  const { starts } = BASES[side];
  return starts[index % starts.length] as number;
}

/** The side that has more captures; null = even. */
export function leader({ score }: CtfState): TeamId | null {
  return score.A === score.B ? null : score.A > score.B ? "A" : "B";
}

export function isWon({ score }: CtfState): boolean {
  return TEAMS.some((side) => score[side] >= CTF.goal);
}

/** Move the flags along with the tanks, count captures and bring back who was destroyed. */
export function stepCtf(state: GameState, events: GameEvent[]): void {
  const { ctf } = state;
  if (!ctf || state.endAt !== null) return;
  for (const side of TEAMS) stepFlag(state, ctf, side, events);
  stepRespawns(state, ctf, events);
}

function stepFlag(state: GameState, ctf: CtfState, side: TeamId, events: GameEvent[]): void {
  const flag = ctf.flags[side];
  if (flag.carrier !== null) {
    const by = state.tanks.find((t) => t.id === flag.carrier);
    if (by) Object.assign(flag, { x: by.x, y: by.y });
    if (!by?.alive) {
      Object.assign(flag, { carrier: null, left: CTF.lies });
      events.push({ type: "flagDropped", side, x: flag.x, y: flag.y });
      return;
    }
    const foe = otherTeam(side);
    if (distance(by, baseOf(foe)) >= CTF.reach) return;
    ctf.score[foe]++;
    events.push({ type: "flagCaptured", side, tank: by.id, x: by.x, y: by.y });
    Object.assign(flag, baseOf(side), { carrier: null });
    return;
  }
  const near = state.tanks.filter((t) => t.alive && distance(t, flag) < CTF.reach);
  const lying = !isHome(flag);
  // Its own side comes first, so that the order of the tanks favours nobody.
  const friend = near.find((t) => t.side === side);
  if (lying) {
    flag.left -= DT;
    if (friend || flag.left <= 0) {
      Object.assign(flag, baseOf(side), { left: 0 });
      events.push({ type: "flagReturned", side, tank: friend?.id ?? null, x: flag.x, y: flag.y });
      return;
    }
  }
  const thief = near.find((t) => t.side !== side);
  if (!thief) return;
  Object.assign(flag, { x: thief.x, y: thief.y, carrier: thief.id, left: 0 });
  events.push({ type: "flagTaken", side, tank: thief.id, x: thief.x, y: thief.y });
}

function stepRespawns(state: GameState, ctf: CtfState, events: GameEvent[]): void {
  for (const t of state.tanks)
    if (!t.alive && !ctf.respawns.some((r) => r.id === t.id))
      ctf.respawns.push({ id: t.id, left: CTF.respawn });
  for (const r of ctf.respawns) {
    r.left -= DT;
    const t = state.tanks.find((o) => o.id === r.id);
    if (r.left > 0 || !t || !isTeamId(t.side)) continue;
    const { side } = t;
    const index = state.tanks.filter((o) => o.side === side).indexOf(t);
    const at = cellCenter(startCellOf(side, index));
    const lives = maxLives(state.config);
    Object.assign(t, { ...at, alive: true, lives, item: null, cooldown: 0, moving: false });
    t.buffs = { ...noBuffs(), safe: CTF.grace };
    events.push({ type: "tankArrived", tank: t.id, ...at });
  }
  ctf.respawns = ctf.respawns.filter((r) => r.left > 0);
}
