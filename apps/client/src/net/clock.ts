import { TICK_RATE } from "@tank/protocol";

const MS_PER_TICK = 1000 / TICK_RATE;
/** Arrivals older than this no longer count, so that the estimate follows a changing route. */
const WINDOW = 2000;
/** Largest correction per second of real time; bigger errors than `JUMP` are taken at once. */
const SLEW_PER_SECOND = 50;
const JUMP = 250;
const RTT_SMOOTHING = 0.25;

/**
 * Estimates the server's tick from the arrival of snapshots. The estimate is the newest tick that
 * could have arrived by now: the packets with the least delay set the pace, late ones do not.
 */
export class ServerClock {
  /** Round trip in ms, smoothed; null until the first measurement. */
  rtt: number | null = null;
  private samples: { at: number; offset: number }[] = [];
  private offset: number | null = null;
  private readAt = 0;

  observe(tick: number, now: number): void {
    this.samples.push({ at: now, offset: tick * MS_PER_TICK - now });
    this.samples = this.samples.filter((s) => now - s.at <= WINDOW);
  }

  observeRtt(ms: number): void {
    this.rtt = this.rtt === null ? ms : this.rtt + (ms - this.rtt) * RTT_SMOOTHING;
  }

  /** Newest tick that can have arrived at time `now` (fractional). Never jumps on small errors. */
  tick(now: number): number {
    if (!this.samples.length) return 0;
    const target = Math.max(...this.samples.map((s) => s.offset));
    if (this.offset === null || Math.abs(target - this.offset) > JUMP) this.offset = target;
    else {
      const step = (Math.max(0, now - this.readAt) / 1000) * SLEW_PER_SECOND;
      this.offset += Math.min(step, Math.max(-step, target - this.offset));
    }
    this.readAt = now;
    return (now + this.offset) / MS_PER_TICK;
  }

  /** Forget the past, for example after the connection was gone. */
  reset(): void {
    this.samples = [];
    this.offset = null;
  }
}
