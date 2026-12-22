import { setTimeout as sleep } from "node:timers/promises";

/** Work nobody waits for, except the shutdown. Failures are logged. */
export class Background {
  private readonly running = new Set<Promise<void>>();
  private readonly log: (message: string, error: unknown) => void;

  constructor(log: (message: string, error: unknown) => void) {
    this.log = log;
  }

  /** `failure`: what to say when the work fails. */
  add(work: Promise<void>, failure: string): void {
    const guarded = work
      .catch((error: unknown) => {
        this.log(failure, error);
      })
      .finally(() => this.running.delete(guarded));
    this.running.add(guarded);
  }

  /** Wait until everything is done, but no longer than `ms`. */
  async settle(ms: number): Promise<void> {
    const timer = new AbortController();
    await Promise.race([
      Promise.all(this.running),
      sleep(ms, undefined, { signal: timer.signal }).catch(() => undefined),
    ]);
    timer.abort();
  }
}
