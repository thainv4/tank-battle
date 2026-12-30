import { ARENA, CENTER, DT, ROUND } from "./data/arena.ts";
import { isWon, leader, startCellOf, startCtf, stepCtf, timeLimitOf } from "./ctf.ts";
import { BOTS, personalityOf } from "./data/bots.ts";
import { BASES } from "./data/ctf.ts";
import {
  BUFF_IDS,
  HIT_GRACE,
  LOCK_TIME,
  noBuffs,
  PICKUP,
  powerup,
  POWERUPS,
  SCATTER,
  SPEED_BOOST,
  SPINNER_BOOST,
  type PowerupId,
} from "./data/powerups.ts";
import { RULES, type RulesId } from "./data/rules.ts";
import { BULLET, GHOST, MINE, MISSILE, TANK } from "./data/tank.ts";
import { canTake, heal, maxLives } from "./lives.ts";
import { angleDiff, atan2, clamp, cos, distance, sin } from "./math.ts";
import {
  cellCenter,
  cellIndex,
  damageWall,
  edgeOf,
  generateMaze,
  layBricks,
  mirrorBricks,
  mirrorMaze,
} from "./maze.ts";
import { clashBullets, moveBullet, pushOutOfWalls, separateTanks, wallDistSq } from "./physics.ts";
import { nextRandom, randomInt, shuffle } from "./rng.ts";
import { areFoes, isSpared, isTeamId, livingSides, sidePicker, TEAMS } from "./sides.ts";
import { botColors, createTank, startCells } from "./spawn.ts";
import { pauseOf, startSurvival, stepSurvival } from "./survival.ts";
import type {
  ControlMode,
  GameConfig,
  GameEvent,
  GameState,
  HumanSpec,
  Inputs,
  KillCause,
  Mine,
  Missile,
  Pickup,
  Tank,
  TankInput,
  Wall,
} from "./types.ts";
import { closedRings, connectRings, isOutside, unsafeRings, zoneOf, zoneTime } from "./zone.ts";

/** Tries to find a free cell for a box before giving up until the next one is due. */
const SPAWN_ATTEMPTS = 8;

const IDLE: TankInput = { move: false, fire: false, item: false };

/**
 * Inputs may come from a network peer, so types are not trusted here: flags must be exactly `true`
 * and the angle a finite number, folded near [-2π, 2π] so that `angleDiff` terminates quickly.
 */
export function sanitizeInput(
  raw: Readonly<Partial<Record<keyof TankInput, unknown>>>,
): Required<TankInput> {
  const { angle } = raw;
  const usable = typeof angle === "number" && Number.isFinite(angle);
  const turn = Math.PI * 2;
  return {
    move: raw.move === true,
    fire: raw.fire === true,
    item: raw.item === true,
    angle: usable ? (Math.abs(angle) > turn ? angle % turn : angle) : null,
  };
}

/** Set up a round: maze, spawn cells, humans first, then a random selection of bots. */
export function createGame(config: GameConfig, seed: number): GameState {
  if (config.mode === "survival" && (config.humans.length !== 1 || config.bots > 0))
    throw new Error("createGame: survival is one human, and the waves bring the bots");
  const rng = { rng: seed | 0 };
  const maze = generateMaze(rng, config.map);
  const zone = zoneOf(config);
  const ctf = config.mode === "ctf";
  if (zone) connectRings(rng, maze, zone);
  if (ctf) mirrorMaze(rng, maze);
  layBricks(rng, maze, RULES[config.rules].bricks);
  if (ctf) mirrorBricks(maze);
  const cells = startCells(
    shuffle(
      rng,
      Array.from({ length: ARENA.cols * ARENA.rows }, (_, i) => i),
    ),
    maze.walls,
    config.humans.length + clamp(config.bots, 0, BOTS.length),
    RULES[config.rules].startGap,
  );
  const pickSide = sidePicker(config);
  const sizes = { A: 0, B: 0 };
  const spawn = (spec: HumanSpec, botId: string | null): Tank => {
    const free = cells.shift();
    if (free === undefined) throw new Error("createGame: more tanks than cells");
    const side = pickSide(spec.id, spec.side);
    const cell = ctf && isTeamId(side) ? startCellOf(side, sizes[side]++) : free;
    return createTank(rng, spec, side, botId, cellCenter(cell), maxLives(config));
  };
  const tanks = config.humans.map((h) => spawn(h, null));
  const roster = shuffle(
    rng,
    BOTS.map((_, i) => i),
  ).slice(0, config.bots);
  // Sides are dealt in this order: sorted, one side would always get the stronger bots.
  if (!ctf) roster.sort((a, b) => a - b);
  const colors = botColors(config.humans);
  for (const i of roster) {
    const bot = BOTS[i];
    if (bot) tanks.push(spawn({ ...bot, color: colors[bot.id] ?? bot.color }, bot.id));
  }
  if (new Set(tanks.map((t) => t.id)).size !== tanks.length)
    throw new Error("createGame: duplicate tank id");
  const state: GameState = {
    config,
    rng: rng.rng,
    tick: 0,
    time: 0,
    phase: "play",
    endAt: null,
    spawnTimer: RULES[config.rules].pickups.firstSpawn,
    nextId: 1,
    maze,
    tanks,
    bullets: [],
    mines: [],
    missiles: [],
    pickups: [],
    ...(config.mode === "survival" ? { survival: startSurvival() } : {}),
    ...(ctf ? { ctf: startCtf() } : {}),
  };
  if (config.items)
    for (let i = 0; i < RULES[config.rules].pickups.initial; i++) spawnPickup(state);
  return state;
}

