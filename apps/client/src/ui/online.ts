import { hasTeams, TEAMS, type TeamId } from "@tank/core";
import {
  parseName,
  parseRoomCode,
  PLAIN_LOOK,
  TEAM_SIZE,
  type LobbyPlayer,
  type LobbyState,
} from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import type { ConnectError, Connection, ConnectRequest, Identity } from "../net/connection.ts";
import { SERVER_URL } from "../net/endpoints.ts";
import { OnlineSession } from "../net/online-session.ts";
import {
  describeRoom,
  hiddenRoomOptions,
  loadOnlineSettings,
  ROOM_OPTIONS,
  saveOnlineSettings,
} from "../online-settings.ts";
import { heroPicture, tankPicture, teamPicture } from "../render/art.ts";
import { PLAYERS, TEAM_COLORS } from "../theme.ts";
import { ColorPicker } from "./color-picker.ts";
import { byId, el, img } from "./dom.ts";
import { ICONS } from "./icons.ts";
import { OptionGroups } from "./options.ts";
import { showScreen } from "./screens.ts";

const SEAT_KEY = "tank.seat";

/** Who one may meet, on the card of the quick match. */
const MATES = [
  [TEAM_COLORS.A, "crab"],
  [PLAYERS.p2, "cat"],
  [PLAYERS.p1, "elephant"],
  [TEAM_COLORS.B, "dino"],
] as const;

export interface OnlineHost {
  /** Who is playing; `name` is what was typed into the form. */
  identify: (name: string) => Promise<Identity>;
  /** The room gave the person this colour, which they had asked for. */
  onColor: (color: string) => void;
  /** A match began on the server, or there is none any more. */
  onSession: (session: OnlineSession | null) => void;
  /** Round trip in ms, null while the connection is gone. */
  onPing: (ms: number | null) => void;
}

/** The screens for finding a room and waiting in it, and the life of the connection. */
export class Online {
  private readonly host: OnlineHost;
  private readonly code = byId("code") as HTMLInputElement;
  private readonly name = byId("name") as HTMLInputElement;
  private readonly groups;
  private settings = loadOnlineSettings();
  private connection: Connection | null = null;
  private session: OnlineSession | null = null;
  private lobby: LobbyState | null = null;
  private you = "";
  private readonly colors: ColorPicker;
  /** The colour asked for, until the room has decided. */
  private wanted: string | null = null;
  private startsAt: number | null = null;
  private busy = false;

