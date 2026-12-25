import { ARENA, DT } from "./data/arena.ts";
import {
  BOT_TUNING as T,
  CTF_BOT,
  DIFFICULTY,
  personalityOf,
  type Personality,
} from "./data/bots.ts";
import { RULES } from "./data/rules.ts";
import { BULLET, TANK } from "./data/tank.ts";
import { errandOf } from "./errand.ts";
import { canTake, keepOf } from "./lives.ts";
import { angleDiff, atan2, cos, distance, hypot, sin } from "./math.ts";
import { cellCenter, cellIndex, lineOfSight, nextStep, steelWalls } from "./maze.ts";
import { nextRandom } from "./rng.ts";
import { areFoes, isSpared } from "./sides.ts";
import { difficultyOf } from "./survival.ts";
import type { Difficulty, GameState, Inputs, Tank, TankInput, Wall } from "./types.ts";
import { isOutside, ringOf, unsafeRings, zoneOf } from "./zone.ts";

type Point = Pick<Tank, "x" | "y">;

/**
 * `inputs` plus the built-in AI as controller for every bot tank that has no entry yet. Explicit
 * entries win, so a caller (an LLM commander, a network player taking over a seat) can override
 * any bot. Returns a new record; `inputs` is not changed.
 */
export function withBots(state: GameState, inputs: Inputs = {}): Inputs {
  const out: Record<string, Inputs[string]> = { ...inputs };
  for (const t of state.tanks)
    if (t.botId !== null && out[t.id] === undefined) out[t.id] = botInput;
  return out;
}

/**
 * Decide what a bot does this step; usable as a `Controller`. Reads the world; the only things it
 * writes are the bot's own `memory` and the RNG, both part of the state, so replays stay identical.
 */
export function botInput(
  state: GameState,
  tankId: string,
  difficulty: Difficulty = difficultyOf(state),
  /** For tanks that are not bots, such as a simulated player. */
  character?: Personality,
): TankInput {
  const tank = state.tanks.find((t) => t.id === tankId);
  const personality = character ?? (tank && personalityOf(tank));
  if (!tank?.alive || !personality) return { move: false, fire: false, item: false };

  const free = state.config.control === "free";
  const m = tank.memory;
  let item = false;
  m.think -= DT;
  m.wander -= DT;
  m.check -= DT;
  if (m.think <= 0) {
    m.think = DIFFICULTY[difficulty].think;
    item = think(state, tank, personality, difficulty);
  }
  if (m.check <= 0) {
    m.check = T.stuckCheckEvery;
    const stuck = hypot(tank.x - m.lastX, tank.y - m.lastY) < T.stuckDist;
    if (stuck && (free ? m.thrust : tank.moving) && !m.fire) {
      m.wander = T.wanderTime;
      m.wanderAngle = nextRandom(state) * T.randomTurn;
      m.side *= -1;
    }
    m.lastX = tank.x;
    m.lastY = tank.y;
  }

  const canAim = RULES[state.config.rules].aimTurn !== null;
  /** Where shots leave when the button is let go, a bot taps it once the gun is ready. */
  const trigger = (wanted: boolean) => wanted && (!canAim || (!tank.aiming && tank.cooldown <= 0));
  if (free) return { move: m.thrust, fire: trigger(m.fire), item, angle: m.angle };
  // Spin controls: a bot can only drive or fire while its rotation happens to line up.
  const off = m.angle === null ? Infinity : Math.abs(angleDiff(m.angle, tank.a));
  return {
    move: m.thrust && off < (tank.moving ? T.keepDriveAngle : T.startDriveAngle),
    fire: trigger(m.aim && off < m.aimTolerance),
    item,
  };
}

