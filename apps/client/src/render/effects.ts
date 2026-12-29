import type { Look } from "@tank/protocol";
import { areFoes, clamp, maxLives, otherTeam, powerup, type GameState } from "@tank/core";
import type { Highlight } from "../game/highlights.ts";
import type { SessionEvent } from "../game/session.ts";
import type { GameView } from "../game/view.ts";
import { vi } from "../i18n/vi.ts";
import { ART, BLAST, CONFETTI, TEAM_COLORS } from "../theme.ts";
import { traceHeart } from "./art.ts";
import { LYING } from "./facing.ts";
import type { Decals } from "./layers.ts";
import { tone } from "./maps/tones.ts";
import type { MapColors } from "./maps/types.ts";
import { Particles, type Flash } from "./particles.ts";
import { dot, paint, spikes, type Ctx } from "./shapes.ts";
import { drawText } from "./text.ts";

type Effect = { x: number; y: number; life: number; max: number } & (
  | { kind: "spark"; vx: number; vy: number; color: string }
  | { kind: "shape"; vx: number; vy: number; shape: "hearts" | "stars" }
  | { kind: "ring"; r: number; color: string }
  /** The word over an explosion. */
  | { kind: "boom" }
  /** `up`: how far above the point it is seen. */
  | { kind: "banner"; text: string; color: string; size: number }
  | { kind: "text"; text: string; color: string; size: number; up: number }
);

const MAX_SHAKE = 10;
const SHAKE_DECAY = 20;
/** The view swings, as jumping about would look like missing frames: how far, and rad per second. */
const SWING = { by: 0.3, x: 56, y: 43 };
/** Sparks lose this share of their speed per 1/60 s. */
const SPARK_DRAG = 0.94;
/** How often, per second, a tank that drives raises dust, and one on its last life smokes. */
const RATE = { dust: 16, smoke: 9 };
/** The word over an explosion: how far above it, how far it rises, its size. */
const WORD = { up: 40, rise: 20, size: 25 };

/** Short-lived visuals. Reacts to events only; never touches the game state. */
export class Effects {
  facing = LYING;
  private shake = 0;
  /** Seconds since the view began to swing. */
  private swinging = 0;
  /** Enlarges the labels on small screens. */
  labelScale = 1;
  private list: Effect[] = [];
  private readonly particles = new Particles();
  private readonly decals: Decals;
  /** Colours of what flies off a brick wall. */
  private readonly debris: Pick<MapColors, "chip" | "dust">;

  constructor(decals: Decals, debris: Pick<MapColors, "chip" | "dust">) {
    this.decals = decals;
    this.debris = debris;
  }

  clear(): void {
    this.list = [];
    this.shake = 0;
    this.particles.clear();
  }

  /** How far the view is from where it belongs, in world units; null while nothing shakes it. */
  get sway(): { x: number; y: number } | null {
    if (!this.shake) return null;
    const far = this.shake * SWING.by;
    const { swinging: time } = this;
    return { x: Math.sin(time * SWING.x) * far, y: Math.sin(time * SWING.y) * far };
  }

  /** What flashes right now, in the coordinates of the game. */
  get flashes(): readonly Flash[] {
    return this.particles.flashes;
  }