  constructor(host: OnlineHost) {
    this.host = host;
    this.name.value = this.settings.name;
    this.groups = new OptionGroups(ROOM_OPTIONS, "room", (key, value) => {
      // `ROOM_OPTIONS` pairs each key with values of its own type.
      this.remember({ room: { ...this.settings.room, [key]: value } });
      this.showOptions();
    });
    this.showOptions();
    byId("roomOpts").replaceChildren(...this.groups.nodes);

    this.colors = new ColorPicker((color) => {
      this.wanted = color;
      byId("colorNote").textContent = "";
      this.connection?.chooseColor(color);
    });
    byId("lobbyColors").replaceChildren(this.colors.node);

    byId("mates").replaceChildren(
      ...MATES.map(([color, model]) => img(heroPicture(color, { ...PLAIN_LOOK, model }))),
    );
    for (const id of ["bOnlineBack", "bLeaveRoom"]) byId(id).innerHTML = ICONS.back;
    byId("bInvite").insertAdjacentHTML("afterbegin", ICONS.share);

    byId("bQuick").addEventListener("click", () => void this.open({ kind: "quick" }));
    byId("bCreate").addEventListener("click", () => {
      void this.open({ kind: "create", settings: this.settings.room });
    });
    byId("joinForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const code = parseRoomCode(this.code.value);
      if (code) void this.open({ kind: "join", code });
      else this.say(vi.online.badCode);
    });
    byId("bStartRoom").addEventListener("click", () => this.connection?.start());
    byId("bInvite").addEventListener("click", () => void this.invite());
    byId("bLeaveRoom").addEventListener("click", () => {
      this.leave();
    });
    setInterval(() => {
      this.showStatus();
    }, 500);
  }

  get active(): boolean {
    return this.connection !== null;
  }

  /** Open the screen; `code` comes from an invitation link. */
  enter(code: string | null = null): void {
    if (code !== null) this.code.value = code;
    this.say("");
    showScreen("online");
  }

  /** After a reload in the middle of a match: try to get the seat back. */
  async resume(): Promise<void> {
    const token = seat.load();
    if (token) await this.open({ kind: "resume", token });
  }

  /** The account on this device has another name now. */
  setName(name: string): void {
    this.name.value = name;
    this.remember({ name });
  }

  leave(): void {
    seat.save(null);
    this.connection?.leave();
    this.close("");
  }

  private showOptions(): void {
    this.groups.show(this.settings.room, hiddenRoomOptions(this.settings.room));
  }

  private async open(request: ConnectRequest): Promise<void> {
    if (this.busy || this.connection) return;
    this.busy = true;
    const quiet = request.kind === "resume";
    if (!quiet) this.say(vi.online.connecting);
    this.remember({ name: parseName(this.name.value) ?? "" });
    // The networking library is only loaded by those who play online.
    const net = await import("../net/connection.ts").catch(() => null);
    try {
      if (!net) throw new Error("offline");
      const { name } = this.settings;
      // The seat already knows who is coming back.
      const who: Identity = quiet ? { name } : await this.host.identify(name);
      this.wanted = who.color ?? null;
      byId("colorNote").textContent = "";
      this.connection = await net.Connection.open(SERVER_URL, request, who, {
        welcome: (you) => (this.you = you),
        lobby: (lobby) => {
          this.enterLobby(lobby);
        },
        round: (round) => {
          this.startRound(round);
        },
        snapshot: (snapshot) => this.session?.receiveSnapshot(snapshot, performance.now()),
        ping: (ms) => {
          this.session?.clock.observeRtt(ms);
          this.host.onPing(ms);
        },
        dropped: () => {
          this.host.onPing(null);
        },
        token: seat.save,
        closed: (left) => {
          if (!this.connection) return; // `leave` has already cleaned up
          seat.save(null);
          this.close(left ? "" : vi.online.lost);
        },
      });
      this.say("");
    } catch (error) {
      seat.save(null);
      if (!quiet)
        this.say(
          vi.online.errors[net?.connectError(error) ?? ("unreachable" satisfies ConnectError)],
        );
    } finally {
      this.busy = false;
    }
  }

  private close(message: string): void {
    this.connection = null;
    this.lobby = null;
    this.endSession();
    this.enter();
    this.say(message);
  }

  private startRound(round: Parameters<OnlineSession["receiveRound"]>[0]): void {
    if (this.session) {
      this.session.receiveRound(round);
      return;
    }
    this.session = new OnlineSession(this.you, round, (input) => this.connection?.sendInput(input));
    this.host.onSession(this.session);
  }

  private endSession(): void {
    if (!this.session) return;
    this.session = null;
    this.host.onSession(null);
  }

  private enterLobby(lobby: LobbyState): void {
    this.lobby = lobby;
    this.startsAt = lobby.startsIn === null ? null : performance.now() + lobby.startsIn * 1000;
    if (lobby.phase === "lobby") {
      this.endSession();
      showScreen("lobby");
    }
    byId("roomKind").textContent = lobby.quick ? vi.online.quick : vi.online.room;
    byId("roomCode").textContent = lobby.code;
    byId("roomInfo").textContent = describeRoom(lobby.settings);
    byId("players").replaceChildren(
      ...(hasTeams(lobby.settings.mode)
        ? TEAMS.flatMap((side) => {
            const people = lobby.players.filter((p) => p.side === side);
            return [this.sideRow(side, lobby, people), ...this.rows(lobby, people, TEAM_SIZE)];
          })
        : this.rows(lobby, lobby.players, lobby.settings.seats)),
    );
    this.showColors(lobby);
    this.showStatus();
  }

  /** The colours, and whether the one asked for was to be had: the first to ask gets it. */
  private showColors({ players }: LobbyState): void {
    const own = players.find((p) => p.id === this.you)?.color ?? "";
    const taken = new Map(
      players.filter((p) => p.id !== this.you).map((p) => [p.color, p.name] as const),
    );
    this.colors.show(vi.color, own, taken);
    const { wanted } = this;
    if (wanted === null) return;
    if (own === wanted) this.host.onColor(own);
    else if (taken.has(wanted)) byId("colorNote").textContent = vi.online.colorTaken;
    else return; // news from before the room heard of it
    this.wanted = null;
  }

  /** The people, then what becomes of the seats nobody took. */
  private rows(lobby: LobbyState, people: readonly LobbyPlayer[], seats: number): HTMLElement[] {
    const free = lobby.settings.bots ? vi.online.botSeat : vi.online.freeSeat;
    return [
      ...people.map((p) =>
        this.row(
          p.color,
          p.name,
          [
            ...(p.id === this.you ? [vi.online.you] : []),
            ...(p.id === lobby.host ? [vi.online.host] : []),
            ...(p.rating === null ? [] : [`★ ${p.rating}`]),
            ...(p.connected ? [] : [vi.online.away]),
          ],
          p.look,
          p.id === this.you,
        ),
      ),
      ...Array.from({ length: Math.max(0, seats - people.length) }, () => this.row(null, free, [])),
    ];
  }

  /** Name of a side, and the way over to it while it has room. */
  private sideRow(side: TeamId, lobby: LobbyState, people: readonly LobbyPlayer[]): HTMLElement {
    const own = lobby.players.find((p) => p.id === this.you)?.side;
    const join = el("button", { class: "btn" }, vi.online.joinSide);
    join.addEventListener("click", () => this.connection?.chooseSide(side));
    return el(
      "li",
      { class: "side-name" },
      img(teamPicture(side)),
      el("h3", {}, vi.teams[side]),
      ...(own !== side && people.length < TEAM_SIZE ? [join] : []),
    );
  }

  private row(
    color: string | null,
    name: string,
    tags: string[],
    look = PLAIN_LOOK,
    own = false,
  ): HTMLElement {
    const picture = color
      ? img(tankPicture(color, false, 4, look), "av")
      : el("span", { class: "av" });
    return el(
      "li",
      { class: color ? (own ? "me" : "") : "free" },
      picture,
      el("span", { class: "nm" }, name),
      ...tags.map((tag) => el("span", { class: "tag" }, tag)),
    );
  }

  /** The line under the players and whether there is a start button. */
  private showStatus(): void {
    const { lobby } = this;
    if (lobby?.phase !== "lobby") return;
    const enough = lobby.settings.bots || lobby.players.length > 1;
    const isHost = lobby.host === this.you;
    byId("bStartRoom").hidden = !isHost || !enough;
    const left =
      this.startsAt === null ? null : Math.ceil((this.startsAt - performance.now()) / 1000);
    const text = !enough
      ? vi.online.needPlayers
      : left !== null
        ? left > 0
          ? vi.online.startsIn(left)
          : vi.online.starting
        : isHost
          ? ""
          : vi.online.waitHost;
    if (byId("roomStatus").textContent !== text) byId("roomStatus").textContent = text;
  }

  private async invite(): Promise<void> {
    const code = this.lobby?.code ?? "";
    const url = `${location.origin}${location.pathname}?room=${code}`;
    let text: string = vi.online.copied;
    try {
      // The system's share sheet on phones, the clipboard elsewhere.
      if (matchMedia("(pointer: coarse)").matches && "share" in navigator) {
        await navigator.share({ text: vi.online.invite(code), url });
        return;
      }
      await navigator.clipboard.writeText(url);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      text = vi.online.copyFailed;
    }
    byId("inviteNote").textContent = text;
  }

  private remember(change: Partial<ReturnType<typeof loadOnlineSettings>>): void {
    this.settings = { ...this.settings, ...change };
    saveOnlineSettings(this.settings);
  }

  private say(message: string): void {
    byId("onlineNote").textContent = message;
    byId("inviteNote").textContent = "";
  }
}

/** The way back into the room, kept for this tab only. */
const seat = {
  load: (): string | null => {
    try {
      return sessionStorage.getItem(SEAT_KEY);
    } catch {
      return null; // storage blocked
    }
  },
  save: (token: string | null): void => {
    try {
      if (token === null) sessionStorage.removeItem(SEAT_KEY);
      else sessionStorage.setItem(SEAT_KEY, token);
    } catch {
      // Then a reload loses the seat.
    }
  },
};
