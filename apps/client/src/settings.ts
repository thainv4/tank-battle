import type {
  ControlMode,
  Difficulty,
  GameConfig,
  GameMode,
  HumanSpec,
  MapStyle,
} from "@tank/core";
import { TEAMS } from "@tank/core";
import { TEAM_SIZE } from "@tank/protocol";
import { vi } from "./i18n/vi.ts";
import { PLAYERS } from "./theme.ts";
import type { Option, Value } from "./ui/options.ts";

export type Mode = "watch" | "solo" | "duo";
export interface Settings {
  format: GameMode;
  control: ControlMode;
  mode: Mode;
  map: MapStyle;
  bots: number;
  difficulty: Difficulty;
  items: boolean;
  /** Round wins needed to take the match; 0 = endless. */
  target: number;
  /** Master switch, the button in the game. */
  sound: boolean;
  /** Volume: 0 = silent, 1 = low, 2 = high. */
  effects: number;
  music: number;
}

export const DEFAULTS: Settings = {
  format: "ffa",
  control: "spin",
  mode: "watch",
  map: "mixed",
  bots: 6,
  difficulty: "normal",
  items: true,
  target: 0,
  sound: true,
  effects: 2,
  music: 1,
};

type OptionKey = Exclude<keyof Settings, "sound">;

/** Drives both the menu and the validation of stored settings. */
export const OPTIONS: Option<OptionKey>[] = [
  { key: "format", label: vi.settings.format, choices: Object.entries(vi.format) },
  { key: "control", label: vi.settings.control, choices: Object.entries(vi.control) },
  { key: "mode", label: vi.settings.mode, choices: Object.entries(vi.mode) },
  { key: "map", label: vi.settings.map, choices: Object.entries(vi.map) },
  {
    key: "bots",
    label: vi.settings.bots,
    choices: [0, 1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]),
  },
  {
    key: "difficulty",
    label: vi.settings.difficulty,
    choices: Object.entries(vi.difficulty),
    short: true,
  },
  {
    key: "items",
    label: vi.settings.items,
    choices: [
      [true, vi.on],
      [false, vi.off],
    ],
    short: true,
  },
  {
    key: "target",
    label: vi.settings.target,
    choices: [[0, vi.endless], ...[3, 5, 10].map((n): [number, string] => [n, vi.rounds(n)])],
  },
  { key: "effects", label: vi.settings.effects, choices: volumes(), short: true },
  { key: "music", label: vi.settings.music, choices: volumes(), short: true },
];

function volumes(): Option["choices"] {
  return vi.volume.map((name, level) => [level, name]);
}

/** Options that the others leave without a meaning. */
export function hiddenOptions({ format }: Settings): OptionKey[] {
  if (format === "survival") return ["mode", "map", "bots", "difficulty", "items", "target"];
  return format === "teams" ? ["bots"] : [];
}

/** The settings a match is played with: survival decides most of them, so that records compare. */
export function effective(s: Settings): Settings {
  if (s.format !== "survival") return s;
  const { map, difficulty, items } = DEFAULTS;
  return { ...s, mode: "solo", map, difficulty, items, target: 0, bots: 0 };
}

/** The settings as the menu shows them: whatever is muted has no volume. */
export function shown(s: Settings): Settings {
  return s.sound ? s : { ...s, effects: 0, music: 0 };
}

/** Choose something in the menu. Whoever turns up a volume wants to hear it, muted or not. */
export function choose(s: Settings, key: OptionKey, value: Value): Settings {
  const louder = (key === "effects" || key === "music") && value !== 0;
  // `OPTIONS` pairs each key with values of its own type.
  return { ...s, [key]: value, sound: s.sound || louder };
}

const STORAGE_KEY = "tank.settings.v1";

/** Keep only known keys holding allowed values; anything else falls back to the default. */
export function parseSettings(raw: string | null): Settings {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    data = null;
  }
  if (typeof data !== "object" || data === null) return { ...DEFAULTS };
  const source = data as Record<string, unknown>;
  const valid = OPTIONS.filter((o) => o.choices.some(([v]) => v === source[o.key])).map((o) => [
    o.key,
    source[o.key],
  ]);
  return {
    ...DEFAULTS,
    ...(Object.fromEntries(valid) as Partial<Settings>),
    ...(typeof source.sound === "boolean" ? { sound: source.sound } : {}),
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULTS }; // storage blocked
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked: settings simply will not persist.
  }
}

const HUMANS: Record<Mode, HumanSpec[]> = {
  watch: [],
  solo: [{ id: "p1", name: vi.you, color: PLAYERS.p1 }],
  duo: [
    { id: "p1", name: vi.player(1), color: PLAYERS.p1 },
    { id: "p2", name: vi.player(2), color: PLAYERS.p2 },
  ],
};
/** Watching needs at least two bots to have a fight. */
const MIN_WATCH_BOTS = 2;

/** Translate menu settings into a core game config. */
export function toGameConfig(chosen: Settings): GameConfig {
  const s = effective(chosen);
  const teams = s.format === "teams";
  const people = HUMANS[s.mode];
  return {
    rules: "arcade",
    mode: s.format,
    control: s.control,
    map: s.map,
    difficulty: s.difficulty,
    items: s.items,
    bots: teams
      ? TEAMS.length * TEAM_SIZE - people.length
      : s.mode === "watch"
        ? Math.max(MIN_WATCH_BOTS, s.bots)
        : s.bots,
    // Two people at one device are on the same side.
    humans: teams ? people.map((h) => ({ ...h, side: TEAMS[0] })) : people,
    ghosts: s.mode === "duo",
  };
}