/**
 * Advance the game by one fixed step (`DT`). `inputs` is keyed by tank id; a tank without an entry
 * idles, bots included (see `withBots`). Tanks act in roster order, and a `Controller` entry is
 * asked at its tank's turn. Mutates `state`, returns what happened.
 */
export function step(state: GameState, inputs: Inputs = {}): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase === "over") return events;
  state.tick++;
  state.time += DT;
  for (const tank of state.tanks) {
    if (!tank.alive && !tank.ghost) continue;
    const entry = inputs[tank.id] ?? IDLE;
    const input = typeof entry === "function" ? entry(state, tank.id) : entry;
    if (tank.alive) stepTank(state, tank, input, events);
    else stepGhost(state, tank, input, events);
  }
  separateTanks(state.tanks);
  if (state.config.items) stepPickups(state, events);
  stepZone(state, events);
  stepMines(state, events);
  stepMissiles(state, events);
  stepBullets(state, events);
  state.mines = state.mines.filter((m) => !m.dead);
  stepSurvival(state, events);
  stepCtf(state, events);
  checkRoundEnd(state, events);
  return events;
}

function stepTank(state: GameState, t: Tank, raw: TankInput, events: GameEvent[]): void {
  const input = sanitizeInput(raw);
  if (input.item && !t.itemHeld) useItem(state, t, events);
  t.itemHeld = input.item;

  t.cooldown -= DT;
  countBuffs(t);

  const { control, rules } = state.config;
  drive(t, input, control, state.maze.walls, turnFactor(rules, input));
  const canAim = RULES[rules].aimTurn !== null;
  if (canAim ? t.aiming && !input.fire : input.fire) fire(state, t, events);
  t.aiming = canAim && input.fire;
}

/** A ghost turns and flies like a tank, but through walls, and its item button drops a box. */
function stepGhost(state: GameState, t: Tank, raw: TankInput, events: GameEvent[]): void {
  const input = sanitizeInput(raw);
  t.cooldown -= DT;
  drive(t, input, state.config.control, [], 1);
  if (input.item && !t.itemHeld) dropBox(state, t, events);
  t.itemHeld = input.item;
}

function dropBox(state: GameState, t: Tank, events: GameEvent[]): void {
  const cell = cellIndex(t);
  const at = cellCenter(cell);
  const limit = RULES[state.config.rules].pickups.maxOnField + GHOST.extraBoxes;
  const refused =
    t.cooldown > 0 ||
    state.pickups.length >= limit ||
    isTaken(state, cell) ||
    isOutside(at, unsafeRings(zoneOf(state.config), state.time)) ||
    state.tanks.some((o) => o.alive && distance(o, at) < GHOST.clearance);
  if (refused) {
    events.push({ type: "dropRefused", tank: t.id });
    return;
  }
  t.cooldown = GHOST.cooldown;
  const type = rollPowerup(state);
  state.pickups.push({ id: state.nextId++, ...at, type, age: -GHOST.boxDelay, taken: false });
  events.push({ type: "pickupSpawned", powerup: type, ...at });
}

function countBuffs(t: Tank): void {
  for (const id of BUFF_IDS) if (t.buffs[id] > 0) t.buffs[id] -= DT;
}

