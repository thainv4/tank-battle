import {
  ARENA,
  BULLET,
  DT,
  lineOfSight,
  livingSides,
  MISSILE,
  noBuffs,
  ROUND,
  type Bullet,
  type GameState,
  type MatchEvent,
  type Tank,
  type TankInput,
} from "@tank/core";
import {
  applySnapshot,
  decodeMaze,
  decodeSnapshot,
  encodeInput,
  quantizeInput,
  TICK_RATE,
  type InputWire,
  type RoundInit,
  type Snapshot,
  type SnapshotWire,
} from "@tank/protocol";
import { poseKey, type GameView, type Pose } from "../game/view.ts";
import { ServerClock } from "./clock.ts";
import { Predictor } from "./predictor.ts";

/** The others are shown this many ticks (100 ms) in the past, to have a snapshot on either side. */
const DELAY = 6;
/** Inputs aim to arrive this many ticks before they are due. */
const MARGIN = 2;
/** Effects that are later than this are not worth showing any more (hidden tab, long hitch). */
const STALE = TICK_RATE;
/** Stick movements are sent at most every so many ticks; buttons at once. */
const TURN_EVERY = 3;
/** Snapshots kept while the page is not drawing (hidden tab): 10 seconds. */
const MAX_BUFFER = 200;

interface Round {
  init: RoundInit;
  state: GameState;
  me: number;
  predictor: Predictor;
  snapshots: Snapshot[];
  /** Not shown yet. */
  events: [tick: number, event: MatchEvent][];
}

/**
 * A match that runs on the server, seen through its messages. Other tanks are interpolated between
 * snapshots, the own tank is predicted. Times come in as arguments, so tests need no real clock.
 */
export class OnlineSession implements GameView {
  readonly paused = false;
  readonly previous = new Map<string, Pose>();
  readonly clock = new ServerClock();
  alpha = 1;
  champion: string | null = null;
  phase: GameView["phase"] = "count";
  countdown = 0;
  match = { round: 1, wins: {} as Record<string, number>, target: 0 };
  state: GameState;
  looks: RoundInit["looks"] = {};

  private readonly me: string;
  private readonly send: (input: InputWire) => void;
  /** The round on screen, followed by those that have been announced. */
  private rounds: Round[] = [];
  private shown: Round | null = null;
  private playhead = 0;
  private sampled = 0;
  private seq = 0;
  private lastTick = 0;
  /** Last input sent; null = the server has to be told, whatever it is. */
  private lastInput: TankInput | null = null;
  private lastPose: Pose | null = null;

  constructor(me: string, first: RoundInit, send: (input: InputWire) => void) {
    this.me = me;
    this.send = send;
    this.seq = first.seq;
    this.state = this.addRound(first).state;
  }

  get localIds(): readonly string[] {
    return [this.me];
  }

  get humansDown(): boolean {
    return this.state.tanks.some((t) => t.id === this.me && !t.alive);
  }

  receiveRound(init: RoundInit): void {
    this.addRound(init);
    // Whatever was held is forgotten by the server when a player reconnects: say it again.
    if (init.resumed) {
      this.lastInput = null;
      this.seq = Math.max(this.seq, init.seq);
      this.clock.reset();
    }
  }

  receiveSnapshot(wire: SnapshotWire, now: number): void {
    const round = this.rounds.at(-1);
    if (!round) return;
    const s = decodeSnapshot(
      wire,
      round.init.tanks.map((t) => t.id),
    );
    this.clock.observe(s.tick, now);
    round.snapshots.push(s);
    if (round.snapshots.length > MAX_BUFFER) round.snapshots.shift();
    round.events.push(...s.events);
    const own = round.state.tanks[round.me];
    if (own) round.predictor.correct(s, round.me, own);
  }

  /**
   * Move on to time `now` (ms), `seconds` after the last call. Reads the buttons 60 times per
   * second, updates everything that is drawn and returns what happened meanwhile.
   */
  advance(now: number, seconds: number, readInput: () => TankInput): MatchEvent[] {
    const newest = this.clock.tick(now);
    const ahead = newest + ((this.clock.rtt ?? 0) / 1000) * TICK_RATE + MARGIN;
    this.sample(ahead, seconds, readInput);
    this.playhead = Math.max(this.playhead, newest - DELAY);
    const out = this.playEvents();
    if (this.shown) this.pose(this.shown, ahead, seconds);
    return out;
  }

