import { ARENA, areFoes, type GameState, type PowerupId } from "@tank/core";
import type { HighlightKind } from "../game/highlights.ts";
import type { SessionEvent } from "../game/session.ts";
import { hiss, tone, type Voice } from "./voice.ts";

/** A short rising or falling tune: notes in Hz, one every `beat` seconds. */
const tune = (
  wave: OscillatorType,
  notes: readonly number[],
  beat: number,
  time: number,
  volume: number,
): Voice[] => notes.map((hz, i) => tone(wave, hz, hz, time, volume, i * beat));

/** Every sound effect of the game. */
const EFFECTS = {
  shoot: [tone("square", 520, 120, 0.12, 0.2), hiss("bandpass", 2400, 600, 0.07, 0.35)],
  scatter: [
    tone("square", 440, 90, 0.16, 0.19),
    hiss("bandpass", 1800, 400, 0.14, 0.46),
    hiss("highpass", 3000, 2000, 0.05, 0.15),
  ],
  impact: [tone("triangle", 900, 500, 0.04, 0.14), hiss("highpass", 3500, 2500, 0.03, 0.1)],
  clash: [tone("triangle", 2100, 1700, 0.14, 0.19), tone("triangle", 3170, 2900, 0.1, 0.11)],
  explosion: [
    hiss("lowpass", 1600, 90, 0.6, 0.5),
    tone("sine", 150, 32, 0.45, 0.36),
    tone("sawtooth", 120, 30, 0.3, 0.1),
  ],
  ownDeath: [
    hiss("lowpass", 2200, 60, 1, 0.6),
    tone("sine", 170, 26, 0.8, 0.45),
    tone("sawtooth", 420, 60, 0.7, 0.1, 0.05),
  ],
  /** On top of the explosion, when somebody at this device made it. */
  hit: tune("triangle", [988, 1319], 0.07, 0.14, 0.13),
  blast: [hiss("lowpass", 1100, 70, 0.75, 0.55), tone("sine", 110, 26, 0.6, 0.4)],
  minePlaced: [tone("square", 340, 300, 0.05, 0.11), tone("square", 220, 200, 0.07, 0.12, 0.08)],
  missileLaunched: [
    hiss("bandpass", 500, 2600, 0.45, 0.67),
    tone("sawtooth", 180, 620, 0.35, 0.17),
  ],
  missileExploded: [hiss("lowpass", 2000, 200, 0.25, 0.3), tone("sine", 200, 60, 0.2, 0.2)],
  gunLocked: tune("square", [1400, 1050], 0.06, 0.05, 0.11),
  shieldBlocked: [
    tone("sine", 1250, 620, 0.3, 0.16),
    tone("triangle", 1870, 930, 0.22, 0.09),
    hiss("highpass", 4000, 2500, 0.08, 0.06),
  ],
  wallCracked: [hiss("bandpass", 1500, 500, 0.1, 0.3), tone("square", 190, 110, 0.07, 0.07)],
  wallBroken: [
    hiss("lowpass", 1800, 220, 0.3, 0.42),
    tone("triangle", 150, 60, 0.18, 0.2),
    hiss("bandpass", 900, 400, 0.14, 0.2, 0.09),
  ],
  /** A life lost, but not the last. */
  tankHit: [hiss("lowpass", 1400, 250, 0.16, 0.3), tone("square", 320, 120, 0.16, 0.1)],
  ownHit: [
    hiss("lowpass", 1600, 200, 0.22, 0.4),
    ...tune("sawtooth", [440, 294], 0.09, 0.14, 0.13),
  ],
  pickupSpawned: [tone("sine", 480, 760, 0.09, 0.09)],
  /** Somebody else took a box. */
  taken: [tone("sine", 600, 850, 0.09, 0.14)],
  /** Somebody else's box did something to a tank at this device. */
  cursed: tune("sawtooth", [587, 466, 370], 0.09, 0.14, 0.11),
  refused: [tone("square", 180, 140, 0.13, 0.14)],
  zoneWarning: [0, 0.28, 0.56].flatMap((at) => [
    tone("square", 560, 420, 0.18, 0.07, at),
    tone("triangle", 280, 210, 0.18, 0.12, at),
  ]),
  zoneClosed: [hiss("lowpass", 500, 60, 1.1, 0.6), tone("sine", 70, 28, 0.9, 0.35)],
  waveStarted: tune("sawtooth", [392, 392, 587], 0.17, 0.2, 0.13),
  tankArrived: [tone("triangle", 760, 150, 0.2, 0.22), hiss("lowpass", 900, 150, 0.2, 0.32, 0.12)],
  /** Our tank has their flag; one of them has ours. */
  flagTaken: tune("square", [659, 880, 1109], 0.07, 0.12, 0.1),
  flagStolen: tune("sawtooth", [740, 554, 740, 554], 0.11, 0.12, 0.1),
  flagDropped: tune("triangle", [660, 440], 0.09, 0.16, 0.16),
  flagReturned: tune("sine", [523, 659, 784], 0.08, 0.18, 0.13),
  flagCaptured: tune("triangle", [659, 784, 988, 1319], 0.09, 0.24, 0.15),
  flagLost: tune("triangle", [494, 415, 330], 0.13, 0.24, 0.14),
  countdown: [tone("sine", 660, 660, 0.12, 0.25), tone("triangle", 1320, 1320, 0.06, 0.09)],
  go: [tone("sine", 990, 990, 0.32, 0.21), tone("triangle", 1485, 1485, 0.25, 0.1)],
  roundWon: tune("triangle", [523, 659, 784, 1047], 0.1, 0.22, 0.15),
  roundLost: tune("triangle", [440, 392, 330, 262], 0.15, 0.26, 0.14),
  draw: tune("triangle", [440, 440], 0.18, 0.2, 0.12),
  champion: [
    ...tune("triangle", [523, 523, 523, 698, 880, 784, 880, 1047], 0.13, 0.3, 0.15),
    ...tune("square", [262, 262, 262, 349, 440, 392, 440, 523], 0.13, 0.2, 0.04),
  ],
  click: [tone("triangle", 700, 520, 0.05, 0.18)],
} satisfies Record<string, readonly Voice[]>;

