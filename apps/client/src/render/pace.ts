/** Frames that are looked at together: about a second and a half when all is well. */
const FRAMES = 90;
/** A frame that takes longer than this, in seconds, is felt while driving. */
const SLOW = 1 / 40;
/** Browsers draw this rarely when the window is behind another one. */
const HIDDEN = 0.5;

/**
 * Notices when a device cannot keep up. It goes by the middle frame of many, as single long ones
 * happen everywhere: a new round being painted, another tab in front.
 */
export class Pace {
  /** How often things had to be made simpler so far. */
  level = 0;
  private times: number[] = [];

  /** `seconds` since the last frame. */
  add(seconds: number): void {
    if (seconds > HIDDEN) return;
    this.times.push(seconds);
    if (this.times.length < FRAMES) return;
    const middle = this.times.sort((a, b) => a - b)[FRAMES / 2] ?? 0;
    this.times = [];
    if (middle > SLOW) this.level++;
  }

  reset(): void {
    this.level = 0;
    this.times = [];
  }
}
