import type { SessionEvent } from "./game/session.ts";

/** Milliseconds on, off, on… */
type Pattern = readonly number[];

/** What the hand that holds the device feels, if anything. */
export function patternFor(e: SessionEvent, localIds: readonly string[]): Pattern | null {
  const own = (id: string) => localIds.includes(id);
  switch (e.type) {
    case "shoot":
    case "missileLaunched":
    case "minePlaced":
      return own(e.tank) ? [12] : null;
    case "pickupTaken":
      return own(e.tank) ? [20] : null;
    case "shieldBlocked":
      return own(e.tank) ? [35] : null;
    case "tankHit":
      return own(e.tank) ? [70] : null;
    case "tankKilled":
      return own(e.tank) ? [90, 50, 160] : own(e.by) ? [45] : null;
    default:
      return null;
  }
}

const strength = (p: Pattern) => p.reduce((sum, ms) => sum + ms, 0);

/** A new pattern cuts off the one before, so of everything in a frame only the strongest counts. */
export function strongest(
  events: readonly SessionEvent[],
  localIds: readonly string[],
): Pattern | null {
  let best: Pattern | null = null;
  for (const e of events) {
    const pattern = patternFor(e, localIds);
    if (pattern && strength(pattern) > strength(best ?? [])) best = pattern;
  }
  return best;
}

/** Vibrate for what just happened. Devices that cannot, do nothing. */
export function vibrate(events: readonly SessionEvent[], localIds: readonly string[]): void {
  const pattern = strongest(events, localIds);
  if (pattern && "vibrate" in navigator) navigator.vibrate([...pattern]);
}
