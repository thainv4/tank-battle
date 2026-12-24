import {
  ARENA,
  baseOf,
  CTF,
  clamp,
  closedRings,
  GHOST,
  isHome,
  isTeamId,
  maxLives,
  MINE,
  PICKUP,
  SURVIVAL,
  TEAMS,
  powerup,
  unsafeRings,
  zoneOf,
  zoneTime,
  type Maze,
  type Tank,
} from "@tank/core";
import type { Highlight } from "../game/highlights.ts";
import { COUNT_BEAT, interpolate, type SessionEvent } from "../game/session.ts";
import { poseKey, type GameView } from "../game/view.ts";
import { vi } from "../i18n/vi.ts";
import { isCalm } from "../motion.ts";
import { ART, COUNTDOWN, SCENERY, TEAM_COLORS } from "../theme.ts";
import type { Look } from "@tank/protocol";
import { paintFlag, paintPowerup, paintTeam, traceHeart } from "./art.ts";
import { paintTank } from "./tanks.ts";
import { readableOn } from "./color.ts";
import { Effects } from "./effects.ts";
import { Decals, Layer, paintFloor, paintWalls } from "./layers.ts";
import { spotlight } from "./spotlight.ts";
import { placeNames, type NameSide, type NameTag, type PlacedName } from "./names.ts";
import { box, dot, ellipse, OUTLINE, paint, type Ctx } from "./shapes.ts";
import { drawText, fontOf } from "./text.ts";

const { width: W, height: H } = ARENA;
const MAX_PIXEL_RATIO = 2;
/** Tanks are drawn slightly larger than their hit circle. */
const TANK_SCALE = 1.08;
/** Below this many CSS px per world px (phones), text is drawn larger. */
const SMALL = 0.6;
const FLASH_TIME = 0.08;
const TRACK_SPACING = 8;
const SHADOW = SCENERY.shadow;
/** Buffs blink when this many seconds are left. */
const SHIELD_WARNING = 1.5;
const PICKUP_WARNING = 5;
/** Hearts next to a tank: size, distance from each other and from the tank. */
const HEART = { r: 4.6, step: 12, gap: 30 };
/** Names of others step back behind the game, further where they cover something. */
const NAME_ALPHA = { bot: 0.85, crowded: 0.3 };
/** The deciding shot pulls the view in by this much, for this many seconds. */
const ZOOM = { by: 0.16, time: 1.1 };
/** Radius of the plate under the player's own tank and of the light on it, before a round begins. */
const OWN = { plate: 29, light: 64 };

/** Effect, power-up that causes it, turns of the ring in rad per second. */
const SPIN_EFFECTS = [
  ["reverse", "reverse", -4],
  ["spinner", "spinner", 8],
  ["locked", "lock", 0],
] as const;

const bricksLeft = (maze: Maze) => maze.bricks.reduce((sum, n) => sum + Math.max(0, n), 0);

interface TankVisual {
  x: number;
  y: number;
  driven: number;
  sinceTrack: number;
  flash: number;
}

function freshVisual({ x, y }: Tank): TankVisual {
  return { x, y, driven: 0, sinceTrack: 0, flash: 0 };
}

/** What is left of the arena inside the outer `rings` rings. */
function ringRect(rings: number): [x: number, y: number, w: number, h: number] {
  const edge = rings * ARENA.cell;
  return [edge, edge, W - 2 * edge, H - 2 * edge];
}

/** Trace the ground between two of these rectangles; fill it with the "evenodd" rule. */
function traceRing(g: Ctx, outer: number, inner: number): void {
  g.beginPath();
  g.rect(...ringRect(outer));
  g.rect(...ringRect(inner));
}

