/** Seconds that are looked at together: the slower the device, the fewer frames that is. */
const SPAN = 1.5;
/** Fewer frames than this say nothing. */
const LEAST = 5;
/** A frame that takes longer than this, in seconds, is felt while driving. */
const SLOW = 1 / 40;
/** Browsers draw this rarely when the window is behind another one. */
const HIDDEN = 0.5;

/** This share of the frames has to be slow: a picture that stumbles now and then is no better. */
const SHARE = 0.25;

/**
 * Notices when a device cannot keep up. It takes many slow frames, as single long ones happen
 * everywhere: a new round being painted, another tab in front.
 */
export class Pace {
  /** How often things had to be made simpler so far. */
  level = 0;
  private times: number[] = [];
  private span = 0;

  /** `seconds` since the last frame. */
  add(seconds: number): void {
    if (seconds > HIDDEN) return;
    this.times.push(seconds);
    this.span += seconds;
    if (this.span < SPAN || this.times.length < LEAST) return;
    const slow = this.times.filter((time) => time > SLOW).length;
    const isSlow = slow >= this.times.length * SHARE;
    this.restart();
    if (isSlow) this.level++;
  }

  reset(): void {
    this.level = 0;
    this.restart();
  }

  private restart(): void {
    this.times = [];
    this.span = 0;
  }
}
