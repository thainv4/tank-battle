import { BLAST } from "../theme.ts";
import type { Facing } from "./facing.ts";
import { glow } from "./maps/bake.ts";
import { tone } from "./maps/tones.ts";
import { dot, ellipse, type Ctx } from "./shapes.ts";

interface Point {
  x: number;
  y: number;
}

/**
 * Something on its way, in the coordinates of the game. `z` is how high above the ground: up on
 * the screen, however the arena lies on it.
 */
interface Mote extends Point {
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
}
/** A ball of fire, smoke or dust that grows from `r0` to `r1`; many of them make a cloud. */
interface Puff extends Mote {
  r0: number;
  r1: number;
  colors: readonly string[];
  /** See-through and without an outline when below 1. */
  alpha: number;
}
interface Streak extends Mote {
  color: string;
}
/** A piece of wreckage: flies in an arc, bounces, and may stay on the ground. */
export interface Chunk extends Mote {
  a: number;
  va: number;
  w: number;
  h: number;
  color: string;
  stays: boolean;
}
interface Wave extends Point {
  r: number;
  life: number;
  max: number;
}
/** A short light. `muzzle`: the angle of the gun it leaves. */
export interface Flash extends Wave {
  blast: boolean;
  muzzle?: number;
}

const FULL = Math.PI * 2;
const GRAVITY = 620;
/** Share of the speed that is left after 1/60 s. */
const DRAG = { puff: 0.93, streak: 0.94 };
/** Plenty for the worst moment; a longer list would only slow down a phone. */
const MOST = 280;
/** Height of a gun above the ground. */
const GUN = 9;
/** The flame out of a gun that points to the right. */
const FLAME = [-3, -3, 4, -4, 6, -10, 9, -3.5, 22, 0, 9, 3.5, 6, 10, 4, 4, -3, 3];

const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Fire, smoke, sparks and wreckage. Only for the eye: chance is allowed here. */
export class Particles {
  flashes: Flash[] = [];
  private puffs: Puff[] = [];
  private streaks: Streak[] = [];
  private chunks: Chunk[] = [];
  private waves: Wave[] = [];

  clear(): void {
    this.flashes = [];
    this.puffs = [];
    this.streaks = [];
    this.chunks = [];
    this.waves = [];
  }