/** How much of its usual turning a living tank does with these buttons. */
function turnFactor(rules: RulesId, input: TankInput): number {
  return input.fire ? (RULES[rules].aimTurn ?? 1) : 1;
}

/** The part of a step that moves a tank: turn or drive, then keep it out of the walls. */
function drive(
  t: Tank,
  input: Required<TankInput>,
  control: ControlMode,
  walls: readonly Wall[],
  turning: number,
): void {
  const stepLength = t.ghost
    ? GHOST.speed
    : TANK.speed * (personalityOf(t)?.spd ?? 1) * (t.buffs.speed > 0 ? SPEED_BOOST : 1);
  if (control !== "free") {
    if (input.move) advance(t, stepLength * DT);
    else if (t.buffs.locked <= 0) t.a += t.spin * spinRate(t) * turning * DT;
    if (t.moving && !input.move && control === "spinrev") t.spin *= -1;
    t.moving = input.move;
  } else if (input.angle !== null) {
    const off = angleDiff(input.angle, t.a);
    const maxTurn = TANK.turnRate * turning * DT;
    t.a += clamp(off, -maxTurn, maxTurn);
    if (input.move) {
      const grip = Math.abs(off) < TANK.driveAngle ? 1 - Math.abs(off) / TANK.driveAngle : 0;
      advance(t, stepLength * grip * DT);
    }
  }
  if (t.ghost) {
    t.x = clamp(t.x, TANK.radius, ARENA.width - TANK.radius);
    t.y = clamp(t.y, TANK.radius, ARENA.height - TANK.radius);
  } else pushOutOfWalls(t, TANK.radius, walls);
}

function spinRate(t: Tank): number {
  const { spinner, reverse } = t.buffs;
  return TANK.spinRate * (spinner > 0 ? SPINNER_BOOST : 1) * (reverse > 0 ? -1 : 1);
}

/**
 * Move one tank by one step exactly as `step` would, without shots, pickups or other tanks; of
 * its items it only uses the one that affects its own movement. Online clients use it to predict their own tank ahead of the server. Mutates `t`.
 */
export function predictTank(
  t: Tank,
  input: TankInput,
  { control, rules }: Pick<GameConfig, "control" | "rules">,
  walls: readonly Wall[],
): void {
  if (!t.alive && !t.ghost) return;
  const clean = sanitizeInput(input);
  if (t.alive) {
    if (clean.item && !t.itemHeld && t.item?.type === "lock") lockGun(t);
    countBuffs(t);
  }
  t.itemHeld = clean.item;
  drive(t, clean, control, walls, t.alive ? turnFactor(rules, clean) : 1);
}

function advance(t: Tank, length: number): void {
  t.x += cos(t.a) * length;
  t.y += sin(t.a) * length;
}

function fire(state: GameState, t: Tank, events: GameEvent[]): void {
  const rapid = t.buffs.rapid > 0;
  const pellets = t.buffs.scatter > 0 ? SCATTER.bullets : 1;
  let alive = 0;
  for (const b of state.bullets) if (b.owner === t.id) alive++;
  const limit = (rapid ? BULLET.rapidMaxAlive : BULLET.maxAlive) * pellets;
  if (alive >= limit || t.cooldown > 0) return;
  const reload = (rapid ? BULLET.rapidCooldown : BULLET.cooldown) * (personalityOf(t)?.cd ?? 1);
  t.cooldown = Math.max(reload, pauseOf(state, t));
  const reach = TANK.radius + BULLET.muzzle;
  for (let i = 0; i < pellets; i++) {
    const a = t.a + (i - (pellets - 1) / 2) * SCATTER.angle;
    const [dx, dy] = [cos(a), sin(a)];
    state.bullets.push({
      ...{ id: state.nextId++, owner: t.id, age: 0, dead: false },
      ...{ x: t.x + dx * reach, y: t.y + dy * reach },
      ...{ vx: dx * BULLET.speed, vy: dy * BULLET.speed },
    });
  }
  const at = { x: t.x + cos(t.a) * reach, y: t.y + sin(t.a) * reach };
  events.push({ type: "shoot", tank: t.id, ...at });
}

