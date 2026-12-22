/** Allows bursts of `burst` actions, refilled at `perSecond`. Times are in milliseconds. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  private readonly burst: number;
  private readonly perSecond: number;

  constructor(burst: number, perSecond: number, now: number) {
    this.burst = this.tokens = burst;
    this.perSecond = perSecond;
    this.last = now;
  }

  /** Whether one more action is allowed right now. */
  take(now: number): boolean {
    this.refill(now);
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }

  isFull(now: number): boolean {
    this.refill(now);
    return this.tokens >= this.burst;
  }

  private refill(now: number): void {
    const gained = (Math.max(0, now - this.last) / 1000) * this.perSecond;
    this.tokens = Math.min(this.burst, this.tokens + gained);
    this.last = now;
  }
}

const SWEEP_EVERY = 60_000;

/** Decides whether somebody may do something once more. */
export interface Limiter {
  take(key: string, now: number): boolean;
}

/** One bucket per key, for example per network address. Forgets keys that have been quiet. */
export class KeyedLimiter implements Limiter {
  private readonly buckets = new Map<string, TokenBucket>();
  private readonly perMinute: number;
  private sweptAt = 0;

  constructor(perMinute: number) {
    this.perMinute = perMinute;
  }

  take(key: string, now: number): boolean {
    if (now - this.sweptAt > SWEEP_EVERY) {
      this.sweptAt = now;
      for (const [k, b] of this.buckets) if (b.isFull(now)) this.buckets.delete(k);
    }
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new TokenBucket(this.perMinute, this.perMinute / 60, now);
      this.buckets.set(key, bucket);
    }
    return bucket.take(now);
  }

  get size(): number {
    return this.buckets.size;
  }
}