/** Draws a session on a canvas. Reads the state, never changes it. */
export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly g: Ctx;
  private readonly floor = new Layer();
  private readonly walls = new Layer();
  /** Hits left of all bricks when the walls were painted; every shot at one lowers it. */
  private paintedBricks = 0;
  private readonly decals = new Decals();
  private readonly effects = new Effects(this.decals);
  private readonly visuals = new Map<string, TankVisual>();
  private session: GameView | null = null;
  private scale = 1;
  private cssScale = 1;
  private clock = 0;
  /** Where the names were in the last frame. */
  private readonly nameSides = new Map<string, NameSide>();
  /** Where the view is being pulled to, and for how much longer. */
  private focus = { x: 0, y: 0, left: 0 };
  /** Seconds since the player's tank last landed in the middle of a round. */
  private sinceArrival = Infinity;

  constructor(canvas: HTMLCanvasElement) {
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D is not available");
    this.canvas = canvas;
    this.g = g;
    new ResizeObserver(() => {
      this.fit();
    }).observe(canvas);
  }

  attach(session: GameView | null): void {
    this.session = session;
  }

  handle(events: readonly SessionEvent[]): void {
    const { session } = this;
    if (!session) return;
    for (const e of events) {
      if (e.type === "roundStarted") this.resetRound();
      else if (e.type === "shoot" || e.type === "missileLaunched") {
        const v = this.visuals.get(e.tank);
        if (v) v.flash = FLASH_TIME;
      } else if (e.type === "tankArrived" && session.localIds.includes(e.tank))
        this.sinceArrival = 0;
      this.effects.handle(e, session);
    }
  }

  highlight(h: Highlight): void {
    this.effects.highlight(h);
    if (h.kind === "finalKill" && !isCalm()) this.focus = { x: h.x, y: h.y, left: ZOOM.time };
  }

  /** Advance animations by real time; frozen while paused. */
  update(dt: number): void {
    const { session } = this;
    if (!session || session.paused) return;
    this.clock += dt;
    this.sinceArrival += dt;
    this.focus.left = Math.max(0, this.focus.left - dt);
    this.effects.update(dt, session.state, session.phase === "play");
    for (const t of session.state.tanks) {
      const v = this.visuals.get(t.id);
      if (!v) {
        this.visuals.set(t.id, freshVisual(t)); // joined in the middle of the round
        continue;
      }
      v.flash -= dt;
      // While rotating in place a tank may still be nudged; only forward motion leaves tracks.
      const moved = Math.hypot(t.x - v.x, t.y - v.y);
      v.x = t.x;
      v.y = t.y;
      v.driven += moved;
      v.sinceTrack += moved;
      if (t.alive && v.sinceTrack > TRACK_SPACING) {
        v.sinceTrack = 0;
        this.decals.track(t.x, t.y, t.a, session.looks[t.id]?.track);
      }
    }
  }

  draw(): void {
    const { g, session, scale, effects } = this;
    if (!session) return;
    const { state } = session;
    const shake = isCalm() ? 0 : effects.shake * scale;
    const jitter = () => (Math.random() - 0.5) * shake;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = SCENERY.grassDark;
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // In quickly, out slowly, and always around the focus so that the arena keeps filling the view.
    const { focus } = this;
    const zoom = 1 + ZOOM.by * Math.sin(Math.PI * (focus.left / ZOOM.time) ** 2);
    const pull = (at: number) => at * scale * (1 - zoom);
    const size = scale * zoom;
    g.setTransform(size, 0, 0, size, pull(focus.x) + jitter(), pull(focus.y) + jitter());
    g.drawImage(this.floor.canvas, 0, 0, W, H);
    g.drawImage(this.decals.canvas, 0, 0, W, H);
    this.drawBases();
    this.drawPickups();
    this.drawMines();
    if (bricksLeft(state.maze) !== this.paintedBricks) this.paintWallLayer();
    g.drawImage(this.walls.canvas, 0, 0, W, H);
    this.drawZone();
    this.drawArrivals();
    this.drawBullets();
    this.drawMissiles();

    const poses = state.tanks.map((t) => ({ t, pose: this.poseOf(t) }));
    const living = poses.filter(({ t }) => t.alive);
    const own = living.filter(({ t }) => this.isOwn(t));
    const { dim, cue } = spotlight(session, this.sinceArrival);
    if (dim > 0) for (const { pose } of own) this.drawPlate(pose, dim);
    for (const { t, pose } of living) this.drawTank(t, pose);
    for (const { t, pose } of poses) if (t.ghost) this.drawGhost(t, pose);
    this.drawFlags(living);
    effects.draw(g);
    this.drawNames(living, 1 - cue); // the cue says it louder
    effects.drawLabels(g);
    if (own.length && dim > 0)
      this.drawDimmed(
        own.map(({ pose }) => pose),
        dim,
      );
    if (session.phase === "count") this.drawCountdown(session.countdown);
    if (cue > 0) for (const { t, pose } of own) this.drawCue(t, pose, cue);
  }

  /** Driven from this device. */
  private isOwn(t: Tank): boolean {
    return this.session?.localIds.includes(t.id) ?? false;
  }

  private fit(): void {
    const width = this.canvas.clientWidth;
    if (!width) return; // hidden
    const ratio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round((width * ratio * H) / W);
    this.scale = this.canvas.width / W;
    this.cssScale = width / W;
    this.effects.labelScale = this.cssScale < SMALL ? 1.5 : 1;
    this.paintLayers();
    this.draw();
  }

  private paintLayers(): void {
    if (!this.session) return;
    this.floor.reset(this.scale);
    paintFloor(this.floor.g, this.session.match.round);
    this.paintWallLayer();
  }

  private paintWallLayer(): void {
    if (!this.session) return;
    const { maze } = this.session.state;
    this.walls.reset(this.scale);
    paintWalls(this.walls.g, maze);
    this.paintedBricks = bricksLeft(maze);
  }

  private resetRound(): void {
    this.effects.clear();
    this.decals.clear();
    this.visuals.clear();
    this.nameSides.clear();
    this.focus.left = 0;
    this.sinceArrival = Infinity;
    for (const t of this.session?.state.tanks ?? []) this.visuals.set(t.id, freshVisual(t));
    this.paintLayers();
  }

  private poseOf(t: Tank) {
    const s = this.session;
    return interpolate(s?.previous.get(poseKey.tank(t.id)), t, s?.alpha ?? 1);
  }

  /** On/off signal at `hz` toggles per second. */
  private blink(hz: number): boolean {
    return Math.floor(this.clock * hz) % 2 === 1;
  }

  /** Open sky where rings of the arena are gone, and a blinking one where the next will go. */
  private drawZone(): void {
    const { g, session } = this;
    if (!session) return;
    const zone = zoneOf(session.state.config);
    const time = zoneTime(session.state);
    const closed = closedRings(zone, time);
    const unsafe = unsafeRings(zone, time);
    if (unsafe > closed) {
      traceRing(g, closed, unsafe);
      g.globalAlpha = this.blink(5) ? 0.5 : 0.25;
      g.fillStyle = ART.mineArmed;
      g.fill("evenodd");
      g.globalAlpha = 1;
    }
    if (closed > 0) {
      traceRing(g, -1, closed);
      g.fillStyle = SCENERY.sky;
      g.fill("evenodd");
      const [x, y, w, h] = ringRect(closed);
      box(g, [x, y + h, w, 14, 0], SCENERY.cliff, 2.5);
      box(g, [x, y, w, h, 0], null, 4);
    }
  }

  /** Where a tank is about to land: a ring that closes in, in the colour of the tank. */
  private drawArrivals(): void {
    const { g } = this;
    for (const { x, y, left, color, botId } of this.session?.state.survival?.arrivals ?? []) {
      const danger = botId !== null;
      g.globalAlpha = danger && this.blink(6) ? 0.35 : 0.8;
      dot(g, x, y, 24, danger ? ART.mineArmed : color, 3);
      g.globalAlpha = 1;
      dot(g, x, y, 24 + Math.min(1, left / SURVIVAL.warning) * 26, null, 6, ART.white);
      dot(g, x, y, 24 + Math.min(1, left / SURVIVAL.warning) * 26, null, 3, color);
      drawText(g, danger ? "!" : "★", x, y + 2, 28, ART.white, 7);
    }
  }

  /** Where the flags belong and are brought to: a disc with the symbol of the side. */
  private drawBases(): void {
    const { g } = this;
    if (!this.session?.state.ctf) return;
    for (const side of TEAMS) {
      const { x, y } = baseOf(side);
      g.globalAlpha = 0.35;
      dot(g, x, y, CTF.reach, TEAM_COLORS[side]);
      g.globalAlpha = 1;
      g.setLineDash(side === "A" ? [] : [9, 7]);
      dot(g, x, y, CTF.reach, null, 6, ART.white);
      dot(g, x, y, CTF.reach, null, 3.5, TEAM_COLORS[side]);
      g.setLineDash([]);
      g.save();
      g.translate(x, y + 13);
      paintTeam(g, side, 8);
      g.restore();
    }
  }

  /** At home, on the back of the thief, or lying around with a ring that shows how much longer. */
  private drawFlags(living: readonly { t: Tank; pose: { x: number; y: number } }[]): void {
    const { g } = this;
    const { ctf } = this.session?.state ?? {};
    if (!ctf) return;
    for (const side of TEAMS) {
      const flag = ctf.flags[side];
      const thief = living.find(({ t }) => t.id === flag.carrier)?.pose;
      const { x, y } = thief ?? flag;
      if (!thief && !isHome(flag)) {
        dot(g, x, y, 17, SHADOW);
        g.lineCap = "round";
        g.beginPath();
        g.arc(x, y, 17, -Math.PI / 2, (flag.left / CTF.lies) * Math.PI * 2 - Math.PI / 2);
        paint(g, null, 6, ART.white);
        paint(g, null, 3, TEAM_COLORS[side]);
      }
      g.save();
      // Near the top the cloth would leave the picture.
      g.translate(clamp(x, 4, W - 30), Math.max(38, y));
      paintFlag(g, side, isCalm() ? 0 : Math.sin(this.clock * 5) * 2);
      g.restore();
    }
  }

  private drawPickups(): void {
    const { g } = this;
    for (const p of this.session?.state.pickups ?? []) {
      ellipse(g, p.x + 1, p.y + 17, 15, 5, SHADOW);
      if (p.age > PICKUP.maxAge - PICKUP_WARNING && this.blink(8)) g.globalAlpha = 0.4;
      g.save();
      g.translate(p.x, p.y + Math.sin(this.clock * 3 + p.x) * 2);
      // A box dropped by a ghost grows until it can be taken.
      const size = 1.15 * (1 - clamp(-p.age / GHOST.boxDelay, 0, 0.8));
      g.scale(size, size);
      paintPowerup(g, p.type);
      g.restore();
      g.globalAlpha = 1;
    }
  }

  private drawMines(): void {
    const { g } = this;
    for (const m of this.session?.state.mines ?? []) {
      g.save();
      g.translate(m.x, m.y);
      ellipse(g, 1, 5, 13, 9, SHADOW);
      for (let i = 0; i < 6; i++) {
        box(g, [-2, -13, 4, 6, 1.8], ART.steel, 1.4);
        g.rotate(Math.PI / 3);
      }
      dot(g, 0, 0, 9.5, powerup("mine").color, 2);
      g.beginPath();
      g.arc(0, 0, 6.5, 3.5, 4.4);
      paint(g, null, 1.8, "rgba(255,255,255,.7)");
      const lit = this.blink(m.age > MINE.armTime ? 4 : 12);
      dot(g, 0, 0, 4, lit ? ART.mineArmed : ART.mineIdle, 1.5);
      g.restore();
    }
  }

  private drawBullets(): void {
    const { g, session } = this;
    if (!session) return;
    for (const b of session.state.bullets) {
      const { x, y } = interpolate(
        session.previous.get(poseKey.bullet(b.id)),
        { x: b.x, y: b.y, a: 0 },
        session.alpha,
      );
      [0.03, 0.055, 0.078].forEach((lag, i) => {
        if (b.age > lag)
          dot(
            g,
            x - b.vx * lag,
            y - b.vy * lag,
            3 - i * 0.7,
            `rgba(255,255,255,${0.95 - i * 0.22})`,
          );
      });
      dot(g, x, y, 4.2, OUTLINE, 1.5, ART.white);
      dot(g, x - 1.3, y - 1.4, 1.2, ART.white);
    }
  }

  private drawMissiles(): void {
    const { g, session } = this;
    if (!session) return;
    const missile = powerup("missile").color;
    for (const m of session.state.missiles) {
      const pose = interpolate(session.previous.get(poseKey.missile(m.id)), m, session.alpha);
      const flame = 4 + Math.sin(this.clock * 40) * 2.5;
      g.save();
      g.translate(pose.x, pose.y);
      g.rotate(pose.a);
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(-9, -3);
      g.lineTo(-13 - flame, 0);
      g.lineTo(-9, 3);
      g.closePath();
      paint(g, ART.gold, 1.5, ART.flame);
      g.beginPath();
      g.moveTo(-9, -7);
      g.lineTo(-2, -3);
      g.lineTo(-2, 3);
      g.lineTo(-9, 7);
      g.closePath();
      paint(g, missile, 1.6);
      box(g, [-9, -4, 14, 8, 3], ART.white, 1.8);
      g.beginPath();
      g.moveTo(4, -4);
      g.quadraticCurveTo(11, -2, 12, 0);
      g.quadraticCurveTo(11, 2, 4, 4);
      g.closePath();
      paint(g, missile, 1.8);
      g.restore();
    }
  }

  /** Only until play begins: from then on, circles stand for sides and power-ups. */
  private drawPlate({ x, y }: { x: number; y: number }, strength: number): void {
    const { g } = this;
    g.globalAlpha = strength;
    dot(g, x, y, OWN.plate, ART.ownPlate, 5.5);
    dot(g, x, y, OWN.plate, null, 2.8, ART.white);
    g.globalAlpha = 1;
  }

  /** Darken the arena except for a circle around each of the players' tanks. */
  private drawDimmed(lit: readonly { x: number; y: number }[], strength: number): void {
    const { g } = this;
    const all = [-W, -H, 3 * W, 3 * H] as const;
    g.save();
    // One clip after the other: in a single path, circles that overlap would cancel out.
    for (const { x, y } of lit) {
      g.beginPath();
      g.rect(...all);
      g.arc(x, y, OWN.light, 0, Math.PI * 2);
      g.clip("evenodd");
    }
    g.globalAlpha = strength;
    g.fillStyle = ART.dimmed;
    g.fillRect(...all);
    for (const { x, y } of lit) dot(g, x, y, OWN.light, null, 8, ART.white);
    g.restore();
  }

  /** "This one is you": a big arrow with a label, above the tank or below it near the top. */
  private drawCue(t: Tank, pose: { x: number; y: number }, strength: number): void {
    const { g } = this;
    const k = this.effects.labelScale;
    const several = (this.session?.localIds.length ?? 0) > 1;
    const text = several ? t.name : vi.youHere;
    const hop = isCalm() ? 0 : Math.abs(Math.sin(this.clock * 6)) * 9;
    const size = 30 * k;
    const tip = 31 + hop;
    const far = tip + 20 * k + size * 0.62;
    const up = pose.y - far - size / 2 > 0 ? -1 : 1;
    g.font = fontOf(size);
    const half = g.measureText(text).width / 2 + 6;
    g.globalAlpha = strength;
    this.drawArrow(pose.x, pose.y + up * tip, 17 * k * up, t.color);
    drawText(
      g,
      text,
      clamp(pose.x, half, W - half),
      pose.y + up * far + size * 0.08,
      size,
      ART.white,
      size * 0.3,
    );
    g.globalAlpha = 1;
  }

  /** A triangle with its tip at a point; `length` goes from there to its flat side. */
  private drawArrow(x: number, y: number, length: number, color: string): void {
    const { g } = this;
    const half = Math.abs(length) * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - half, y + length);
    g.lineTo(x + half, y + length);
    g.closePath();
    g.lineJoin = "round";
    paint(g, color, 3);
  }

  private lookOf(t: Tank): { look?: Look } {
    const look = this.session?.looks[t.id];
    return look ? { look } : {};
  }

  private drawTank(t: Tank, pose: { x: number; y: number; a: number }): void {
    const { g } = this;
    const v = this.visuals.get(t.id);
    if (isTeamId(t.side)) {
      // Closed for one side, dashed for the other, so that it does not take the colours.
      g.setLineDash(t.side === "A" ? [] : [9, 7]);
      g.lineCap = "butt";
      dot(g, pose.x, pose.y, 25, null, 6, ART.white);
      dot(g, pose.x, pose.y, 25, null, 3.5, TEAM_COLORS[t.side]);
      g.setLineDash([]);
    }
    g.save();
    g.translate(pose.x, pose.y);
    g.scale(TANK_SCALE, TANK_SCALE);
    // Just lost a life and cannot lose another yet.
    if (t.buffs.safe > 0 && this.blink(8)) g.globalAlpha = 0.35;
    ellipse(g, 1.5, 5, 19, 15, SHADOW);
    g.rotate(pose.a);
    paintTank(g, t.color, {
      flash: (v?.flash ?? 0) > 0,
      tread: v?.driven ?? 0,
      ...this.lookOf(t),
    });
    g.restore();
    this.drawSpinEffects(t, pose);
    const { shield } = t.buffs;
    if (shield > SHIELD_WARNING || (shield > 0 && this.blink(10))) {
      const r = 29 + Math.sin(this.clock * 6);
      dot(g, pose.x, pose.y, r, ART.shieldGlow, 3, powerup("shield").color);
      g.lineCap = "round";
      g.beginPath();
      g.arc(pose.x, pose.y, r - 6, 3.5, 4.2);
      paint(g, null, 4, ART.white);
    }
  }

  /** Pale, hovering, and with a name, as everybody wants to know who is up to something. */
  private drawGhost(t: Tank, pose: { x: number; y: number; a: number }): void {
    const { g } = this;
    const y = pose.y - 5 + Math.sin(this.clock * 4) * 3;
    ellipse(g, pose.x, pose.y + 14, 13, 4, SHADOW);
    g.globalAlpha = 0.5;
    g.save();
    g.translate(pose.x, y);
    g.rotate(pose.a);
    paintTank(g, t.color, { dead: true, ...this.lookOf(t) });
    g.restore();
    const at = { x: pose.x, y };
    const place = placeNames([this.tagOf(t, at)], ARENA).get(t.id);
    if (place) this.drawName(t, at, place);
    g.globalAlpha = 1;
  }

  /** Whatever changes the rotation shows as a ring that turns the same way, or stands still. */
  private drawSpinEffects(t: Tank, { x, y }: { x: number; y: number }): void {
    const { g } = this;
    for (const [buff, id, turn] of SPIN_EFFECTS) {
      if (t.buffs[buff] <= 0) continue;
      const from = this.clock * turn;
      g.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(x, y, 24, from + (i * Math.PI * 2) / 3, from + (i * Math.PI * 2) / 3 + 1.2);
        paint(g, null, 6, OUTLINE);
        paint(g, null, 3.2, powerup(id).color);
      }
    }
  }

  /** One heart per life, the lost ones hollow, on the side of the tank where its name is not. */
  private drawLives(t: Tank, { x, y }: { x: number; y: number }, nameBelow: boolean): void {
    const { g } = this;
    const max = this.session ? maxLives(this.session.state.config) : 1;
    if (!t.alive || max <= 1) return;
    const half = ((max - 1) * HEART.step) / 2;
    const left = clamp(x, half + HEART.step, W - half - HEART.step) - half;
    for (let i = 0; i < max; i++) {
      g.save();
      g.translate(left + i * HEART.step, y + (nameBelow ? -HEART.gap : HEART.gap));
      traceHeart(g, HEART.r);
      paint(g, i < t.lives ? powerup("heart").color : ART.white, 2);
      g.restore();
    }
  }

  /** Size and place of a name, before it is known on which side of the tank there is room. */
  private tagOf(t: Tank, { x, y }: { x: number; y: number }): NameTag {
    const { g } = this;
    const size = this.nameSize;
    g.font = fontOf(size);
    const mark = isTeamId(t.side) ? size + 3 : 0;
    return {
      ...{ id: t.id, x, y, own: this.isOwn(t) },
      ...{ w: g.measureText(t.name).width + 15 + mark, h: size + 7 },
      gap: t.buffs.shield > 0 ? 35 : 33,
    };
  }

  /** Stays legible on phones. */
  private get nameSize(): number {
    return this.cssScale < SMALL ? 15 : 12;
  }

  /** Lives and names of all tanks in play. `ownStrength`: how clearly the player's own shows. */
  private drawNames(
    living: readonly { t: Tank; pose: { x: number; y: number } }[],
    ownStrength: number,
  ): void {
    const { g } = this;
    const placed = placeNames(
      living.map(({ t, pose }) => this.tagOf(t, pose)),
      ARENA,
      this.nameSides,
    );
    this.nameSides.clear();
    // The player's own last, on top of all others.
    for (const { t, pose } of living.toSorted((a, b) => +this.isOwn(a.t) - +this.isOwn(b.t))) {
      const place = placed.get(t.id);
      if (!place) continue;
      this.nameSides.set(t.id, place.side);
      const own = this.isOwn(t);
      g.globalAlpha = own ? ownStrength : 1;
      this.drawLives(t, pose, place.side === "below");
      if (!own) g.globalAlpha = place.crowded ? NAME_ALPHA.crowded : NAME_ALPHA.bot;
      this.drawName(t, pose, place);
    }
    g.globalAlpha = 1;
  }

  private drawName(t: Tank, pose: { x: number; y: number }, { side, left, top }: PlacedName): void {
    const { g } = this;
    const size = this.nameSize;
    const { w, h } = this.tagOf(t, pose);
    const mark = isTeamId(t.side) ? size + 3 : 0;
    if (this.isOwn(t)) {
      // Points at the tank from behind the name, on whichever side that is.
      const below = side === "below";
      this.drawArrow(pose.x, below ? top - 6 : top + h + 6, below ? 10 : -10, t.color);
    }
    box(g, [left, top, w, h, h / 2], t.color, this.isOwn(t) ? 3 : 2.2);
    drawText(g, t.name, left + (w + mark) / 2, top + h / 2 + 1.2, size, readableOn(t.color));
    if (!isTeamId(t.side)) return;
    g.save();
    g.translate(left + mark / 2 + 5, top + h / 2);
    paintTeam(g, t.side, size * 0.42);
    g.restore();
  }

  private drawCountdown(left: number): void {
    const n = Math.min(3, Math.ceil(left / COUNT_BEAT));
    if (n < 1) return;
    const { g } = this;
    const k = (left % COUNT_BEAT) / COUNT_BEAT;
    g.globalAlpha = Math.min(1, 0.3 + k * 1.4);
    const color = COUNTDOWN[n - 1] ?? ART.white;
    drawText(g, String(n), W / 2, H / 2 + 12, 150 + (1 - k) * 46, color, 26);
    g.globalAlpha = 1;
  }
}
