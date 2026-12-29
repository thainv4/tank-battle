import {
  COUNTDOWN,
  DT,
  nextRound,
  MatchRecorder,
  type GameConfig,
  type GameState,
  type MatchEvent,
  type MatchRecord,
  type MatchState,
  type TankInput,
} from "@tank/core";
import type { Look } from "@tank/protocol";
import { toGameConfig, type Settings } from "../settings.ts";
import { isDecided } from "./highlights.ts";
import { poseKey, type GameView, type Pose } from "./view.ts";

/** Everything the screen reacts to: game events and the match flow, both from the core. */
export type SessionEvent = MatchEvent;

/** Length of one countdown number, in seconds. */
export const COUNT_BEAT = COUNTDOWN.beatTicks * DT;
/** Longest frame that is simulated; a longer hitch slows the game instead of freezing it. */
const MAX_FRAME = 0.1;
const FAST_FORWARD = 2.5;
/** The countdown waits at most this many seconds for the arena to be painted. */
const PATIENCE = 3;
/** The shot that decides a round is shown this much slower for this long, in real seconds. */
const SLOW_MOTION = { rate: 0.25, time: 0.5 };
/** Nobody replays these records here, so no time goes into fingerprints. */
const HASH_EVERY = 2 ** 31;

/**
 * Drives a core match in real time: fixed-step accumulator, pause, speed and
 * interpolation. The rules of the match itself live in the core.
 */
export class Session implements GameView {
  readonly match: MatchState;
  looks: Readonly<Record<string, Look>> = {};
  paused = false;
  speed = 1;
  /** Show the deciding shot in slow motion; off for people who want less movement. */
  slowMotion = true;
  /** Fraction of a step already elapsed, for interpolation. */
  alpha = 1;
  /** Poses before the latest step, keyed by `poseKey`. */
  readonly previous = new Map<string, Pose>();

  /** There is no arena on the screen yet: the countdown stops right after it has begun. */
  waiting = false;

  private waited = 0;
  private lag = 0;
  /** Real seconds of slow motion left. */
  private slow = 0;
  private readonly recorder: MatchRecorder;
  /** Happened outside `advance`, which has yet to report it. */
  private pending: SessionEvent[] = [];

  constructor(settings: Settings, seed: number, config: GameConfig = toGameConfig(settings)) {
    this.recorder = new MatchRecorder(config, settings.target, seed, HASH_EVERY);
    this.match = this.recorder.match;
  }

  get record(): MatchRecord {
    return this.recorder.record;
  }

  get state(): GameState {
    return this.match.game;
  }

  get phase(): MatchState["phase"] {
    return this.match.phase;
  }

  /** Seconds left in the countdown. */
  get countdown(): number {
    return this.match.countdown * DT;
  }

  /** Set once somebody has won the match. */
  get champion(): string | null {
    return this.match.champion;
  }

  get localIds(): readonly string[] {
    return this.match.config.humans.map((h) => h.id);
  }

  get humansDown(): boolean {
    const humans = this.state.tanks.filter((t) => !t.botId);
    return humans.length > 0 && humans.every((t) => !t.alive);
  }

  /** Somebody at this device flies on as a ghost, or is about to come back. */
  private get stillIn(): boolean {
    if (this.state.survival || this.state.ctf) return true;
    return this.state.tanks.some((t) => t.ghost);
  }

  get canSkip(): boolean {
    return this.phase === "play" && this.humansDown && !this.stillIn;
  }

  /**
   * Play the rest of the round at once, just as the bots would have. `advance` then reports the
   * result, without the noise of everything on the way there.
   */
  skip(): void {
    if (!this.canSkip) return;
    while (!this.roundOver())
      this.pending = this.recorder
        .step({})
        .filter((e) => e.type === "roundOver" || e.type === "matchOver");
    this.settle();
  }

  /** Move on to the next round, or to a new match once this one is decided. */
  nextRound(): void {
    nextRound(this.match);
    this.settle();
  }

  /** Drop what is left of the movement and time before a jump. */
  private settle(): void {
    this.paused = false;
    this.lag = 0;
    this.slow = 0;
    this.waited = 0;
    this.alpha = 1;
    this.previous.clear();
  }

  setPaused(paused: boolean): void {
    if (this.phase !== "over") this.paused = paused;
  }

  /** Advance by `seconds` of real time. `readInputs` is sampled once per simulation step. */
  advance(seconds: number, readInputs: () => Record<string, TankInput>): SessionEvent[] {
    const events = this.pending.splice(0);
    if (this.paused || this.phase === "over" || this.isHeld(seconds)) return events;
    // The countdown keeps its real-time pace; only the play itself is sped up.
    const rate =
      this.phase === "play"
        ? this.speed * (this.humansDown && !this.stillIn ? FAST_FORWARD : 1)
        : 1;
    this.lag += Math.min(seconds, MAX_FRAME) * (this.slow > 0 ? SLOW_MOTION.rate : rate);
    this.slow -= seconds;
    while (this.lag >= DT) {
      this.lag -= DT;
      if (this.phase === "play") this.rememberPoses();
      const news = this.recorder.step(readInputs());
      events.push(...news);
      if (this.roundOver()) {
        this.lag = 0;
        this.alpha = 1;
        return events;
      }
      // Whoever fast-forwards is not here for the drama.
      if (this.slowMotion && rate === 1 && this.isDecidedBy(news)) {
        this.slow = SLOW_MOTION.time;
        this.lag = 0;
      }
    }
    this.alpha = this.phase === "play" ? this.lag / DT : 1;
    return events;
  }

  /** The first step has to be made: it tells everybody else about the round. */
  private isHeld(seconds: number): boolean {
    const begun = this.match.countdown < COUNTDOWN.from * COUNTDOWN.beatTicks;
    if (!this.waiting || this.phase !== "count" || !begun) return false;
    this.waited += seconds;
    return this.waited < PATIENCE;
  }

  private isDecidedBy(events: readonly SessionEvent[]): boolean {
    return (
      this.state.endAt !== null &&
      events.some((e) => e.type === "tankKilled") &&
      isDecided(this.state)
    );
  }

  /** Re-reads the phase: TypeScript cannot see that `stepMatch` may have changed it. */
  private roundOver(): boolean {
    return this.match.phase === "over";
  }

  private rememberPoses(): void {
    this.previous.clear();
    // Whoever comes back does so somewhere else: that is no movement.
    for (const t of this.state.tanks)
      if (t.alive || t.ghost) this.previous.set(poseKey.tank(t.id), { x: t.x, y: t.y, a: t.a });
    for (const b of this.state.bullets)
      this.previous.set(poseKey.bullet(b.id), { x: b.x, y: b.y, a: 0 });
    for (const m of this.state.missiles)
      this.previous.set(poseKey.missile(m.id), { x: m.x, y: m.y, a: m.a });
  }
}

/** Position between the previous and the current step. Unknown keys (new objects) do not move. */
export function interpolate(previous: Pose | undefined, now: Pose, alpha: number): Pose {
  if (!previous) return { x: now.x, y: now.y, a: now.a };
  return {
    x: previous.x + (now.x - previous.x) * alpha,
    y: previous.y + (now.y - previous.y) * alpha,
    a: previous.a + (now.a - previous.a) * alpha,
  };
}