/** What your own box sounds like. */
const PICKUPS: Record<PowerupId, readonly Voice[]> = {
  shield: tune("sine", [523, 784, 1047], 0.06, 0.2, 0.13),
  rapid: tune("square", [660, 660, 660, 990], 0.05, 0.05, 0.1),
  speed: [tone("sawtooth", 300, 1200, 0.28, 0.13), tone("sine", 600, 1800, 0.28, 0.14)],
  mine: tune("square", [330, 247], 0.08, 0.09, 0.11),
  missile: [tone("sawtooth", 220, 660, 0.2, 0.08), tone("sine", 880, 880, 0.12, 0.1, 0.18)],
  scatter: tune("triangle", [660, 830, 990], 0.04, 0.12, 0.13),
  reverse: tune("triangle", [988, 740, 988, 740], 0.06, 0.08, 0.12),
  spinner: tune("sine", [659, 784, 988, 784, 988, 1319], 0.045, 0.08, 0.12),
  lock: tune("square", [1047, 1047], 0.09, 0.05, 0.11),
  heart: tune("sine", [659, 880, 1319], 0.08, 0.24, 0.14),
};

const HIGHLIGHTS: Record<HighlightKind, readonly Voice[]> = {
  double: tune("triangle", [660, 880, 1320], 0.09, 0.16, 0.14),
  revenge: tune("triangle", [440, 660, 880], 0.09, 0.16, 0.14),
  longShot: tune("triangle", [880, 1320], 0.09, 0.18, 0.14),
  nearMiss: [hiss("bandpass", 3200, 900, 0.18, 0.4), tone("sine", 1500, 900, 0.16, 0.14)],
  finalKill: [tone("sine", 90, 30, 1.1, 0.4), hiss("lowpass", 700, 60, 1, 0.3)],
};

export type CueId = keyof typeof EFFECTS | `pickup:${PowerupId}` | `highlight:${HighlightKind}`;

const prefixed = <K extends string, P extends string>(p: P, table: Record<K, readonly Voice[]>) =>
  Object.entries<readonly Voice[]>(table).map(([k, v]) => [`${p}:${k}`, v] as const);

export const CUES = Object.fromEntries([
  ...Object.entries(EFFECTS),
  ...prefixed("pickup", PICKUPS),
  ...prefixed("highlight", HIGHLIGHTS),
]) as Record<CueId, readonly Voice[]>;

/** Least seconds between two of the same kind; more would be nothing but noise. */
export const MIN_GAP: Partial<Record<CueId, number>> = {
  shoot: 0.045,
  scatter: 0.045,
  impact: 0.05,
  clash: 0.05,
  explosion: 0.04,
  pickupSpawned: 0.1,
};
/** These come so often that the same pitch every time would get on the nerves. */
export const VARIED: ReadonlySet<CueId> = new Set(["shoot", "scatter", "impact", "explosion"]);

