import { CTF } from "@tank/core";
import {
  DEFAULT_ROOM,
  parseName,
  parseRoomSettings,
  ROOM_CHOICES,
  type RoomSettings,
} from "@tank/protocol";
import { vi } from "./i18n/vi.ts";
import type { Option } from "./ui/options.ts";

/** What the online screen remembers. */
export interface OnlineSettings {
  name: string;
  room: RoomSettings;
}

const onOff = (value: boolean) => (value ? vi.on : vi.off);

/** The form for a new room, from the values the server accepts. */
export const ROOM_OPTIONS: Option<keyof RoomSettings>[] = [
  {
    key: "mode",
    label: vi.settings.format,
    choices: ROOM_CHOICES.mode.map((v) => [v, vi.format[v]]),
  },
  {
    key: "control",
    label: vi.settings.control,
    choices: ROOM_CHOICES.control.map((v) => [v, vi.control[v]]),
  },
  { key: "map", label: vi.settings.map, choices: ROOM_CHOICES.map.map((v) => [v, vi.map[v]]) },
  {
    key: "seats",
    label: vi.online.seats,
    choices: ROOM_CHOICES.seats.map((v) => [v, String(v)]),
  },
  { key: "bots", label: vi.online.fill, choices: ROOM_CHOICES.bots.map((v) => [v, onOff(v)]) },
  {
    key: "difficulty",
    label: vi.settings.difficulty,
    choices: ROOM_CHOICES.difficulty.map((v) => [v, vi.difficulty[v]]),
  },
  {
    key: "items",
    label: vi.settings.items,
    choices: ROOM_CHOICES.items.map((v) => [v, onOff(v)]),
  },
  {
    key: "target",
    label: vi.online.target,
    choices: ROOM_CHOICES.target.map((v) => [v, vi.rounds(v)]),
  },
];

/** Two against two decides these by itself. */
export function hiddenRoomOptions({ mode }: RoomSettings): (keyof RoomSettings)[] {
  if (mode === "ctf") return ["seats", "bots", "target"];
  return mode === "teams" ? ["seats", "bots"] : [];
}

/** One line that says what kind of room this is. */
export function describeRoom(s: RoomSettings): string {
  return [
    ...(s.mode === "ffa" ? [] : [vi.format[s.mode]]),
    vi.control[s.control],
    vi.map[s.map],
    s.items ? vi.online.items : vi.online.noItems,
    s.mode === "ctf" ? vi.ctf.goal(CTF.goal) : vi.online.firstTo(s.target),
  ].join(" · ");
}

const STORAGE_KEY = "tank.online.v1";

export function parseOnlineSettings(raw: string | null): OnlineSettings {
  let data: unknown = null;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    // Damaged: start over.
  }
  const { name, room } = (typeof data === "object" && data !== null ? data : {}) as Record<
    string,
    unknown
  >;
  return { name: parseName(name) ?? "", room: room ? parseRoomSettings(room) : DEFAULT_ROOM };
}

export function loadOnlineSettings(): OnlineSettings {
  try {
    return parseOnlineSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseOnlineSettings(null); // storage blocked
  }
}

export function saveOnlineSettings(s: OnlineSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked: it simply will not be remembered.
  }
}