function useItem(state: GameState, t: Tank, events: GameEvent[]): void {
  if (!t.item) return;
  if (t.item.type === "lock") {
    lockGun(t);
    events.push({ type: "gunLocked", tank: t.id, x: t.x, y: t.y });
    return;
  }
  const base = { id: state.nextId++, owner: t.id, age: 0, dead: false };
  if (t.item.type === "mine") {
    state.mines.push({ ...base, x: t.x, y: t.y });
    events.push({ type: "minePlaced", tank: t.id, x: t.x, y: t.y });
  } else {
    const reach = TANK.radius + MISSILE.muzzle;
    const x = t.x + cos(t.a) * reach;
    const y = t.y + sin(t.a) * reach;
    state.missiles.push({ ...base, x, y, a: t.a });
    events.push({ type: "missileLaunched", tank: t.id, x, y });
  }
  spendItem(t);
}

function lockGun(t: Tank): void {
  t.buffs.locked = LOCK_TIME;
  spendItem(t);
}

function spendItem(t: Tank): void {
  if (t.item && --t.item.count <= 0) t.item = null;
}

function rollPowerup(state: GameState): PowerupId {
  const { control, rules } = state.config;
  const table = POWERUPS.filter(
    (p) => RULES[rules].powerups.includes(p.id) && (p.controls?.includes(control) ?? true),
  );
  const total = table.reduce((sum, p) => sum + p.spawnWeight, 0);
  let roll = nextRandom(state) * total;
  for (const p of table) {
    if (roll < p.spawnWeight) return p.id;
    roll -= p.spawnWeight;
  }
  throw new Error("rollPowerup: empty table");
}

function givePowerup(state: GameState, t: Tank, id: PowerupId): void {
  const def = powerup(id);
  if (def.kind === "buff") {
    const foes = def.on === "foes";
    for (const o of state.tanks)
      if (o.alive && (foes ? areFoes(o, t) : o === t)) o.buffs[def.id] = def.duration;
  } else if (def.kind === "heal") heal(state, t);
  else t.item = { type: def.id, count: def.count };
}

/** Put a random box on a random cell; null when no fitting cell turned up. */
function spawnPickup(state: GameState): Pickup | null {
  const { centerShare, ownCell } = RULES[state.config.rules].pickups;
  const unsafe = unsafeRings(zoneOf(state.config), state.time);
  for (let attempt = 0; attempt < SPAWN_ATTEMPTS; attempt++) {
    const middle = centerShare > 0 && nextRandom(state) < centerShare;
    const area = middle ? CENTER : { col: 0, row: 0, cols: ARENA.cols, rows: ARENA.rows };
    const c = area.col + randomInt(state, area.cols);
    const r = area.row + randomInt(state, area.rows);
    const cell = r * ARENA.cols + c;
    if (ownCell && isTaken(state, cell)) continue;
    if (state.ctf && TEAMS.some((side) => BASES[side].home === cell)) continue;
    if (isOutside(cellCenter(cell), unsafe)) continue;
    const type = rollPowerup(state);
    const pickup = { id: state.nextId++, ...cellCenter(cell), type, age: 0, taken: false };
    state.pickups.push(pickup);
    return pickup;
  }
  return null;
}

function isTaken(state: GameState, cell: number): boolean {
  const here = (o: { x: number; y: number }) => cellIndex(o) === cell;
  return state.pickups.some(here) || state.tanks.some((t) => t.alive && here(t));
}

function stepPickups(state: GameState, events: GameEvent[]): void {
  const rules = RULES[state.config.rules].pickups;
  state.spawnTimer -= DT;
  if (state.spawnTimer <= 0) {
    state.spawnTimer = rules.spawnMin + nextRandom(state) * rules.spawnSpread;
    if (state.pickups.length < rules.maxOnField) {
      const p = spawnPickup(state);
      if (p) events.push({ type: "pickupSpawned", powerup: p.type, x: p.x, y: p.y });
    }
  }
  for (const p of state.pickups) {
    p.age += DT;
    for (const t of state.tanks)
      if (
        t.alive &&
        !p.taken &&
        p.age >= 0 &&
        distance(t, p) < TANK.radius + PICKUP.reach &&
        canTake(state, t, p.type)
      ) {
        p.taken = true;
        givePowerup(state, t, p.type);
        events.push({ type: "pickupTaken", powerup: p.type, tank: t.id, x: t.x, y: t.y });
      }
  }
  state.pickups = state.pickups.filter((p) => !p.taken && p.age < PICKUP.maxAge);
}

/** One shot less for a brick wall; steel does not care. */
function hitWall(state: GameState, w: Wall, events: GameEvent[]): void {
  const edge = edgeOf(w);
  const left = (state.maze.bricks[edge] ?? 0) - 1;
  if (left < 0) return;
  damageWall(state.maze, edge, left);
  events.push({ type: "wallHit", left, x: w.x + w.w / 2, y: w.y + w.h / 2 });
}

