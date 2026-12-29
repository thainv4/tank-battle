import { Client, CloseCode, type Room } from "@colyseus/sdk";
import {
  C2S,
  JOIN_ERROR,
  PROTOCOL_VERSION,
  ROOM_NAME,
  S2C,
  type InputWire,
  type JoinOptions,
  type LobbyState,
  type RoomSettings,
  type RoundInit,
  type SnapshotWire,
  type Welcome,
} from "@tank/protocol";
import type { TeamId } from "@tank/core";
import type { vi } from "../i18n/vi.ts";

export type ConnectRequest =
  | { kind: "quick" }
  | { kind: "create"; settings: RoomSettings }
  | { kind: "join"; code: string }
  /** Take back the seat after the page was reloaded. */
  | { kind: "resume"; token: string };

export interface Identity {
  name: string;
  token?: string;
  /** Wanted tank colour. */
  color?: string;
}

export interface Handlers {
  welcome: (you: string) => void;
  lobby: (lobby: LobbyState) => void;
  round: (round: RoundInit) => void;
  snapshot: (snapshot: SnapshotWire) => void;
  /** Round trip in ms. */
  ping: (ms: number) => void;
  /** The connection broke; `Connection` keeps trying to get it back. */
  dropped: () => void;
  /** Good for `resume`, until the next one comes. */
  token: (token: string) => void;
  /** It is over; `left`: because we wanted to. */
  closed: (left: boolean) => void;
}

export type ConnectError = keyof typeof vi.online.errors;

const PING_EVERY = 1000;
/** What Colyseus answers when a room does not exist, is full or already playing. */
const NO_SUCH_ROOM = [521, 522, 524];

/** The seat in a room. The only place that knows the networking library. */
export class Connection {
  private readonly room: Room;
  private readonly pinger;

  private constructor(room: Room, handlers: Handlers) {
    this.room = room;
    room.reconnection.minUptime = 0;
    // Buttons pressed while the line is dead mean nothing once it is back.
    room.reconnection.maxEnqueuedMessages = 0;
    room.onMessage(S2C.welcome, (m: Welcome) => {
      handlers.token(room.reconnectionToken);
      handlers.welcome(m.you);
    });
    room.onMessage(S2C.lobby, handlers.lobby);
    room.onMessage(S2C.round, handlers.round);
    room.onMessage(S2C.snapshot, handlers.snapshot);
    room.onMessage(S2C.pong, (sent: number) => {
      handlers.ping(performance.now() - sent);
    });
    room.onDrop(handlers.dropped);
    const ping = () => {
      if (!room.reconnection.isReconnecting) room.send(C2S.ping, performance.now());
    };
    ping();
    this.pinger = setInterval(ping, PING_EVERY);
    room.onLeave((code) => {
      clearInterval(this.pinger);
      handlers.closed(code === CloseCode.CONSENTED);
    });
  }

  /** Rejects with whatever the library throws; see `connectError`. */
  static async open(
    url: string,
    request: ConnectRequest,
    { name, token, color }: Identity,
    handlers: Handlers,
  ): Promise<Connection> {
    const client = new Client(url);
    const who: JoinOptions = {
      ...{ v: PROTOCOL_VERSION, name },
      ...(token ? { token } : {}),
      ...(color ? { color } : {}),
    };
    const join = (): Promise<Room> => {
      if (request.kind === "quick") return client.joinOrCreate(ROOM_NAME, { ...who, quick: true });
      if (request.kind === "create")
        return client.create(ROOM_NAME, { ...who, settings: request.settings });
      if (request.kind === "join") return client.joinById(request.code, who);
      return client.reconnect(request.token);
    };
    return new Connection(await join(), handlers);
  }

  start(): void {
    this.room.send(C2S.start);
  }

  chooseSide(side: TeamId): void {
    this.room.send(C2S.side, side);
  }

  chooseColor(color: string): void {
    this.room.send(C2S.color, color);
  }

  sendInput(input: InputWire): void {
    if (!this.room.reconnection.isReconnecting) this.room.send(C2S.input, input);
  }

  leave(): void {
    void this.room.leave();
  }
}

/** Why joining failed, in terms the player can do something about. */
export function connectError(error: unknown): ConnectError {
  const code = (error as { code?: unknown } | null)?.code;
  for (const [reason, value] of Object.entries(JOIN_ERROR))
    if (value === code) return reason as keyof typeof JOIN_ERROR;
  return typeof code === "number" && NO_SUCH_ROOM.includes(code) ? "notFound" : "unreachable";
}
