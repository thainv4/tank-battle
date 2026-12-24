import { BULLET, TANK } from "./data/tank.ts";
import { clamp, hypot } from "./math.ts";
import type { Bullet, GameEvent, Tank, Wall } from "./types.ts";

/** Below this squared distance a circle centre counts as inside the wall. */
const EPS_INSIDE_SQ = 1e-6;
const EPS_OVERLAP = 1e-3;

/** Scratch vector from the closest wall point to the circle centre (avoids allocations). */
const gap = { dx: 0, dy: 0, d2: 0 };
function measureGap(w: Wall, x: number, y: number): void {
  gap.dx = x - clamp(x, w.x, w.x + w.w);
  gap.dy = y - clamp(y, w.y, w.y + w.h);
  gap.d2 = gap.dx * gap.dx + gap.dy * gap.dy;
}

/** Squared distance from a point to a wall rectangle. */
export function wallDistSq(w: Wall, x: number, y: number): number {
  measureGap(w, x, y);
  return gap.d2;
}

/** Push a circle out of every wall it overlaps. */
export function pushOutOfWalls(
  o: { x: number; y: number },
  radius: number,
  walls: readonly Wall[],
): void {
  for (const w of walls) {
    measureGap(w, o.x, o.y);
    if (gap.d2 >= radius * radius) continue;
    if (gap.d2 > EPS_INSIDE_SQ) {
      const d = Math.sqrt(gap.d2);
      const k = (radius - d) / d;
      o.x += gap.dx * k;
      o.y += gap.dy * k;
    } else o.y -= radius;
  }
}

/** Living tanks push each other apart, half the overlap each. */
export function separateTanks(tanks: readonly Tank[]): void {
  for (let i = 0; i < tanks.length; i++)
    for (let j = i + 1; j < tanks.length; j++) {
      const a = tanks[i] as Tank;
      const b = tanks[j] as Tank;
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = hypot(dx, dy);
      if (d < TANK.radius * 2 && d > EPS_OVERLAP) {
        const k = (TANK.radius * 2 - d) / 2 / d;
        a.x -= dx * k;
        a.y -= dy * k;
        b.x += dx * k;
        b.y += dy * k;
      }
    }
}

/** Move a bullet; it dies on the first wall it touches (no bounce), which is returned. */
export function moveBullet(
  b: Bullet,
  dt: number,
  walls: readonly Wall[],
  events: GameEvent[],
): Wall | null {
  b.age += dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  for (const w of walls) {
    measureGap(w, b.x, b.y);
    if (gap.d2 >= BULLET.radius * BULLET.radius) continue;
    const inside = gap.d2 <= EPS_INSIDE_SQ;
    const len = inside ? hypot(b.vx, b.vy) : Math.sqrt(gap.d2);
    b.dead = true;
    events.push({
      type: "bulletImpact",
      x: b.x,
      y: b.y,
      nx: (inside ? -b.vx : gap.dx) / len,
      ny: (inside ? -b.vy : gap.dy) / len,
    });
    return w;
  }
  return null;
}

/** Bullets that touch each other cancel out, unless they left the same gun in the same shot. */
export function clashBullets(bullets: readonly Bullet[], events: GameEvent[]): void {
  for (let i = 0; i < bullets.length; i++)
    for (let j = i + 1; j < bullets.length; j++) {
      const a = bullets[i] as Bullet;
      const b = bullets[j] as Bullet;
      if (a.owner === b.owner && a.age === b.age) continue;
      if (!a.dead && !b.dead && hypot(a.x - b.x, a.y - b.y) < BULLET.radius * 2) {
        a.dead = b.dead = true;
        events.push({ type: "bulletClash", x: a.x, y: a.y });
      }
    }
}