  handle(
    e: SessionEvent,
    { state, looks, localIds }: Pick<GameView, "state" | "looks" | "localIds">,
  ): void {
    const { particles } = this;
    const colorOf = (id: string) => state.tanks.find((t) => t.id === id)?.color ?? ART.flame;
    switch (e.type) {
      case "shoot": {
        const a = state.tanks.find((t) => t.id === e.tank)?.a ?? 0;
        particles.muzzle(e.x, e.y, a);
        break;
      }
      case "missileLaunched":
        particles.cloud(e.x, e.y, 5, BLAST.smoke);
        break;
      case "bulletImpact":
        particles.sparks(e.x, e.y, 7, 240, BLAST.spark, Math.atan2(e.ny, e.nx), 1.1);
        particles.cloud(e.x, e.y, 1, BLAST.smoke);
        particles.flash(e.x, e.y, 60, 0.12);
        break;
      case "bulletClash":
        particles.sparks(e.x, e.y, 14, 280, BLAST.sparkHi);
        particles.flash(e.x, e.y, 90, 0.16);
        break;
      case "wallHit": {
        const { chip, dust } = this.debris;
        const wood = [chip, tone(chip, -0.3), tone(chip, 0.3)];
        particles.wreck(e.x, e.y, e.left ? 6 : 16, e.left ? 90 : 150, wood);
        particles.cloud(e.x, e.y, e.left ? 3 : 9, [tone(dust, 0.35), dust], 20);
        particles.sparks(e.x, e.y, 6, 200, BLAST.spark);
        break;
      }
      case "tankHit":
        particles.sparks(e.x, e.y, 14, 330, BLAST.spark);
        particles.wreck(e.x, e.y, 4, 120, [colorOf(e.tank), BLAST.metal[0]]);
        particles.cloud(e.x, e.y, 4, BLAST.fire);
        particles.flash(e.x, e.y, 130, 0.25);
        this.ring(e.x, e.y, 34, 0.35, powerup("heart").color);
        // With seven tanks around, somebody is hit all the time.
        if (localIds.includes(e.tank)) this.addShake(3);
        break;
      case "tankKilled": {
        const color = colorOf(e.tank);
        particles.explode(e.x, e.y, 1, [color, color, ...BLAST.metal]);
        this.list.push({ kind: "boom", x: e.x, y: e.y, life: 0.8, max: 0.8 });
        this.shower(e.x, e.y, looks[e.by]?.boom ?? "plain");
        this.decals.scorch(e.x, e.y, 40);
        this.addShake(6);
        break;
      }
      case "mineExploded":
        particles.explode(e.x, e.y, 1.15, BLAST.metal);
        this.decals.scorch(e.x, e.y, 46);
        this.addShake(5);
        break;
      case "missileExploded":
        particles.explode(e.x, e.y, 0.5, BLAST.metal);
        this.decals.scorch(e.x, e.y, 20);
        break;
      case "zoneWarning":
        this.banner(vi.zoneWarning, 30);
        break;
      case "waveStarted":
        this.banner(vi.survival.waveStarted(e.wave), 46);
        break;
      case "tankArrived": {
        const color = state.tanks.find((t) => t.id === e.tank)?.color ?? ART.white;
        this.ring(e.x, e.y, 44, 0.5, color);
        this.burst(e.x, e.y, ART.white, 10, 120);
        break;
      }
      case "zoneClosed":
        this.addShake(8);
        break;
      case "go":
        if (state.ctf) this.banner(vi.ctf.hint, 30);
        break;
      case "flagTaken":
        this.ring(e.x, e.y, 46, 0.5, TEAM_COLORS[e.side]);
        this.label(e, 50, vi.ctf.taken, ART.gold, 22);
        break;
      case "flagDropped":
        this.ring(e.x, e.y, 40, 0.5, TEAM_COLORS[e.side]);
        this.label(e, 50, vi.ctf.dropped, ART.white, 20);
        break;
      case "flagReturned":
        this.ring(e.x, e.y, 46, 0.5, TEAM_COLORS[e.side]);
        this.label(e, 50, vi.ctf.returned, ART.white, 18);
        break;
      case "flagCaptured": {
        const winner = otherTeam(e.side);
        this.ring(e.x, e.y, 60, 0.6, TEAM_COLORS[winner]);
        for (const color of CONFETTI) this.burst(e.x, e.y, color, 6, 240);
        this.banner(vi.ctf.captured(winner), 34);
        break;
      }
      case "gunLocked":
        this.ring(e.x, e.y, 26, 0.3, powerup("lock").color);
        break;
      case "shieldBlocked":
        this.ring(e.x, e.y, 30, 0.35, powerup("shield").color);
        break;
      case "pickupSpawned":
        this.ring(e.x, e.y, 26, 0.4, powerup(e.powerup).color);
        break;
      case "pickupTaken": {
        const def = powerup(e.powerup);
        const { label: text, color } = def;
        const taker = state.tanks.find((t) => t.id === e.tank);
        if (taker && def.kind === "buff" && def.on === "foes")
          for (const t of state.tanks)
            if (t.alive && areFoes(t, taker)) {
              this.ring(t.x, t.y, 34, 0.5, color);
              if (localIds.includes(t.id)) this.label(t, 24, text, color, 17);
            }
        // Words about everybody else would only hide what matters.
        if (localIds.includes(e.tank)) this.label(e, 24, text, color, 17);
        else this.ring(e.x, e.y, 30, 0.35, color);
        break;
      }
      default:
    }
  }

  highlight({ kind, x, y }: Highlight): void {
    if (kind === "finalKill") return; // the camera takes care of it
    const small = kind === "nearMiss";
    const above = small ? 46 : 74; // clear of the explosion
    const life = small ? 0.9 : 1.6;
    const look = { color: small ? ART.white : ART.gold, size: small ? 18 : 30 };
    this.list.push({
      kind: "text",
      ...{ x, y, up: above },
      life,
      max: life,
      text: vi.highlight[kind],
      ...look,
    });
  }

  /** Age the effects and add the continuous ones (boost dust, missile exhaust). */
  update(dt: number, state: GameState, simulating: boolean): void {
    this.shake = Math.max(0, this.shake - dt * SHAKE_DECAY);
    this.swinging += dt;
    const drag = SPARK_DRAG ** (dt * 60);
    for (const f of this.list) {
      f.life -= dt;
      if (f.kind !== "spark" && f.kind !== "shape") continue;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= drag;
      f.vy *= drag;
    }
    this.list = this.list.filter((f) => f.life > 0);
    this.particles.update(dt, (chunk) => {
      this.decals.litter(chunk);
    });
    if (!simulating) return;
    const last = maxLives(state.config) > 1 ? 1 : 0;
    for (const t of state.tanks) {
      if (!t.alive) continue;
      if (t.moving && Math.random() < RATE.dust * dt) this.particles.dust(t, this.debris.dust);
      if (t.lives === last && Math.random() < RATE.smoke * dt) this.particles.soot(t);
    }
    for (const t of state.tanks)
      if (t.alive && t.buffs.speed > 0 && Math.random() < 24 * dt)
        this.spark(t.x - Math.cos(t.a) * 14, t.y - Math.sin(t.a) * 14, 0, 0, 0.3, ART.white);
    for (const m of state.missiles)
      if (Math.random() < 30 * dt)
        this.spark(m.x - Math.cos(m.a) * 6, m.y - Math.sin(m.a) * 6, 0, 0, 0.25, ART.gold);
  }