  private addRound(init: RoundInit): Round {
    const maze = decodeMaze(init.maze, ARENA.cols);
    const state: GameState = {
      config: {
        ...{
          rules: init.rules,
          mode: init.mode,
          control: init.control,
          map: init.map,
          difficulty: "normal",
          items: true,
        },
        ...{ humans: [], bots: 0 },
      },
      ...{ rng: 0, tick: 0, time: 0, phase: "play", endAt: null, spawnTimer: 0, nextId: 0 },
      maze,
      tanks: init.tanks.map(blankTank),
      ...{ bullets: [], mines: [], missiles: [], pickups: [] },
    };
    const round: Round = {
      init,
      state,
      me: init.tanks.findIndex((t) => t.id === this.me),
      predictor: new Predictor(
        state.config,
        decodeMaze(init.maze, ARENA.cols),
        this.rounds.at(-1)?.predictor,
      ),
      snapshots: [],
      events: [],
    };
    this.rounds.push(round);
    return round;
  }

  private sample(ahead: number, seconds: number, readInput: () => TankInput): void {
    this.sampled = Math.min(this.sampled + seconds * TICK_RATE, TURN_EVERY * 2);
    for (; this.sampled >= 1; this.sampled--) {
      const input = quantizeInput(readInput());
      const { lastInput: last } = this;
      const buttons =
        input.move !== last?.move || input.fire !== last.fire || input.item !== last.item;
      const turned = (input.angle ?? null) !== (last?.angle ?? null);
      const tick = Math.max(Math.ceil(ahead), this.lastTick + 1);
      if (!buttons && !(turned && tick >= this.lastTick + TURN_EVERY)) continue;
      this.lastInput = input;
      this.lastTick = tick;
      const timed = { seq: ++this.seq, tick, input };
      this.rounds.at(-1)?.predictor.send(timed);
      this.send(encodeInput(timed));
    }
  }

  /** Bring the match up to the playhead: switch rounds, collect events. */
  private playEvents(): MatchEvent[] {
    const out: MatchEvent[] = [];
    for (;;) {
      if (this.shown) out.push(...this.dueEvents(this.shown));
      const next = this.rounds[this.shown ? 1 : 0];
      if (!next || !next.snapshots.length) return out;
      // The first round on screen, after joining or coming back, does not wait for its time.
      if (this.shown && !next.init.resumed && next.init.tick > this.playhead) return out;
      if (this.shown) this.rounds.shift();
      this.show(next);
      out.push({ type: "roundStarted" });
    }
  }

  private show(round: Round): void {
    const { init } = round;
    this.shown = round;
    this.state = round.state;
    this.looks = init.looks;
    this.match = { round: init.round, wins: { ...init.wins }, target: init.target };
    this.champion = null;
    this.lastPose = null;
    this.previous.clear();
    if (init.resumed) this.playhead = init.tick;
  }

  private dueEvents(round: Round): MatchEvent[] {
    const out: MatchEvent[] = [];
    while ((round.events[0]?.[0] ?? Infinity) <= this.playhead) {
      const [tick, e] = round.events.shift() as [number, MatchEvent];
      if (e.type === "roundStarted") continue; // announced by `show`
      if (e.type === "roundOver" && e.winner !== null)
        this.match.wins[e.winner] = (this.match.wins[e.winner] ?? 0) + 1;
      if (e.type === "matchOver") this.champion = e.winner;
      const result = e.type === "roundOver" || e.type === "matchOver";
      if (result || this.playhead - tick < STALE) out.push(e);
    }
    return out;
  }