  /** `k`: its size, 1 for a tank. */
  explode(x: number, y: number, k: number, wreckage: readonly string[]): void {
    this.flashes.push({ x, y, r: 300 * k, blast: true, life: 0.75, max: 0.75 });
    this.waves.push({ x, y, r: 105 * k, life: 0.42, max: 0.42 });
    // Tongues that shoot out, around a core that rises.
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * FULL + between(-0.25, 0.25);
      const far = i % 3 === 0;
      const v = (far ? between(190, 270) : between(90, 170)) * k;
      const r1 = (far ? between(6, 10) : between(12, 19)) * k;
      this.puffs.push({
        ...{ x, y, z: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 18 },
        ...{ r0: 8 * k, r1, life: between(0.6, 1.2), max: 1.2, colors: BLAST.fire, alpha: 1 },
      });
    }
    for (let i = 0; i < 6; i++)
      this.puffs.push({
        ...{ x: x + between(-14, 14), y: y + between(-14, 14), z: 0 },
        ...{ vx: between(-26, 26), vy: between(-26, 26), vz: between(20, 70) },
        ...{ r0: 14 * k, r1: between(15, 25) * k, colors: BLAST.fire, alpha: 1 },
        ...{ life: between(1, 1.8), max: 1.8 },
      });
    this.sparks(x, y, 22, 430 * k, BLAST.spark);
    this.wreck(x, y, Math.round(12 * k), 190 * k, wreckage);
  }

  /** `a` and `spread`: where to, and how far to either side of that; all around if missing. */
  sparks(
    x: number,
    y: number,
    n: number,
    speed: number,
    color: string,
    a = 0,
    spread = Math.PI,
  ): void {
    for (let i = 0; i < n; i++) {
      const [to, v] = [a + between(-spread, spread), speed * between(0.35, 1)];
      const life = between(0.18, 0.42);
      const [vx, vy] = [Math.cos(to) * v, Math.sin(to) * v];
      this.streaks.push({ x, y, z: 0, vx, vy, vz: 0, life, max: life, color });
    }
  }

  /** Small puffs that start up to `wide` from the point. */
  cloud(x: number, y: number, n: number, colors: readonly string[], wide = 3): void {
    for (let i = 0; i < n; i++) {
      const [a, v] = [between(0, FULL), between(10, 40)];
      this.puffs.push({
        ...{ x: x + between(-wide, wide), y: y + between(-wide, wide), z: 0 },
        ...{ vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 10 },
        ...{ r0: 4, r1: between(6, 11), life: 0.5, max: 0.5, colors, alpha: 1 },
      });
    }
  }

  /** One in three pieces stays where it lands. */
  wreck(x: number, y: number, n: number, speed: number, colors: readonly string[]): void {
    for (let i = 0; i < n; i++) {
      const [a, v] = [between(0, FULL), speed * between(0.3, 1)];
      this.chunks.push({
        ...{ x, y, z: 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: between(110, 230) },
        ...{ a: between(0, FULL), va: between(-14, 14), w: between(4, 9), h: between(3, 5) },
        ...{ color: colors[i % colors.length] ?? BLAST.edge, stays: i % 3 === 0 },
        ...{ life: 3, max: 3 },
      });
    }
  }

  muzzle(x: number, y: number, a: number): void {
    this.flashes.push({ x, y, r: 105, blast: false, life: 0.1, max: 0.1, muzzle: a });
    for (let i = 0; i < 4; i++) {
      const [to, v] = [a + between(-0.4, 0.4), between(20, 70)];
      this.puffs.push({
        ...{ x, y, z: GUN, vx: Math.cos(to) * v, vy: Math.sin(to) * v, vz: 0 },
        ...{ r0: 2, r1: between(3.5, 6), life: 0.42, max: 0.42, colors: BLAST.smoke, alpha: 1 },
      });
    }
  }

  flash(x: number, y: number, r: number, life: number): void {
    this.flashes.push({ x, y, r, blast: false, life, max: life });
  }

  /** Behind one of the tracks of a tank. */
  dust({ x, y, a }: Point & { a: number }, color: string): void {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const side = Math.random() < 0.5 ? -11 : 11;
    this.puffs.push({
      ...{ x: x - c * 15 - s * side, y: y - s * 15 + c * side, z: 0 },
      ...{ vx: -c * 22, vy: -s * 22, vz: 6, r0: 2, r1: between(3, 5.5) },
      ...{ life: 0.5, max: 0.5, colors: [tone(color, 0.3), color], alpha: 0.6 },
    });
  }

  /** From the engine of a tank. */
  soot({ x, y, a }: Point & { a: number }): void {
    this.puffs.push({
      ...{ x: x - Math.cos(a) * 8, y: y - Math.sin(a) * 8, z: 12 },
      ...{ vx: between(-8, 8), vy: between(-8, 8), vz: between(30, 44), r0: 3, r1: between(6, 9) },
      ...{ life: 1, max: 1, colors: BLAST.soot, alpha: 0.8 },
    });
  }

  /** `land`: told about every piece that stays on the ground. */
  update(dt: number, land: (chunk: Chunk) => void): void {
    const move = (p: Mote, drag: number) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = drag ** (dt * 60);
      p.vx *= k;
      p.vy *= k;
      p.vz *= k;
    };
    for (const p of this.puffs) move(p, DRAG.puff);
    for (const s of this.streaks) move(s, DRAG.streak);
    for (const c of this.chunks) {
      move(c, 1);
      c.vz -= GRAVITY * dt;
      c.a += c.va * dt;
      if (c.z > 0) continue;
      c.z = 0;
      if (c.vz < -70) {
        c.vz *= -0.35;
        for (const key of ["vx", "vy", "va"] as const) c[key] *= 0.5;
        continue;
      }
      c.life = 0;
      if (c.stays) land(c);
    }
    const left = <T extends { life: number }>(list: T[]): T[] => {
      for (const p of list) p.life -= dt;
      return list.filter((p) => p.life > 0).slice(-MOST);
    };
    this.puffs = left(this.puffs);
    this.streaks = left(this.streaks);
    this.chunks = left(this.chunks);
    this.waves = left(this.waves);
    this.flashes = left(this.flashes);
  }

  /** Under the tanks: blast waves, and the shadows of what flies. */
  drawLow(g: Ctx, { at }: Facing): void {
    for (const wave of this.waves) {
      const { x, y } = at(wave);
      const k = wave.life / wave.max;
      g.globalAlpha = k * 0.85;
      dot(g, x, y, 8 + wave.r * (1 - k ** 3), null, 9 * k + 0.5, BLAST.wave);
    }
    g.globalAlpha = 1;
    for (const c of this.chunks) {
      const { x, y } = at(c);
      ellipse(g, x + c.z * 0.3, y + c.z * 0.18, c.w * 0.55, c.h * 0.45, BLAST.shade);
    }
  }

  draw(g: Ctx, facing: Facing): void {
    const { at, turn } = facing;
    const seen = (p: Mote): Point => {
      const { x, y } = at(p);
      return { x, y: y - p.z };
    };
    for (const c of this.chunks) paintChunk(g, c, seen(c), turn);
    this.drawPuffs(g, seen);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    for (const s of this.streaks) {
      const k = s.life / s.max;
      const [head, tail] = [at(s), at({ x: s.x - s.vx * 0.05, y: s.y - s.vy * 0.05 })];
      g.globalAlpha = k;
      g.strokeStyle = s.color;
      g.lineWidth = 1 + 2 * k;
      g.beginPath();
      g.moveTo(head.x, head.y);
      g.lineTo(tail.x, tail.y);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (const f of this.flashes) {
      const { x, y } = at(f);
      const k = f.life / f.max;
      // The heart of a blast is over long before its light.
      const strength = f.blast ? (k - 0.6) * 2.5 : k;
      if (strength <= 0) continue;
      const r = f.r * (f.blast ? 0.36 : 0.3);
      g.fillStyle = glow(g, x, y, r, f.blast ? BLAST.flash : BLAST.spark, strength);
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.restore();
    for (const f of this.flashes) {
      if (f.muzzle === undefined) continue;
      const { x, y } = at(f);
      g.save();
      g.translate(x, y - GUN);
      g.rotate(f.muzzle + turn);
      paintFlame(g, f.life / f.max);
      g.restore();
    }
  }

  /** All outlines, then all bodies, then the lit sides, so that they melt into one cloud. */
  private drawPuffs(g: Ctx, seen: (p: Mote) => Point): void {
    const balls = this.puffs.map((p) => {
      const age = 1 - p.life / p.max;
      const grown = p.r0 + (p.r1 - p.r0) * Math.min(1, age * 3);
      const at = Math.min(p.colors.length - 1, Math.floor(age * p.colors.length));
      return {
        ...seen(p),
        r: grown * Math.min(1, (1 - age) * 2.6),
        color: p.colors[at] ?? BLAST.rim,
        alpha: p.alpha,
      };
    });
    for (const { x, y, r, alpha } of balls) if (alpha === 1) dot(g, x, y, r + 1.7, BLAST.rim);
    for (const { x, y, r, color, alpha } of balls) {
      g.globalAlpha = alpha;
      dot(g, x, y, r, tone(color, -0.16));
    }
    for (const { x, y, r, color, alpha } of balls) {
      g.globalAlpha = alpha;
      dot(g, x - r * 0.18, y - r * 0.2, r * 0.76, tone(color, 0.12));
    }
    g.globalAlpha = 1;
  }
}

/** `turn`: added to the angle of the piece. */
export function paintChunk(g: Ctx, chunk: Chunk, { x, y }: Point, turn = 0): void {
  const { w, h, a, color } = chunk;
  g.save();
  g.translate(x, y);
  g.rotate(a + turn);
  g.fillStyle = BLAST.edge;
  g.fillRect(-w / 2 - 1.1, -h / 2 - 1.1, w + 2.2, h + 2.2);
  g.fillStyle = tone(color, -0.1);
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = tone(color, 0.35);
  g.fillRect(-w / 2, -h / 2, w, h * 0.35);
  g.restore();
}

function paintFlame(g: Ctx, k: number): void {
  BLAST.muzzle.forEach((color, i) => {
    const size = [1, 0.66, 0.36][i] ?? 1;
    const s = size * (0.6 + k * 0.6);
    g.beginPath();
    for (let j = 0; j < FLAME.length; j += 2)
      g.lineTo((FLAME[j] ?? 0) * s, (FLAME[j + 1] ?? 0) * s);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  });
}

/** A bullet at `head`, with a tail back to `tail` in the colour of who fired it. */
export function paintShell(g: Ctx, head: Point, tail: Point, color: string): void {
  const [dx, dy] = [head.x - tail.x, head.y - tail.y];
  const length = Math.hypot(dx, dy) || 1;
  g.save();
  g.translate(head.x, head.y);
  g.rotate(Math.atan2(dy, dx));
  const fade = g.createLinearGradient(0, 0, -length, 0);
  fade.addColorStop(0, color);
  fade.addColorStop(1, `${color}00`);
  for (const [half, long, fill, alpha] of [
    [4.6, length, fade, 1],
    [2, length * 0.45, BLAST.shell[0], 0.7],
  ] as const) {
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(0, -half);
    g.lineTo(-long, 0);
    g.lineTo(0, half);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }
  g.globalAlpha = 1;
  const [rim, edge, core] = BLAST.shell;
  ellipse(g, 0, 0, 8, 5.8, rim);
  ellipse(g, 0, 0, 6.6, 4.5, edge);
  ellipse(g, 0, 0, 4.6, 2.7, core);
  g.restore();
}
