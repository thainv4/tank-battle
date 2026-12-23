import type { GameView } from "../game/view.ts";

/**
 * Seconds of play until the light around the tank is gone, and until the arrow is. The light goes
 * at once: during play, a circle around a tank stands for a power-up.
 */
const FADE = { light: 0.3, cue: 1.5 };
/** Seconds the arrow stays after the player's tank has landed in the middle of a round. */
export const ARRIVAL_CUE = 2;

export interface Spotlight {
  /** How much the arena around the player's tank is dimmed, and its plate shows, from 0 to 1. */
  dim: number;
  /** How clearly the big arrow and label point at the player's tank, from 0 to 1. */
  cue: number;
}

const OFF: Spotlight = { dim: 0, cue: 0 };

/**
 * How strongly to point out the tanks driven from this device: fully during the countdown, then
 * fading. `sinceArrival`: seconds since the player's tank last landed; infinite if it did not.
 */
export function spotlight(
  { phase, localIds, state }: Pick<GameView, "phase" | "localIds"> & { state: { time: number } },
  sinceArrival = Infinity,
): Spotlight {
  if (!localIds.length || phase === "over") return OFF;
  if (phase === "count") return { dim: 1, cue: 1 };
  const left = (fade: number) => Math.max(0, 1 - state.time / fade);
  // Full for most of its time, then gone within the last half second.
  const arrival = Math.min(1, Math.max(0, (ARRIVAL_CUE - sinceArrival) * 2));
  return { dim: left(FADE.light), cue: Math.max(Math.min(1, left(FADE.cue) * 2), arrival) };
}