  /** Put every object where it is at the playhead. */
  private pose(round: Round, ahead: number, seconds: number): void {
    const { state, snapshots } = round;
    while (snapshots[1] && snapshots[1].tick <= this.playhead) snapshots.shift();
    const [a, b] = snapshots;
    if (!a) return;
    applySnapshot(state, a);
    // The server does not say so, but this is when it decides: the zone stops then.
    const last = !state.ctf && livingSides(state).size <= 1;
    if (state.endAt === null && a.phase === "play" && last)
      state.endAt = state.time + ROUND.endDelay;
    const gone = Math.max(0, this.playhead - a.tick);
    this.alpha = b ? Math.min(1, gone / (b.tick - a.tick)) : 1;
    this.phase = a.phase;
    this.countdown = Math.max(0, a.countdown - gone) * DT;
    // Without the next snapshot everything waits where it was last seen.
    const span = b ? b.tick - a.tick : 0;
    if (a.phase === "play") state.time += Math.min(gone, span) * DT;
    this.previous.clear();
    if (b) this.aimAt(state, b, span * DT);
    this.poseOwn(round, ahead, seconds);
  }

  /** Remember the poses of `a` as the previous ones and move the objects on to `b`. */
  private aimAt(state: GameState, b: Snapshot, span: number): void {
    state.tanks.forEach((t, i) => {
      const to = b.tanks[i];
      this.previous.set(poseKey.tank(t.id), { x: t.x, y: t.y, a: t.a });
      if (to?.alive || to?.ghost) Object.assign(t, { x: to.x, y: to.y, a: to.a });
    });
    // Objects that are gone in `b` fly on to where they would have been.
    state.bullets = state.bullets.map((o) => {
      this.previous.set(poseKey.bullet(o.id), { x: o.x, y: o.y, a: 0 });
      const to = b.bullets.find((n) => n.id === o.id);
      return { ...o, x: to?.x ?? o.x + o.vx * span, y: to?.y ?? o.y + o.vy * span };
    });
    state.missiles = state.missiles.map((o) => {
      this.previous.set(poseKey.missile(o.id), { x: o.x, y: o.y, a: o.a });
      const reach = MISSILE.speed * span;
      const to = b.missiles.find((n) => n.id === o.id);
      const { x, y, a } = to ?? {
        x: o.x + Math.cos(o.a) * reach,
        y: o.y + Math.sin(o.a) * reach,
        a: o.a,
      };
      return { ...o, x, y, a };
    });
  }

  /** The own tank and its bullets live in the future of the others: where the server will be. */
  private poseOwn(round: Round, ahead: number, seconds: number): void {
    const own = round.state.tanks[round.me];
    const latest = round.snapshots.at(-1);
    if (!own || !latest || !(own.alive || own.ghost)) return;
    const truth = latest.tanks[round.me];
    // Already destroyed on the server, but not on screen yet: wait there for the explosion.
    let pose = this.lastPose;
    if (truth?.alive === own.alive && truth.ghost === own.ghost) {
      pose = round.predictor.pose(ahead, seconds) ?? { x: truth.x, y: truth.y, a: truth.a };
      this.lastPose = pose;
    }
    if (pose) {
      Object.assign(own, pose);
      this.previous.delete(poseKey.tank(own.id));
    }
    if (!own.alive || latest.phase !== "play") return;
    const lead = Math.max(0, ahead - latest.tick) * DT;
    const mine = latest.bullets.flatMap((o): Bullet[] => {
      if (o.owner !== this.me) return [];
      this.previous.delete(poseKey.bullet(o.id));
      const to = { ...o, x: o.x + o.vx * lead, y: o.y + o.vy * lead, age: o.age + lead };
      return to.age < BULLET.maxAge && lineOfSight(round.predictor.maze.walls, o, to) ? [to] : [];
    });
    round.state.bullets = [...round.state.bullets.filter((o) => o.owner !== this.me), ...mine];
  }
}

function blankTank(t: RoundInit["tanks"][number]): Tank {
  return {
    ...t,
    ...{
      x: 0,
      y: 0,
      a: 0,
      alive: false,
      lives: 0,
      ghost: false,
      cooldown: 0,
      kills: 0,
      spin: 1,
      moving: false,
    },
    ...{ item: null, itemHeld: false, aiming: false, buffs: noBuffs() },
    // Only bots on the server have a use for this.
    memory: {
      ...{ think: 0, side: 1, lastX: 0, lastY: 0, check: 0, wander: 0, wanderAngle: 0 },
      ...{ seeker: false, angle: null, thrust: false, fire: false, aim: false, aimTolerance: 0 },
    },
  };
}
