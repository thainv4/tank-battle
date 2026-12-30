import { randomInt, randomUUID } from "node:crypto";
import { Room, ServerError, type Client } from "@colyseus/core";
import { hasTeams, isTankColor, isTeamId, PLAYER_COLORS, TEAMS, type TeamId } from "@tank/core";
import {
  C2S,
  CODE_LENGTH,
  CODE_LETTERS,
  DEFAULT_ROOM,
  JOIN_ERROR,
  parseInput,
  parseName,
  parseRoomSettings,
  PLAIN_LOOK,
  PROTOCOL_VERSION,
  RECONNECT_SECONDS,
  S2C,
  TEAM_SIZE,
  TICK_RATE,
  type AccessClaims,
  type LobbyState,
  type RoomSettings,
  type Welcome,
} from "@tank/protocol";
import type { VerifyToken } from "./auth.ts";
import type { Background } from "./background.ts";
import { OnlineMatch } from "./online-match.ts";
import { TokenBucket } from "./rate-limit.ts";
import type { SaveRecord } from "./records.ts";
import type { ReportResult } from "./reporter.ts";

/** Seconds a quick match waits for more players before it starts by itself. */
const QUICK_START = 15;
/** Seconds a room may sit in the lobby, or a match go on without anybody touching a button. */
const IDLE_LIMIT = { lobby: 15 * 60, match: 5 * 60 };
/** Messages per second: above the soft limit they are ignored, above the hard one it is goodbye. */
const SOFT_LIMIT = { burst: 60, perSecond: 40 };
const HARD_LIMIT = 150;
const NAMELESS = "Người chơi";

/** Everything a room needs from the outside. */
export interface Services {
  maxRooms: number;
  /** Takes over the storing of records and results. */
  background: Background;
  verify: VerifyToken;
  saveRecord: SaveRecord;
  report: ReportResult;
  log: (message: string, error?: unknown) => void;
}

interface Seat {
  id: string;
  name: string;
  color: string;
  side: TeamId | null;
  account: AccessClaims | null;
  connected: boolean;
  bucket: TokenBucket;
}

export interface RunningMatch {
  id: string;
  startedAt: Date;
  game: OnlineMatch;
}

/** The parts of a battle room that tests look at. */
export interface BattleRoomView extends Room {
  readonly quick: boolean;
  readonly settings: RoomSettings;
  readonly running: RunningMatch | null;
  /** One 60 Hz step; the room calls this by itself. */
  tick(): void;
}

