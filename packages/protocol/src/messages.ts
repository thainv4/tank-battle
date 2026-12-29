import type { ControlMode, GameMode, MapStyle, RulesId, TeamId } from "@tank/core";
import type { Look } from "./looks.ts";
import type { MazeWire, SnapshotWire } from "./snapshot.ts";
import type { RoomSettings } from "./room.ts";

/** Raise when either side could no longer understand the other. */
export const PROTOCOL_VERSION = 8;
export const ROOM_NAME = "battle";

/** Server ticks per second, and how many of them pass between two snapshots (20 Hz). */
export const TICK_RATE = 60;
export const SNAPSHOT_EVERY = 3;
/** Seconds a player may be gone before losing the seat. */
export const RECONNECT_SECONDS = 20;

/** Client → server message types. */
export const C2S = {
  input: "i",
  start: "start",
  side: "side",
  color: "color",
  ping: "p",
} as const;
/** Server → client message types. */
export const S2C = {
  welcome: "welcome",
  lobby: "lobby",
  round: "round",
  snapshot: "s",
  pong: "p",
} as const;

/** Reasons for refusing to join, sent as the error code. */
export const JOIN_ERROR = {
  version: 4700,
  busy: 4701,
  tooFast: 4702,
  alreadyInRoom: 4703,
} as const;

export interface JoinOptions {
  v: number;
  name: string;
  /** Wanted tank colour, one of `TANK_COLORS`; whoever is in the room already keeps theirs. */
  color?: string;
  /** Access token of the account service; without it the player is anonymous. */
  token?: string;
  /** Quick match: join any public room, with the default settings. */
  quick?: boolean;
  /** Settings of a new private room. */
  settings?: RoomSettings;
}

/** Sent after joining and after every reconnect. */
export interface Welcome {
  /** Id of the receiver, in the lobby and as a tank. */
  you: string;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  color: string;
  /** Chosen side; null in a free-for-all. */
  side: TeamId | null;
  connected: boolean;
  rating: number | null;
  look: Look;
}

export interface LobbyState {
  code: string;
  quick: boolean;
  settings: RoomSettings;
  phase: "lobby" | "playing";
  /** Player allowed to start the match. */
  host: string | null;
  players: LobbyPlayer[];
  /** Seconds until a quick match starts by itself; null when it does not. */
  startsIn: number | null;
}

/** Everything that stays the same during a round. */
export interface RoundInit {
  /** Server tick at which the round begins. */
  tick: number;
  /** Set when the receiver joins an already running round again. */
  resumed: boolean;
  /** Number of the receiver's last input that arrived: a page that was reloaded counts on from it. */
  seq: number;
  round: number;
  target: number;
  wins: Record<string, number>;
  rules: RulesId;
  mode: GameMode;
  control: ControlMode;
  map: MapStyle;
  maze: MazeWire;
  /** Looks of the people, by tank id; who is missing here looks plain. */
  looks: Record<string, Look>;
  tanks: { id: string; name: string; color: string; side: string; botId: string | null }[];
}

export type { SnapshotWire };
