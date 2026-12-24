import {
  hashState,
  hasTeams,
  MatchRecorder,
  type GameConfig,
  type MatchEvent,
  type MatchRecord,
  type TeamId,
  type TankInput,
} from "@tank/core";
import {
  encodeMaze,
  encodeSnapshot,
  SNAPSHOT_EVERY,
  TICK_RATE,
  type Look,
  type MatchResult,
  type PlayerResult,
  type RoomSettings,
  type RoundInit,
  type SnapshotWire,
  type TimedInput,
} from "@tank/protocol";
import { InputQueue } from "./input-queue.ts";

/** Pauses on the result screens, in ticks. */
const ROUND_PAUSE = 3.5 * TICK_RATE;
const MATCH_PAUSE = 6 * TICK_RATE;

/** A person taking part; `id` is also the id of their tank. */
export interface Entrant {
  id: string;
  name: string;
  color: string;
  userId: string | null;
  /** Wanted side, in a team game. */
  side?: TeamId | null;
  look?: Look;
}

/** What one tick wants to be sent to everybody, in this order. */
export interface Frame {
  round: RoundInit | null;
  snapshot: SnapshotWire | null;
  /** The match and its last result screen are over. */
  finished: boolean;
}

/**
 * An online match, free of any networking: takes timed inputs, advances the core one tick at a
 * time and says what to tell the clients. Its ticks keep counting through countdowns and pauses,
 * which gives the clients one continuous clock.
 */
export class OnlineMatch {
  tick = 0;
  private readonly recorder: MatchRecorder;
  private readonly entrants: readonly Entrant[];
  private readonly settings: RoomSettings;
  private readonly queues: Map<string, InputQueue>;
  private readonly kills = new Map<string, number>();
  /** Rounds won and latest side, per tank: bots may change sides from round to round. */
  private readonly wins = new Map<string, number>();
  private readonly sides = new Map<string, string>();
  /** Ids of those who left, first one first. */
  private readonly leavers: string[] = [];
  private events: [tick: number, event: MatchEvent][] = [];
  private pause = 0;
  private rounds = 0;
  /** Bots that ever took part, for the result. */
  private readonly bots: { id: string; name: string; color: string }[];

  /** `ghosts`: destroyed players may go on dropping boxes. */
  constructor(settings: RoomSettings, entrants: readonly Entrant[], seed: number, ghosts = false) {
    this.settings = settings;
    this.entrants = entrants;
    const config: GameConfig = {
      rules: "arcade",
      mode: settings.mode,
      control: settings.control,
      map: settings.map,
      difficulty: settings.difficulty,
      items: settings.items,
      humans: entrants.map(({ id, name, color, side }) => ({
        ...{ id, name, color },
        ...(side ? { side } : {}),
      })),
      ghosts,
      bots: settings.bots ? Math.max(0, settings.seats - entrants.length) : 0,
    };
    this.recorder = new MatchRecorder(config, settings.target, seed);
    this.queues = new Map(entrants.map((e) => [e.id, new InputQueue()]));
    this.bots = [];
    this.noteBots();
  }

  get record(): MatchRecord {
    return this.recorder.record;
  }

  /** Fingerprint of the current game state, for tests. */
  get hash(): string {
    return hashState(this.recorder.match.game);
  }

  /** Somebody has won the match. */
  get decided(): boolean {
    return this.recorder.match.champion !== null;
  }

  push(id: string, input: TimedInput): void {
    this.queues.get(id)?.push(input, this.tick);
  }

  /** The player's connection dropped: the tank stands still until they are back. */
  release(id: string): void {
    this.queues.get(id)?.release();
  }

  /** The player is gone for good. */
  drop(id: string): void {
    // Walking away from the final result screen changes nothing any more.
    if (!this.queues.delete(id) || this.decided) return;
    this.leavers.push(id);
    this.note(this.recorder.drop(id));
  }

  step(): Frame {
    this.tick++;
    const { match } = this.recorder;
    const inputs: Record<string, TankInput> = {};
    for (const [id, queue] of this.queues) inputs[id] = queue.take(this.tick);

    let round: RoundInit | null = null;
    let decided = false;
    if (match.phase !== "over" || --this.pause <= 0) {
      if (match.champion !== null) return { round, snapshot: null, finished: true };
      const events = this.recorder.step(inputs);
      this.note(events);
      decided = this.recorder.match.phase === "over";
      if (events.some((e) => e.type === "roundStarted")) {
        this.noteBots();
        round = this.roundInit();
      }
    }
    // The last snapshot of a round goes out at once: its events must not mix with the next round.
    const snapshot = decided || this.tick % SNAPSHOT_EVERY === 0 ? this.snapshot() : null;
    return { round, snapshot, finished: false };
  }

