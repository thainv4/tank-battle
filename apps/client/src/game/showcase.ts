import type { MapStyle } from "@tank/core";
import { DEFAULTS, toGameConfig } from "../settings.ts";
import { Session, type SessionEvent } from "./session.ts";

/** Seconds from the end of a round to the next. */
const REST = 2.5;

/** Bots that fight behind the menu, one round after the other. Nobody is asked to press anything. */
export class Showcase {
  readonly session: Session;
  private rest = REST;

  constructor(map: MapStyle, seed: number) {
    const config = toGameConfig({ ...DEFAULTS, map });
    this.session = new Session(DEFAULTS, seed, { ...config, humans: [] });
  }

  /** Begin the round at once: a countdown would only make sense to somebody who plays. */
  start(): SessionEvent[] {
    const events: SessionEvent[] = [];
    while (this.session.phase === "count") events.push(...this.step(0.1));
    return events;
  }

  advance(seconds: number): SessionEvent[] {
    if (this.session.phase !== "over") return this.step(seconds);
    this.rest -= seconds;
    if (this.rest > 0) return [];
    this.rest = REST;
    this.session.nextRound();
    return this.start();
  }

  private step(seconds: number): SessionEvent[] {
    return this.session.advance(seconds, () => ({}));
  }
}