/** Build the room class for a set of services; Colyseus itself creates the instances. */
export function battleRoom(services: Services): new () => BattleRoomView {
  /** Codes of the rooms in this process. */
  const codes = new Set<string>();

  return class BattleRoom extends Room {
    override maxMessagesPerSecond = HARD_LIMIT;
    settings: RoomSettings = DEFAULT_ROOM;
    quick = false;
    running: RunningMatch | null = null;
    /** By session id, in the order of joining: the first one is the host. */
    readonly seats = new Map<string, Seat>();
    /** Lobby ticks left until the automatic start; null = no automatic start. */
    private startsIn: number | null = null;
    private idle = 0;
    /** We are ending this ourselves: nobody is to blame for leaving an undecided match. */
    private closing = false;

    static override async onAuth(
      _token: string,
      options: unknown,
    ): Promise<{ account: AccessClaims | null }> {
      const { v, token } = asObject(options);
      if (v !== PROTOCOL_VERSION)
        throw new ServerError(JOIN_ERROR.version, "client and server versions differ");
      return { account: typeof token === "string" ? await services.verify(token) : null };
    }

    override async onCreate(options: unknown): Promise<void> {
      if (codes.size >= services.maxRooms) throw new ServerError(JOIN_ERROR.busy, "server is full");
      this.roomId = freeCode(codes);
      codes.add(this.roomId);
      const { quick, settings } = asObject(options);
      this.quick = quick === true;
      this.settings = this.quick ? DEFAULT_ROOM : parseRoomSettings(settings);
      this.maxClients = this.settings.seats;
      this.onMessage(C2S.input, (client, raw: unknown) => {
        const seat = this.allow(client);
        const input = seat && parseInput(raw);
        if (!input) return;
        this.idle = 0;
        this.running?.game.push(seat.id, input);
      });
      this.onMessage(C2S.start, (client) => {
        const seat = this.allow(client);
        if (seat && seat === this.host()) this.start();
      });
      this.onMessage(C2S.side, (client, raw: unknown) => {
        const seat = this.allow(client);
        if (!seat?.side || this.running || !isTeamId(raw) || this.sizeOf(raw) >= TEAM_SIZE) return;
        seat.side = raw;
        this.sendLobby();
      });
      this.onMessage(C2S.color, (client, raw: unknown) => {
        const seat = this.allow(client);
        if (!seat || this.running || !this.isFree(raw)) return;
        seat.color = raw;
        this.sendLobby();
      });
      this.onMessage(C2S.ping, (client, raw: unknown) => {
        if (this.allow(client) && typeof raw === "number") client.send(S2C.pong, raw);
      });
      this.setFixedTimestep(() => {
        this.tick();
      }, TICK_RATE);
      // No schema state: everything travels in our own messages. Only after the timestep is set,
      // or Colyseus starts a second timer that eats the time the timestep is waiting for.
      this.patchRate = null;
      if (!this.quick) await this.setPrivate(true);
    }

    override onJoin(
      client: Client,
      options: unknown,
      auth?: { account: AccessClaims | null },
    ): void {
      // A seat that was reserved just before the match began.
      if (this.running) throw new ServerError(JOIN_ERROR.busy, "match already running");
      const account = auth?.account ?? null;
      // Somebody who reloaded the page instead of coming back with the old connection.
      if (account)
        for (const [session, s] of this.seats)
          if (!s.connected && s.account?.sub === account.sub) this.seats.delete(session);
      const taken = [...this.seats.values()];
      if (account && taken.some((s) => s.account?.sub === account.sub))
        throw new ServerError(JOIN_ERROR.alreadyInRoom, "this account is already in the room");
      const index = PLAYER_COLORS.findIndex((_, i) => !taken.some((s) => s.id === `p${i + 1}`));
      const { color } = asObject(options);
      const seat: Seat = {
        id: `p${index + 1}`,
        name: account?.name ?? parseName(asObject(options).name) ?? NAMELESS,
        color: this.isFree(color) ? color : (PLAYER_COLORS.find((c) => this.isFree(c)) ?? ""),
        side: hasTeams(this.settings.mode) ? this.smallerSide() : null,
        account,
        connected: true,
        bucket: new TokenBucket(SOFT_LIMIT.burst, SOFT_LIMIT.perSecond, performance.now()),
      };
      this.seats.set(client.sessionId, seat);
      this.idle = 0;
      if (this.quick) this.startsIn ??= QUICK_START * TICK_RATE;
      client.send(S2C.welcome, { you: seat.id } satisfies Welcome);
      this.sendLobby();
    }

    override async onDrop(client: Client): Promise<void> {
      const seat = this.seats.get(client.sessionId);
      if (!seat) return;
      seat.connected = false;
      this.running?.game.release(seat.id);
      this.sendLobby();
      try {
        await this.allowReconnection(client, RECONNECT_SECONDS);
      } catch {
        // Did not come back in time; onLeave follows.
      }
    }

    override onReconnect(client: Client): void {
      const seat = this.seats.get(client.sessionId);
      if (!seat) {
        client.leave(); // the match started without them
        return;
      }
      seat.connected = true;
      client.send(S2C.welcome, { you: seat.id } satisfies Welcome);
      this.sendLobby();
      if (this.running) client.send(S2C.round, this.running.game.roundInit(seat.id));
    }

    override onLeave(client: Client): void {
      const seat = this.seats.get(client.sessionId);
      if (!seat) return;
      this.seats.delete(client.sessionId);
      if (!this.closing) this.running?.game.drop(seat.id);
      if (this.seats.size === 0) {
        this.startsIn = null;
        this.finish();
      } else this.sendLobby();
    }

    override onBeforeShutdown(): void {
      this.closing = true;
      super.onBeforeShutdown();
    }

    override onDispose(): void {
      this.finish();
      codes.delete(this.roomId);
    }

    override onUncaughtException(error: Error, method: string): void {
      if (error.cause instanceof ServerError) return; // we refused somebody on purpose
      services.log(`room ${this.roomId}: ${method} failed`, error);
    }

    tick(): void {
      if (++this.idle > (this.running ? IDLE_LIMIT.match : IDLE_LIMIT.lobby) * TICK_RATE) {
        this.idle = 0;
        this.closing = true;
        void this.disconnect();
        return;
      }
      if (this.running) {
        const frame = this.running.game.step();
        if (frame.round) this.broadcast(S2C.round, frame.round);
        if (frame.snapshot) this.broadcast(S2C.snapshot, frame.snapshot);
        if (frame.finished) {
          this.finish();
          if (this.quick) this.startsIn = QUICK_START * TICK_RATE;
          // Unlike `unlock`, this keeps a room locked in which every seat is taken.
          void this.setMatchmaking({ locked: false, maxClients: this.maxClients });
          this.idle = 0;
          this.sendLobby();
        }
        return;
      }
      if (this.startsIn !== null && --this.startsIn <= 0) {
        this.startsIn = null;
        this.start();
      }
    }

    private start(): void {
      if (this.running) return;
      const entrants = [...this.seats.values()]
        .filter((s) => s.connected)
        .map(({ id, name, color, side, account }) => ({
          ...{ id, name, color, side },
          userId: account?.sub ?? null,
          look: account?.look ?? PLAIN_LOOK,
        }));
      const tanks = this.settings.bots ? this.settings.seats : entrants.length;
      if (entrants.length === 0 || tanks < 2) return;
      for (const [session, seat] of this.seats) if (!seat.connected) this.seats.delete(session);
      this.startsIn = null;
      this.idle = 0;
      this.running = {
        id: randomUUID(),
        startedAt: new Date(),
        game: new OnlineMatch(
          this.settings,
          entrants,
          randomInt(2 ** 32),
          // Ghosts can favour a friend, so not where ratings are at stake.
          !this.quick,
        ),
      };
      void this.lock();
      this.sendLobby();
    }

    /** Close the books on the running match, whether it was decided or everybody left. */
    private finish(): void {
      const { running } = this;
      if (!running) return;
      this.running = null;
      services.background.add(
        services.saveRecord(running.id, running.game.record),
        `match ${running.id}: record not saved`,
      );
      if (this.closing && !running.game.decided) return;
      const result = running.game.result(running.id, this.quick, running.startedAt, new Date());
      if (!result.players.some((p) => p.userId !== null)) return;
      services.background.add(services.report(result), `match ${running.id}: result not reported`);
    }

    /** A colour that nobody in the room has, not even somebody whose connection is gone just now. */
    private isFree(color: unknown): color is string {
      return isTankColor(color) && ![...this.seats.values()].some((s) => s.color === color);
    }

    /** People on a side of a team game. */
    private sizeOf(side: TeamId): number {
      return [...this.seats.values()].filter((s) => s.side === side).length;
    }

    private smallerSide(): TeamId {
      const [first, second] = TEAMS;
      return this.sizeOf(second) < this.sizeOf(first) ? second : first;
    }

    private host(): Seat | null {
      for (const seat of this.seats.values()) if (seat.connected) return seat;
      return null;
    }

    /** The sender's seat, unless they are sending too much. */
    private allow(client: Client): Seat | null {
      const seat = this.seats.get(client.sessionId);
      return seat?.bucket.take(performance.now()) ? seat : null;
    }

    private sendLobby(): void {
      const lobby: LobbyState = {
        code: this.roomId,
        quick: this.quick,
        settings: this.settings,
        phase: this.running ? "playing" : "lobby",
        host: this.host()?.id ?? null,
        players: [...this.seats.values()].map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          side: s.side,
          connected: s.connected,
          rating: s.account?.rating ?? null,
          look: s.account?.look ?? PLAIN_LOOK,
        })),
        startsIn: this.startsIn === null ? null : Math.ceil(this.startsIn / TICK_RATE),
      };
      this.broadcast(S2C.lobby, lobby);
    }
  };
}

function asObject(raw: unknown): Record<string, unknown> {
  return typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
}

function freeCode(used: ReadonlySet<string>): string {
  for (;;) {
    let code = "";
    while (code.length < CODE_LENGTH) code += CODE_LETTERS.charAt(randomInt(CODE_LETTERS.length));
    if (!used.has(code)) return code;
  }
}