/** Whether a tank can drive straight from one point to another. */
function isClear(walls: readonly Wall[], a: Point, b: Point): boolean {
  const angle = atan2(b.y - a.y, b.x - a.x);
  const [dx, dy] = [-sin(angle) * TANK.radius, cos(angle) * TANK.radius];
  return [1, -1].every((side) =>
    lineOfSight(
      walls,
      { x: a.x + dx * side, y: a.y + dy * side },
      { x: b.x + dx * side, y: b.y + dy * side },
    ),
  );
}

/** Update the bot's intent; returns whether to use the held item. */
function think(state: GameState, t: Tank, p: Personality, difficulty: Difficulty): boolean {
  const m = t.memory;
  const level = DIFFICULTY[difficulty];
  m.fire = false;
  m.thrust = true;
  m.aim = false;

  const unsafe = unsafeRings(zoneOf(state.config), state.time);
  const here = cellIndex(t);
  const isSafe = (cell: number) => ringOf(cell) >= unsafe;
  if (!isSafe(here)) {
    // Doomed ground: the shortest way inside, whatever else is going on.
    const inside = Array.from({ length: ARENA.cols * ARENA.rows }, (_, i) => i).filter(isSafe);
    const step = nextStep(state.maze, here, inside);
    if (step !== null) {
      const c = cellCenter(step);
      m.angle = atan2(c.y - t.y, c.x - t.x);
      return false;
    }
  }
  /** Sidestep across `angle`, to the other side if this one leads off the safe ground. */
  const sidestep = (angle: number): number => {
    const a = angle + (m.side * Math.PI) / 2;
    const to = { x: t.x + cos(a) * T.lookAhead, y: t.y + sin(a) * T.lookAhead };
    if (!isOutside(to, unsafe)) return a;
    m.side *= -1;
    return a + Math.PI;
  };

  for (const mine of state.mines) {
    if (mine.age < T.mineIgnoreAge || isSpared(state, t, mine.owner)) continue;
    if (distance(t, mine) < T.mineAvoidDist) {
      m.angle = sidestep(atan2(mine.y - t.y, mine.x - t.x));
      return false;
    }
  }
  const dodgeRange = p.dodge * level.dodge;
  for (const b of state.bullets) {
    if (b.owner === t.id && b.age < T.ownBulletIgnoreAge) continue;
    if (isSpared(state, t, b.owner)) continue;
    const dx = t.x - b.x;
    const dy = t.y - b.y;
    const d = hypot(dx, dy);
    if (
      d < dodgeRange &&
      d > 1 &&
      (dx * b.vx + dy * b.vy) / (d * BULLET.speed) > T.bulletThreatCos
    ) {
      m.angle = sidestep(atan2(b.vy, b.vx));
      if (nextRandom(state) < T.dodgeFlipChance) m.side *= -1;
      return false;
    }
  }
  for (const missile of state.missiles) {
    if (missile.owner === t.id || isSpared(state, t, missile.owner)) continue;
    if (distance(t, missile) < T.missileFleeDist) {
      m.angle = atan2(missile.y - t.y, missile.x - t.x) + Math.PI;
      return false;
    }
  }

  const errand = errandOf(state, t);
  /** Heading towards a point: straight to the furthest cell on the way that a tank gets to. */
  const wayTo = (to: Point): number => {
    const goal = [cellIndex(to)];
    const step = nextStep(state.maze, here, goal, isSafe);
    let next = step === null ? to : cellCenter(step);
    for (let cell = step; cell !== null;) {
      cell = nextStep(state.maze, cell, goal, isSafe);
      const further = cell === null ? to : cellCenter(cell);
      if (!isClear(state.maze.walls, t, further)) break;
      next = further;
    }
    return atan2(next.y - t.y, next.x - t.x);
  };
  if (errand?.urgent) {
    m.angle = m.wander > 0 ? m.wanderAngle : wayTo(errand);
    for (const e of state.tanks) {
      if (!e.alive || !areFoes(e, t) || !lineOfSight(state.maze.walls, t, e)) continue;
      const angle = atan2(e.y - t.y, e.x - t.x);
      if (Math.abs(angleDiff(angle, m.angle)) > CTF_BOT.passing) continue;
      m.angle = angle + (nextRandom(state) * 2 - 1) * p.err * level.err;
      m.aim = true;
      m.aimTolerance = T.aimTolerance;
      m.fire = Math.abs(angleDiff(m.angle, t.a)) < T.fireTolerance && t.cooldown <= 0;
      break;
    }
    return false;
  }

  const { botKeep, pickups } = RULES[state.config.rules];
  const { botDetour } = pickups;
  if (m.seeker && botDetour > 0) {
    const box = state.pickups.find(
      (b) =>
        distance(b, t) < botDetour &&
        canTake(state, t, b.type) &&
        lineOfSight(state.maze.walls, t, b),
    );
    if (box) {
      m.angle = atan2(box.y - t.y, box.x - t.x);
      return false;
    }
  }

  let target: Tank | null = null;
  let targetDist = Infinity;
  let nearest = Infinity;
  for (const e of state.tanks) {
    if (!areFoes(e, t) || !e.alive) continue;
    const d = distance(e, t);
    if (d < nearest) nearest = d;
    if (d < targetDist && lineOfSight(state.maze.walls, t, e)) {
      target = e;
      targetDist = d;
    }
  }
  if (!target && RULES[state.config.rules].bricks > 0 && nearest < T.breachDist) {
    const steel = steelWalls(state.maze);
    for (const e of state.tanks) {
      if (!areFoes(e, t) || !e.alive) continue;
      const d = distance(e, t);
      if (d < Math.min(targetDist, T.breachDist) && lineOfSight(steel, t, e)) {
        target = e;
        targetDist = d;
      }
    }
  }
  let useItem = t.item?.type === "mine" && nearest < T.mineDropDist && nextRandom(state) < p.mine;

  if (target) {
    const err = p.err * level.err;
    const angle = atan2(target.y - t.y, target.x - t.x) + (nextRandom(state) * 2 - 1) * err;
    const off = Math.abs(angleDiff(angle, t.a));
    m.angle = angle;
    m.aim = true;
    m.aimTolerance = T.aimTolerance + err * T.aimErrFactor;
    if (off < T.fireTolerance + err && t.cooldown <= 0) m.fire = true;
    if (t.item?.type === "missile" && targetDist > T.missileMinDist && off < T.missileAngle)
      useItem = true;
    if (t.item?.type === "lock" && off < T.lockAngle && t.buffs.locked <= 0) useItem = true;
    m.thrust = targetDist > keepOf(state, t, p.keep) * botKeep;
    return useItem;
  }
  const ahead = {
    x: t.x + cos(m.wanderAngle) * T.lookAhead,
    y: t.y + sin(m.wanderAngle) * T.lookAhead,
  };
  if (m.wander > 0 && !isOutside(ahead, unsafe)) {
    m.angle = m.wanderAngle;
    return useItem;
  }

  if (errand) {
    if (distance(t, errand) > errand.within) m.angle = wayTo(errand);
    else {
      m.thrust = false;
      m.angle = null;
    }
    return useItem;
  }

  const enemies = () => state.tanks.filter((e) => areFoes(e, t) && e.alive).map(cellIndex);
  const boxes = state.pickups.filter((b) => canTake(state, t, b.type));
  const wantsPickup = m.seeker && boxes.length > 0;
  const towards = (goals: number[]) => nextStep(state.maze, here, goals, isSafe);
  let next = towards(wantsPickup ? boxes.map(cellIndex) : enemies());
  if (next === null && boxes.length) next = towards(enemies());
  if (next !== null) {
    const c = cellCenter(next);
    m.angle = atan2(c.y - t.y, c.x - t.x);
  } else {
    const e = state.tanks.find((o) => areFoes(o, t) && o.alive);
    m.angle = e ? atan2(e.y - t.y, e.x - t.x) : nextRandom(state) * T.randomTurn;
  }
  return useItem;
}