  /** What lies on the ground or slides over it, under the tanks. */
  drawLow(g: Ctx): void {
    this.particles.drawLow(g, this.facing);
  }

  draw(g: Ctx): void {
    this.particles.draw(g, this.facing);
    for (const f of this.list) {
      const k = f.life / f.max;
      const { x, y } = this.facing.at(f);
      if (f.kind === "ring") {
        const r = (1 - k) * f.r + 6;
        g.globalAlpha = k;
        dot(g, x, y, r, null, 6, ART.white);
        dot(g, x, y, r, null, 3, f.color);
      } else if (f.kind === "spark") {
        g.globalAlpha = Math.min(1, k * 1.6);
        dot(g, x, y, 1.5 + k * 3, f.color, 1.2);
      } else if (f.kind === "shape") {
        g.globalAlpha = Math.min(1, k * 2);
        g.save();
        g.translate(x, y);
        g.lineJoin = "round";
        if (f.shape === "hearts") traceHeart(g, 8);
        else spikes(g, 0, 0, 5, 9, 4.2, -Math.PI / 2);
        paint(g, f.shape === "hearts" ? ART.burst : ART.flash, 1.8);
        g.restore();
      } else if (f.kind === "boom") {
        const t = 1 - k;
        const s = t < 0.18 ? 0.5 + t * 3.9 : Math.max(1, 1.2 - (t - 0.18) * 1.4);
        g.globalAlpha = Math.min(1, k * 3);
        g.save();
        g.translate(x, Math.max(WORD.size, y - WORD.up - t * WORD.rise));
        g.rotate(-0.1);
        g.scale(s, s);
        drawText(g, vi.boom, 0, 0, WORD.size, ART.flash, 7);
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  /** Floating labels, drawn above the name tags. */
  drawLabels(g: Ctx): void {
    for (const f of this.list) {
      if (f.kind !== "text" && f.kind !== "banner") continue;
      const k = f.life / f.max;
      g.globalAlpha = Math.min(1, k * 2);
      // Kept inside the arena: the best shots tend to land near its edge.
      const { facing } = this;
      const at = facing.at(f);
      const wide = f.text.length * 0.6;
      const size = Math.min(f.size * this.labelScale, facing.width / wide);
      const half = (wide * size) / 2;
      const [from, up] = f.kind === "banner" ? [facing.width / 2, 60 - at.y] : [at.x, -f.up];
      const x = clamp(from, half, facing.width - half);
      const y = Math.max(size, at.y + up - (1 - k) * 18);
      drawText(g, f.text, x, y, size, f.color, size * 0.26);
    }
    g.globalAlpha = 1;
  }

  /** A word that rises from where something happened. */
  private label(
    { x, y }: { x: number; y: number },
    up: number,
    text: string,
    color: string,
    size: number,
  ): void {
    this.list.push({ kind: "text", x, y, up, life: 1.1, max: 1.1, text, color, size });
  }

  /** Words for everybody, at the top of the arena. */
  private banner(text: string, size: number): void {
    this.list.push({ kind: "banner", x: 0, y: 0, life: 2, max: 2, text, color: ART.white, size });
  }

  /** What flies out of an explosion, by the look of the tank that caused it. */
  private shower(x: number, y: number, style: Look["boom"]): void {
    if (style === "confetti") for (const color of CONFETTI) this.burst(x, y, color, 7, 260);
    if (style !== "hearts" && style !== "stars") return;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
      const v = 110 + Math.random() * 130;
      this.list.push({
        ...{ kind: "shape", shape: style, x, y, life: 1.2, max: 1.2 },
        ...{ vx: Math.cos(a) * v, vy: Math.sin(a) * v },
      });
    }
  }

  private addShake(amount: number): void {
    if (!this.shake) this.swinging = 0;
    this.shake = Math.min(MAX_SHAKE, this.shake + amount);
  }
  private ring(x: number, y: number, r: number, life: number, color: string): void {
    this.list.push({ kind: "ring", x, y, r, life, max: life, color });
  }
  private spark(x: number, y: number, vx: number, vy: number, life: number, color: string): void {
    this.list.push({ kind: "spark", x, y, vx, vy, life, max: life, color });
  }
  private burst(x: number, y: number, color: string, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.7, color);
    }
  }
}