  /** `back`: only for this player, who comes back into a running round. */
  roundInit(back?: string): RoundInit {
    const { match } = this.recorder;
    const { game, config } = match;
    return {
      tick: this.tick,
      resumed: back !== undefined,
      seq: (back !== undefined && this.queues.get(back)?.lastSeq) || 0,
      round: match.round,
      target: match.target,
      wins: { ...match.wins },
      rules: config.rules,
      mode: config.mode ?? "ffa",
      control: config.control,
      map: config.map,
      maze: encodeMaze(game.maze),
      looks: Object.fromEntries(
        this.entrants.flatMap(({ id, look }) => (look ? [[id, look]] : [])),
      ),
      tanks: game.tanks.map(({ id, name, color, side, botId }) => ({
        id,
        name,
        color,
        side,
        botId,
      })),
    };
  }

  result(id: string, rated: boolean, startedAt: Date, endedAt: Date): MatchResult {
    const { match } = this.recorder;
    const teams = hasTeams(this.settings.mode);
    // A team has two places: who only helped out in an earlier round does not count.
    const last = new Set(match.game.tanks.map((t) => t.id));
    const bots = teams ? this.bots.filter((b) => last.has(b.id)) : this.bots;
    const rows = [
      ...this.entrants.map((e) => ({ ...e, botId: null })),
      ...bots.map((b) => ({ ...b, userId: null, botId: b.id })),
    ].map((p) => {
      const gone = this.leavers.indexOf(p.id);
      const wins = this.wins.get(p.id) ?? 0;
      const kills = this.kills.get(p.id) ?? 0;
      // Compared from left to right: champion, stayed (or left later), rounds won, kills.
      const stay = gone < 0 ? this.leavers.length : gone;
      const won = match.champion !== null && this.sides.get(p.id) === match.champion;
      const champion = won && gone < 0;
      // A side wins or loses together.
      const own = teams ? [] : [wins, kills];
      const rank = [champion ? 1 : 0, stay, ...own];
      return { ...p, wins, kills, left: gone >= 0, rank };
    });
    const above = (a: number[], b: number[]) => {
      const i = a.findIndex((v, k) => v !== b[k]);
      return i >= 0 && (a[i] ?? 0) > (b[i] ?? 0);
    };
    const players: PlayerResult[] = rows.map((p) => ({
      userId: p.userId,
      botId: p.botId,
      name: p.name,
      color: p.color,
      wins: p.wins,
      kills: p.kills,
      place: 1 + rows.filter((o) => above(o.rank, p.rank)).length,
      left: p.left,
    }));
    players.sort((a, b) => a.place - b.place);
    return {
      id,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      control: this.settings.control,
      map: this.settings.map,
      target: this.settings.target,
      rounds: this.rounds,
      rated,
      players,
    };
  }

  private snapshot(): SnapshotWire {
    const { match } = this.recorder;
    const acks = match.game.tanks.map((t) => this.queues.get(t.id)?.ack ?? 0);
    const wire = encodeSnapshot(match, this.tick, acks, this.events);
    this.events = [];
    return wire;
  }

  private note(events: readonly MatchEvent[]): void {
    // With flags a bot drives on for those who left, but not for their account.
    const driven = (id: string) => !this.recorder.match.game.ctf || !this.leavers.includes(id);
    for (const e of events) {
      this.events.push([this.tick, e]);
      if (e.type === "tankKilled" && e.by !== e.tank && driven(e.by))
        this.kills.set(e.by, (this.kills.get(e.by) ?? 0) + 1);
      else if (e.type === "roundOver") {
        this.rounds++;
        this.pause = ROUND_PAUSE;
        for (const t of this.recorder.match.game.tanks)
          if (t.side === e.winner && !this.leavers.includes(t.id))
            this.wins.set(t.id, (this.wins.get(t.id) ?? 0) + 1);
      } else if (e.type === "matchOver") this.pause = MATCH_PAUSE;
    }
  }

  /** Each round draws its bots anew from the roster. */
  private noteBots(): void {
    for (const { botId, id, name, color, side } of this.recorder.match.game.tanks) {
      this.sides.set(id, side);
      // A bot may be driving the tank of somebody who left before the first round.
      const isPerson = this.entrants.some((e) => e.id === id);
      if (botId !== null && !isPerson && !this.bots.some((b) => b.id === id))
        this.bots.push({ id, name, color });
    }
  }
}