function hitTank(
  state: GameState,
  t: Tank,
  by: string,
  cause: KillCause,
  events: GameEvent[],
): void {
  if (!t.alive || t.buffs.safe > 0) return;
  if (t.buffs.shield > 0) {
    t.buffs.shield = 0;
    events.push({ type: "shieldBlocked", tank: t.id, x: t.x, y: t.y });
    return;
  }
  if (t.lives > 1) {
    t.lives--;
    t.buffs.safe = HIT_GRACE;
    events.push({ type: "tankHit", tank: t.id, by, cause, lives: t.lives, x: t.x, y: t.y });
    return;
  }
  destroy(state, t, by, cause, events);
  const killer = state.tanks.find((o) => o.id === by);
  if (killer && killer !== t) killer.kills++;
}

function destroy(
  state: GameState,
  t: Tank,
  by: string,
  cause: KillCause,
  events: GameEvent[],
): void {
  t.alive = false;
  t.lives = 0;
  // Whoever comes back does not finish the shot of before.
  t.aiming = false;
  const { ghosts, items } = state.config;
  // With flags around, everybody comes back.
  if (ghosts && items && !state.ctf && t.botId === null && cause !== "forfeit") {
    t.ghost = true;
    t.cooldown = GHOST.firstDrop;
    t.item = null;
    t.buffs = noBuffs();
  }
  events.push({ type: "tankKilled", tank: t.id, by, cause, x: t.x, y: t.y });
}

/** Let the next ring of the arena fall away when its time has come, with everything on it. */
function stepZone(state: GameState, events: GameEvent[]): void {
  const zone = zoneOf(state.config);
  const now = zoneTime(state);
  if (!zone || now < state.time) return;
  const before = now - DT;
  const warned = unsafeRings(zone, now);
  if (warned > unsafeRings(zone, before)) events.push({ type: "zoneWarning", ring: warned });
  const closed = closedRings(zone, now);
  if (closed > closedRings(zone, before)) {
    events.push({ type: "zoneClosed", ring: closed });
    state.pickups = state.pickups.filter((p) => !isOutside(p, closed));
    state.mines = state.mines.filter((m) => !isOutside(m, closed));
  }
  for (const t of state.tanks)
    if (t.alive && isOutside(t, closed)) destroy(state, t, t.id, "zone", events);
}

/** Blow up a tank whose player left; a shield does not help. */
export function forfeitTank(state: GameState, tankId: string): GameEvent[] {
  const t = state.tanks.find((o) => o.id === tankId);
  if (t) t.ghost = false;
  if (!t?.alive || state.phase === "over") return [];
  const events: GameEvent[] = [];
  destroy(state, t, t.id, "forfeit", events);
  return events;
}

function explodeMine(state: GameState, m: Mine, events: GameEvent[]): void {
  if (m.dead) return;
  m.dead = true;
  events.push({ type: "mineExploded", x: m.x, y: m.y });
  for (const t of state.tanks)
    if (t.alive && distance(t, m) < MINE.blastRadius && !isSpared(state, t, m.owner))
      hitTank(state, t, m.owner, "mine", events);
  for (const o of state.mines)
    if (!o.dead && distance(o, m) < MINE.blastRadius) explodeMine(state, o, events);
}

function stepMines(state: GameState, events: GameEvent[]): void {
  for (const m of state.mines) {
    if (m.dead) continue;
    m.age += DT;
    if (m.age <= MINE.armTime) continue;
    for (const t of state.tanks)
      if (
        t.alive &&
        distance(t, m) < TANK.radius + MINE.triggerReach &&
        !isSpared(state, t, m.owner)
      ) {
        explodeMine(state, m, events);
        break;
      }
  }
}

function stepMissiles(state: GameState, events: GameEvent[]): void {
  for (const m of state.missiles) stepMissile(state, m, events);
  state.missiles = state.missiles.filter((m) => !m.dead);
}

