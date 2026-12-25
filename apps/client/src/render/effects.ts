import type { Look } from "@tank/protocol";
import { areFoes, clamp, otherTeam, powerup, type GameState } from "@tank/core";
import type { Highlight } from "../game/highlights.ts";
import type { SessionEvent } from "../game/session.ts";
import type { GameView } from "../game/view.ts";
import { vi } from "../i18n/vi.ts";
import { ART, CONFETTI, TEAM_COLORS } from "../theme.ts";
import { traceHeart } from "./art.ts";
import { LYING } from "./facing.ts";
import type { Decals } from "./layers.ts";
import type { MapColors } from "./maps/types.ts";
import { dot, OUTLINE, paint, spikes, type Ctx } from "./shapes.ts";
import { drawText } from "./text.ts";

type Effect = { x: number; y: number; life: number; max: number } & (
  | { kind: "spark"; vx: number; vy: number; color: string }
  | { kind: "shape"; vx: number; vy: number; shape: "hearts" | "stars" }
  | { kind: "ring"; r: number; color: string }
  | { kind: "boom"; r: number }
  /** `up`: how far above the point it is seen. */
  | { kind: "banner"; text: string; color: string; size: number }
  | { kind: "text"; text: string; color: string; size: number; up: number }
);

const MAX_SHAKE = 10;
const SHAKE_DECAY = 20;
/** Sparks lose this share of their speed per 1/60 s. */
const SPARK_DRAG = 0.94;

/** Short-lived visuals. Reacts to events only; never touches the game state. */
export class Effects {
  facing = LYING;
  shake = 0;
  /** Enlarges the labels on small screens. */
  labelScale = 1;
  private list: Effect[] = [];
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
  }

  handle(
    e: SessionEvent,
    { state, looks, localIds }: Pick<GameView, "state" | "looks" | "localIds">,
  ): void {
    switch (e.type) {
      case "bulletImpact":
        this.spark(e.x, e.y, e.nx * 40, e.ny * 40, 0.2, ART.white);
        break;
      case "bulletClash":
        this.ring(e.x, e.y, 12, 0.2, ART.steel);
        break;
      case "wallHit":
        this.burst(e.x, e.y, this.debris.chip, e.left ? 5 : 14, e.left ? 70 : 120);
        if (!e.left) this.burst(e.x, e.y, this.debris.dust, 6, 90);
        break;
      case "tankHit": {
        const { color } = powerup("heart");
        this.burst(e.x, e.y, color, 9, 120);
        this.ring(e.x, e.y, 30, 0.35, color);
        this.addShake(2.5);
        break;
      }
      case "tankKilled": {
        const color = state.tanks.find((t) => t.id === e.tank)?.color ?? ART.flame;
        this.burst(e.x, e.y, color, 18, 170);
        this.burst(e.x, e.y, ART.flame, 8, 120);
        this.ring(e.x, e.y, 36, 0.5, color);
        this.list.push({ kind: "boom", x: e.x, y: e.y, r: 40, life: 0.75, max: 0.75 });
        this.shower(e.x, e.y, looks[e.by]?.boom ?? "plain");
        this.decals.scorch(e.x, e.y, 34);
        this.addShake(6);
        break;
      }
      case "mineExploded":
        this.ring(e.x, e.y, 56, 0.45, ART.flame);
        this.burst(e.x, e.y, ART.flame, 16, 180);
        this.decals.scorch(e.x, e.y, 40);
        this.addShake(5);
        break;
      case "missileExploded":
        this.ring(e.x, e.y, 22, 0.3, ART.flame);
        this.burst(e.x, e.y, ART.flame, 8, 110);
        this.decals.scorch(e.x, e.y, 14);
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
    if (!simulating) return;
    for (const t of state.tanks)
      if (t.alive && t.buffs.speed > 0 && Math.random() < 24 * dt)
        this.spark(t.x - Math.cos(t.a) * 14, t.y - Math.sin(t.a) * 14, 0, 0, 0.3, ART.white);
    for (const m of state.missiles)
      if (Math.random() < 30 * dt)
        this.spark(m.x - Math.cos(m.a) * 6, m.y - Math.sin(m.a) * 6, 0, 0, 0.25, ART.gold);
  }

  draw(g: Ctx): void {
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
        const s = (k > 0.75 ? (1 - k) * 4 : 1) * f.r;
        g.globalAlpha = Math.min(1, k * 3);
        g.save();
        g.translate(x, y);
        g.scale(s, s);
        g.lineJoin = "round";
        spikes(g, 0, 0, 9, 1.05, 0.66, 0.2);
        paint(g, ART.flame, 0.08);
        spikes(g, 0, 0, 9, 0.78, 0.5, 0.35);
        paint(g, ART.flash);
        g.rotate(-0.12);
        drawText(g, vi.boom, 0, 0.04, 0.44, ART.white, 0.15, OUTLINE);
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
