import { createServer } from "node:http";
import {
  createEndpoint,
  createRouter,
  defineRoom,
  defineServer,
  matchMaker,
  ServerError,
  type Server,
} from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { JOIN_ERROR, ROOM_NAME } from "@tank/protocol";
import { battleRoom, type Services } from "./battle-room.ts";
import type { Limiter } from "./rate-limit.ts";

/** Largest message a client may send; inputs take a dozen bytes, join options a few hundred. */
const MAX_PAYLOAD = 4096;
/** How long a shutdown waits for records and results to be stored, in ms. */
const SHUTDOWN_PATIENCE = 15_000;
const ADDRESS = "x-real-ip";

export interface AppOptions extends Services {
  /** Matchmaking requests per network address. */
  joins: Limiter;
  /** Private rooms one address may have open at the same time. */
  roomsPerAddress: number;
  /** Believe the address header, because a reverse proxy in front of us always sets it. */
  trustProxy: boolean;
}

const { controller } = matchMaker;
type InvokeMethod = (...args: Parameters<typeof controller.invokeMethod>) => Promise<unknown>;
const invokeMethod: InvokeMethod = controller.invokeMethod.bind(controller);

/** The game server, ready to `listen`. */
export function createApp(options: AppOptions): Server {
  // Plain HTTP statuses for refused joins instead of codes that proxies reserve for themselves.
  controller.standardHttpStatus = true;
  limitMatchmaking(options);

  const http = createServer();
  http.on("request", (req) => {
    // Runs before Colyseus looks at the request. It takes the address from this header only.
    if (!options.trustProxy || !req.headers[ADDRESS])
      req.headers[ADDRESS] = req.socket.remoteAddress ?? "";
  });
  const server = defineServer({
    greet: false,
    transport: new WebSocketTransport({ server: http, maxPayload: MAX_PAYLOAD }),
    rooms: { [ROOM_NAME]: defineRoom(battleRoom(options)) },
    routes: createRouter({
      health: createEndpoint("/health", { method: "GET" }, () => Promise.resolve({ ok: true })),
    }),
  });
  server.onShutdown(() => options.background.settle(SHUTDOWN_PATIENCE));
  return server;
}

/**
 * Count every matchmaking request, before any room is looked up: trying out room codes must cost
 * something even when no such room exists.
 */
function limitMatchmaking(options: AppOptions): void {
  const opened = new Map<string, Set<string>>();
  const limited: InvokeMethod = async (method, roomName, clientOptions, context) => {
    const address = context?.ip ?? "";
    if (!options.joins.take(address, performance.now()))
      throw new ServerError(JOIN_ERROR.tooFast, "too many requests");
    if (method !== "create") return invokeMethod(method, roomName, clientOptions, context);

    for (const [key, ids] of opened) {
      for (const id of ids) if (!roomExists(id)) ids.delete(id);
      if (!ids.size) opened.delete(key);
    }
    const mine = opened.get(address) ?? new Set();
    if (mine.size >= options.roomsPerAddress)
      throw new ServerError(JOIN_ERROR.tooFast, "too many open rooms");
    const seat = await invokeMethod(method, roomName, clientOptions, context);
    opened.set(address, mine.add((seat as { roomId: string }).roomId));
    return seat;
  };
  controller.invokeMethod = limited as typeof controller.invokeMethod;
}

function roomExists(id: string): boolean {
  // Typed as if it always found one.
  return (matchMaker.getLocalRoomById(id) as unknown) !== undefined;
}
