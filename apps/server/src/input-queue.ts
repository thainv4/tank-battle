import type { TankInput } from "@tank/core";
import { TICK_RATE, type TimedInput } from "@tank/protocol";

const IDLE: TankInput = { move: false, fire: false, item: false };
/** How far ahead an input may be scheduled, in ticks. */
const MAX_LEAD = TICK_RATE / 2;
/** More waiting inputs than this are not something a person produces. */
const MAX_WAITING = 32;

/**
 * Inputs of one player, waiting for the tick they were meant for. Late ones apply as soon as
 * possible but one per tick, so that a quick tap that arrives in one bunch is not swallowed.
 */
export class InputQueue {
  /** Sequence number of the last input that took effect. */
  ack = 0;
  /** Sequence number of the last input that arrived. */
  lastSeq = 0;
  private held = IDLE;
  private waiting: TimedInput[] = [];

  push(next: TimedInput, now: number): void {
    if (next.seq <= this.lastSeq || this.waiting.length >= MAX_WAITING) return;
    this.lastSeq = next.seq;
    this.waiting.push({ ...next, tick: Math.min(next.tick, now + MAX_LEAD) });
  }

  /** What the player does during `tick`. */
  take(tick: number): TankInput {
    const next = this.waiting[0];
    if (next && next.tick <= tick) {
      this.waiting.shift();
      this.held = next.input;
      this.ack = next.seq;
    }
    return this.held;
  }

  /** Let go of all buttons, for example because the connection dropped. */
  release(): void {
    this.held = IDLE;
    this.waiting = [];
  }
}