export interface PlacedCue {
  id: CueId;
  /** -1 = left, 1 = right. */
  pan: number;
  /** Factor on the volume. */
  gain: number;
}

/** What the ears need to know about a game. */
export interface Scene {
  readonly state: GameState;
  /** Tanks driven from this device. */
  readonly localIds: readonly string[];
}

/** Things at the edge of the screen are not all the way in one ear: phones are held close. */
const WIDTH = 0.6;
/** Volume of other tanks next to you, and of those at the far end of the arena. */
const OTHERS = { near: 0.85, far: 0.35 };
/** For whoever only watches. */
const WATCHING = 0.7;

/** Translate what happened in one frame into sounds. */
export function cuesFor(events: readonly SessionEvent[], scene: Scene): PlacedCue[] {
  // The last round of a match gets one tune, not two.
  const decided = events.some((e) => e.type === "matchOver");
  return events.flatMap((e) => {
    if (decided && e.type === "roundOver") return [];
    const place = "x" in e ? placeOf(e, scene) : { pan: 0, gain: 1 };
    return idsOf(e, scene).map((id) => ({ id, ...place }));
  });
}

function idsOf(e: SessionEvent, { state, localIds }: Scene): CueId[] {
  switch (e.type) {
    case "shoot": {
      const shooter = state.tanks.find((t) => t.id === e.tank);
      return [shooter && shooter.buffs.scatter > 0 ? "scatter" : "shoot"];
    }
    case "bulletImpact":
      return ["impact"];
    case "wallHit":
      return [e.left > 0 ? "wallCracked" : "wallBroken"];
    case "bulletClash":
      return ["clash"];
    case "mineExploded":
      return ["blast"];
    case "tankHit":
      if (localIds.includes(e.tank)) return ["ownHit"];
      return localIds.includes(e.by) ? ["tankHit", "hit"] : ["tankHit"];
    case "tankKilled": {
      if (localIds.includes(e.tank)) return ["ownDeath"];
      return localIds.includes(e.by) ? ["explosion", "hit"] : ["explosion"];
    }
    case "pickupTaken": {
      if (localIds.includes(e.tank)) return [`pickup:${e.powerup}`];
      const taker = state.tanks.find((t) => t.id === e.tank);
      const victims = state.tanks.filter((t) => t.alive && localIds.includes(t.id));
      const cursed = e.powerup === "reverse" && victims.some((t) => taker && areFoes(t, taker));
      return [cursed ? "cursed" : "taken"];
    }
    // Another ghost's fumbling is nobody else's business.
    case "dropRefused":
      return localIds.includes(e.tank) ? ["refused"] : [];
    // `side` is the one whose flag it is.
    case "flagTaken":
      return [isOurs(e.side, state, localIds) ? "flagStolen" : "flagTaken"];
    case "flagCaptured":
      return [isOurs(e.side, state, localIds) ? "flagLost" : "flagCaptured"];
    case "roundOver":
      if (e.outcome === "win")
        return [isOurs(e.winner, state, localIds) ? "roundWon" : "roundLost"];
      return [e.outcome === "fallen" ? "roundLost" : "draw"];
    case "matchOver":
      return [isOurs(e.winner, state, localIds) ? "champion" : "roundLost"];
    case "roundStarted":
      return [];
    default:
      return [e.type];
  }
}

/** Whether to be happy about this winner; whoever only watches is happy about everybody. */
function isOurs(side: string | null, state: GameState, localIds: readonly string[]): boolean {
  if (!localIds.length) return true;
  return state.tanks.some((t) => t.side === side && localIds.includes(t.id));
}

function placeOf(
  e: Extract<SessionEvent, { x: number }>,
  { state, localIds }: Scene,
): Pick<PlacedCue, "pan" | "gain"> {
  const pan = Math.max(-1, Math.min(1, (e.x / ARENA.width) * 2 - 1)) * WIDTH;
  if ("tank" in e && e.tank !== null && localIds.includes(e.tank)) return { pan, gain: 1 };
  const ears = state.tanks.filter((t) => (t.alive || t.ghost) && localIds.includes(t.id));
  if (!ears.length) return { pan, gain: WATCHING };
  const distance = Math.min(...ears.map((t) => Math.hypot(t.x - e.x, t.y - e.y)));
  const far = Math.min(1, distance / ARENA.width);
  return { pan, gain: OTHERS.near + (OTHERS.far - OTHERS.near) * far };
}