function stepMissile(state: GameState, m: Missile, events: GameEvent[]): void {
  const explode = () => {
    m.dead = true;
    events.push({ type: "missileExploded", x: m.x, y: m.y });
  };
  m.age += DT;
  let target: Tank | null = null;
  let best = Infinity;
  for (const t of state.tanks) {
    if (!t.alive || t.id === m.owner || isSpared(state, t, m.owner)) continue;
    const d = distance(t, m);
    if (d < best) {
      best = d;
      target = t;
    }
  }
  if (target && m.age > MISSILE.homingDelay) {
    const maxTurn = MISSILE.turnRate * DT;
    m.a += clamp(angleDiff(atan2(target.y - m.y, target.x - m.x), m.a), -maxTurn, maxTurn);
  }
  m.x += cos(m.a) * MISSILE.speed * DT;
  m.y += sin(m.a) * MISSILE.speed * DT;
  for (const w of state.maze.walls)
    if (wallDistSq(w, m.x, m.y) < MISSILE.wallDistSq) {
      hitWall(state, w, events);
      explode();
      return;
    }
  for (const t of state.tanks) {
    if (!t.alive || (t.id === m.owner && m.age < MISSILE.ownerGrace)) continue;
    if (distance(t, m) < TANK.radius + MISSILE.hitReach && !isSpared(state, t, m.owner)) {
      hitTank(state, t, m.owner, "missile", events);
      explode();
      return;
    }
  }
  if (m.age > MISSILE.maxAge) explode();
}

function stepBullets(state: GameState, events: GameEvent[]): void {
  const dt = DT / BULLET.subSteps;
  for (let s = 0; s < BULLET.subSteps; s++)
    for (const b of state.bullets) {
      if (b.dead) continue;
      const wall = moveBullet(b, dt, state.maze.walls, events);
      if (wall) hitWall(state, wall, events);
      if (b.age > BULLET.maxAge) b.dead = true;
      // Re-read through a helper: TypeScript cannot see that moveBullet may have killed it.
      if (isDead(b)) continue;
      for (const m of state.mines)
        if (!m.dead && distance(m, b) < BULLET.radius + MINE.bodyRadius) {
          explodeMine(state, m, events);
          b.dead = true;
          break;
        }
      if (isDead(b)) continue;
      for (const t of state.tanks) {
        if (!t.alive || (t.id === b.owner && b.age < BULLET.ownerGrace)) continue;
        if (
          distance(t, b) < TANK.radius + BULLET.radius - BULLET.hitOverlap &&
          !isSpared(state, t, b.owner)
        ) {
          const shielded = t.buffs.shield > 0 && t.buffs.safe <= 0;
          hitTank(state, t, b.owner, "bullet", events);
          b.dead = true;
          // A shield stops one shot, and all bullets of a scatter shot are one. Those further
          // down the list have yet to make this sub-step, so their age is a little behind.
          if (shielded)
            for (const o of state.bullets)
              if (o.owner === b.owner && Math.abs(o.age - b.age) < DT) o.dead = true;
          break;
        }
      }
    }
  clashBullets(state.bullets, events);
  state.bullets = state.bullets.filter((b) => !b.dead);
}

function isDead(o: { dead: boolean }): boolean {
  return o.dead;
}

function checkRoundEnd(state: GameState, events: GameEvent[]): void {
  const sides = livingSides(state);
  const { survival, ctf } = state;
  const late = state.time >= timeLimitOf(state.config);
  const decided = survival ? survival.lives <= 0 : late || (ctf ? isWon(ctf) : sides.size <= 1);
  if (state.endAt === null && decided) state.endAt = state.time + ROUND.endDelay;
  if (state.endAt === null || state.time < state.endAt) return;
  state.phase = "over";
  if (survival) {
    events.push({ type: "roundOver", outcome: "fallen", winner: null });
    return;
  }
  if (ctf) {
    const winner = leader(ctf);
    events.push({ type: "roundOver", outcome: winner ? "win" : "timeout", winner });
    return;
  }
  const [winner = null] = sides.size === 1 ? sides : [];
  const outcome = winner !== null ? "win" : sides.size === 0 ? "draw" : "timeout";
  events.push({ type: "roundOver", outcome, winner });
}

/**
 * Let a bot drive on with the tank of somebody who left, as in `ctf` a round is most of a match.
 * The tank keeps its id and its name.
 */
export function handToBot(state: GameState, tankId: string): void {
  const t = state.tanks.find((o) => o.id === tankId);
  const spare = BOTS.find((b) => !state.tanks.some((o) => o.botId === b.id));
  if (t && spare) t.botId = spare.id;
}

/** Short fingerprint (FNV-1a) of the whole state, for determinism checks. */
export function hashState(state: GameState): string {
  const text = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}
