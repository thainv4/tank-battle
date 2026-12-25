import {
  damageWall,
  predictTank,
  type GameConfig,
  type Maze,
  type Tank,
  type TankInput,
} from "@tank/core";
import type { Snapshot, TimedInput } from "@tank/protocol";
import type { Pose } from "../game/view.ts";

/** The part of the settings that decides how a tank moves. */
type Handling = Pick<GameConfig, "control" | "rules">;

const IDLE: TankInput = { move: false, fire: false, item: false };
/** Furthest look into the future, in ticks. Beyond that the connection is too poor to guess. */
const MAX_AHEAD = 45;
/** Corrections by the server fade in over this time constant, in seconds. */
const BLEND = 0.08;
/** Errors above this many px are not smoothed: the tank really is somewhere else. */
const SNAP = 60;

/**
 * Shows the own tank where it will be once the server has received the current buttons, so that it
 * reacts at once. Every snapshot is the new truth; inputs sent since are played again on top.
 */
export class Predictor {
  private readonly handling: Handling;
  /** Of its own: here a wall falls with the newest snapshot, on the screen a moment later. */
  readonly maze: Maze;
  /** Inputs the server had not confirmed yet, plus the last confirmed one. */
  private sent: TimedInput[] = [];
  private base: { tick: number; from: number; ack: number; tank: Tank } | null = null;
  private error: Pose = { x: 0, y: 0, a: 0 };
  private now = 0;

  /** `before`: the predictor of the previous round; buttons stay held from one to the next. */
  constructor(handling: Handling, maze: Maze, before?: Predictor) {
    this.handling = handling;
    this.maze = maze;
    if (before) this.sent = [...before.sent];
  }

  send(input: TimedInput): void {
    this.sent.push(input);
  }

  /** Take over the server's view of the own tank, `index` in the snapshot. */
  correct(snapshot: Snapshot, index: number, own: Tank): void {
    const truth = snapshot.tanks[index];
    // With the old walls, so that the way through a new gap is smoothed as well.
    const before = this.base && this.run(this.now);
    for (const { edge, left } of snapshot.walls)
      if (this.maze.bricks[edge] !== left) damageWall(this.maze, edge, left);
    if (!truth || snapshot.phase === "over" || !(truth.alive || truth.ghost)) {
      this.base = null;
      // Whoever comes back does so somewhere else: nothing to smooth.
      this.error = { x: 0, y: 0, a: 0 };
      return;
    }
    const ack = snapshot.acks[index] ?? 0;
    this.sent = this.sent.filter((s) => s.seq >= ack);
    const tank = { ...own, ...truth, buffs: { ...truth.buffs } };
    // Nobody moves before the countdown is over.
    const from = snapshot.tick + (snapshot.phase === "count" ? snapshot.countdown : 0);
    this.base = { tick: snapshot.tick, from, ack, tank };
    const after = this.run(this.now);
    if (!before || !after) return;
    this.error.x += before.x - after.x;
    this.error.y += before.y - after.y;
    this.error.a += before.a - after.a;
    if (Math.hypot(this.error.x, this.error.y) > SNAP) this.error = { x: 0, y: 0, a: 0 };
  }

  /** Pose to draw at server tick `tick`, or null when there is nothing to predict. */
  pose(tick: number, seconds: number): Pose | null {
    this.now = tick;
    const p = this.run(tick);
    if (!p) return null;
    const fade = Math.exp(-seconds / BLEND);
    this.error.x *= fade;
    this.error.y *= fade;
    this.error.a *= fade;
    return { x: p.x + this.error.x, y: p.y + this.error.y, a: p.a + this.error.a };
  }

  private run(tick: number): Pose | null {
    const { base } = this;
    if (!base) return null;
    const { item, buffs } = base.tank;
    const t: Tank = { ...base.tank, buffs: { ...buffs }, item: item && { ...item } };
    const waiting = this.sent.filter((s) => s.seq > base.ack);
    let held = this.sent.find((s) => s.seq === base.ack)?.input ?? IDLE;
    // The server has seen this press already: only a new one uses an item.
    t.itemHeld = held.item;
    const end = Math.min(tick, base.tick + MAX_AHEAD);
    let last: Pose = t;
    for (let i = base.tick + 1; i < end + 1; i++) {
      // The server applies one waiting input per tick as well.
      if ((waiting[0]?.tick ?? Infinity) <= i) held = waiting.shift()?.input ?? held;
      last = { x: t.x, y: t.y, a: t.a };
      if (i > base.from) predictTank(t, held, this.handling, this.maze.walls);
    }
    if (end <= base.tick) return { x: t.x, y: t.y, a: t.a };
    const part = end - Math.floor(end) || 1;
    return {
      x: last.x + (t.x - last.x) * part,
      y: last.y + (t.y - last.y) * part,
      a: last.a + (t.a - last.a) * part,
    };
  }
}
