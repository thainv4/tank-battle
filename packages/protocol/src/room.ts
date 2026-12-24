import {
  hasTeams,
  type ControlMode,
  type Difficulty,
  type GameMode,
  type MapStyle,
} from "@tank/core";

/** What the creator of a room chooses. */
export interface RoomSettings {
  mode: Exclude<GameMode, "survival">;
  control: ControlMode;
  map: MapStyle;
  difficulty: Difficulty;
  items: boolean;
  /** Tanks in the arena, players and bots together. */
  seats: number;
  /** Fill the seats nobody took with bots. */
  bots: boolean;
  /** Round wins needed to take the match. */
  target: number;
}

/** Allowed values; the menu of the client is built from the same table. */
export const ROOM_CHOICES = {
  mode: ["ffa", "teams", "ctf"],
  control: ["spin", "spinrev", "free"],
  map: ["maze", "mixed", "open"],
  difficulty: ["easy", "normal", "hard"],
  items: [true, false],
  seats: [2, 3, 4, 5, 6],
  bots: [true, false],
  target: [1, 3, 5, 10],
} as const satisfies { [K in keyof RoomSettings]: readonly RoomSettings[K][] };

/** Tanks on each side of a team game. */
export const TEAM_SIZE = 2;

/** Settings of every quick match. */
export const DEFAULT_ROOM: RoomSettings = {
  mode: "ffa",
  control: "spin",
  map: "mixed",
  difficulty: "normal",
  items: true,
  seats: 6,
  bots: true,
  target: 3,
};

/** Keep only known keys holding allowed values; anything else falls back to the default. */
export function parseRoomSettings(raw: unknown): RoomSettings {
  if (typeof raw !== "object" || raw === null) return { ...DEFAULT_ROOM };
  const source = raw as Record<string, unknown>;
  const valid = Object.entries(ROOM_CHOICES)
    .filter(([key, choices]) => (choices as readonly unknown[]).includes(source[key]))
    .map(([key]) => [key, source[key]]);
  const settings = { ...DEFAULT_ROOM, ...(Object.fromEntries(valid) as Partial<RoomSettings>) };
  if (!hasTeams(settings.mode)) return settings;
  // Two against two is always complete, and with flags one long round is the match.
  const full = { ...settings, seats: 2 * TEAM_SIZE, bots: true };
  return settings.mode === "ctf" ? { ...full, target: 1 } : full;
}

/** Letters of a room code: no I, O or L, which are easily mistaken for digits. */
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 4;

/** Turn what a player typed into a room code; null when it cannot be one. */
export function parseRoomCode(raw: string): string | null {
  const code = raw.toUpperCase().replace(/[\s-]/g, "");
  return new RegExp(`^[${CODE_LETTERS}]{${CODE_LENGTH}}$`).test(code) ? code : null;
}

export const NAME_MAX = 16;

/** A name that is safe to show to others; null when nothing usable is left. */
export function parseName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // Control characters, invisible formatting (direction overrides!) and unassigned code points.
  const text = raw
    .slice(0, 200)
    .normalize("NFC")
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(text).slice(0, NAME_MAX).join("").trim() || null;
}
