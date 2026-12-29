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
  type Tank,
} from "@tank/core";
import type { Highlight } from "../game/highlights.ts";
import { COUNT_BEAT, interpolate, type SessionEvent } from "../game/session.ts";
import { poseKey, type GameView, type Pose } from "../game/view.ts";
import { vi } from "../i18n/vi.ts";
import { isCalm } from "../motion.ts";
import type { Settings } from "../settings.ts";
import { ART, COUNTDOWN, TEAM_COLORS } from "../theme.ts";
import type { Look } from "@tank/protocol";
import { paintFlag, paintPowerup, paintTeam, traceHeart } from "./art.ts";
import { paintTank } from "./tanks.ts";
import { readableOn } from "./color.ts";
import { Effects } from "./effects.ts";
import { LYING, STANDING, type Facing } from "./facing.ts";
import { daylightOf, pickDaytime } from "./daytime.ts";
import { Decals } from "./layers.ts";
import { Lights, lampsOf } from "./lights.ts";
import { MAPS, type MapId } from "./maps/index.ts";
import { Scene } from "./maps/scene.ts";
import type { View } from "./maps/types.ts";
import { Workshop } from "./maps/workshop.ts";
import { Pace } from "./pace.ts";
import { paintShell } from "./particles.ts";
import { paintDome, paintShadow } from "./solid.ts";
import { spotlight } from "./spotlight.ts";
import { Stamps } from "./stamps.ts";
import { TankTiles, type LivePose } from "./tank-tiles.ts";
import { placeNames, type NameSide, type NameTag, type PlacedName } from "./names.ts";
import { box, dot, ellipse, OUTLINE, paint, type Ctx } from "./shapes.ts";
import { drawText, fontOf } from "./text.ts";

/** Limits of what is drawn, for screens with very many pixels. */
const MAX = { ratio: 2, pixels: 4.2e6 };
/** On the canvas while there is nothing to show; style.css fades it out and in. */
const WAITING = "waiting";
/** Tanks are drawn slightly larger than their hit circle. */
const TANK_SCALE = 1.08;
/** Below this many CSS px per world px (phones), text is drawn larger. */
const SMALL = 0.6;
/** How long a gun takes to come back after a shot. */
const RECOIL_TIME = 0.1;
/** Seconds that a bullet needs for the length of its tail. */
const TAIL = 0.15;
const TRACK_SPACING = 8;
/** How much of a light in the sky outshines the daylight. */
const SKY_GLARE = 0.2;
/** The shield: its radius, and how far its middle is above the ground. */
const DOME = { r: 30, up: 6 };
/** Buffs blink when this many seconds are left. */
const SHIELD_WARNING = 1.5;
const PICKUP_WARNING = 5;
/** Hearts next to a tank: size, distance from each other and from the tank, room for each. */
const HEART = { r: 4.6, step: 12, gap: 30, room: 8 };
/** Names of others step back behind the game, further where they cover something. */
const NAME_ALPHA = { bot: 0.85, crowded: 0.3 };
/** Room for the line around a name. */
const NAME_EDGE = 2;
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

interface TankVisual {
  x: number;
  y: number;
  driven: number;
  sinceTrack: number;
  /** Seconds until the gun is back in place. */
  recoil: number;
  /** It neither drives nor is pushed. */
  steady: boolean;
}

function freshVisual({ x, y }: Tank): TankVisual {
  return { x, y, driven: 0, sinceTrack: 0, recoil: 0, steady: true };
}

/** What is left of the arena inside the outer `rings` rings. */
function ringRect(
  { width, height }: Facing,
  rings: number,
): [x: number, y: number, w: number, h: number] {
  const edge = rings * ARENA.cell;
  return [edge, edge, width - 2 * edge, height - 2 * edge];
}

/** Trace the ground between two of these rectangles; fill it with the "evenodd" rule. */
function traceRing(g: Ctx, facing: Facing, outer: number, inner: number): void {
  g.beginPath();
  g.rect(...ringRect(facing, outer));
  g.rect(...ringRect(facing, inner));
}

/** Draws a session on a canvas. Reads the state, never changes it. */
export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  /** Where the arena goes; the canvas around it shows the rest of the map. */
  private frame: HTMLElement | null = null;
  private readonly observer = new ResizeObserver(() => {
    this.fit();
  });
  private readonly g: Ctx;
  private readonly workshop = new Workshop();
  private map: MapId;
  private scene: Scene;
  private view: View | null = null;
  private facing = LYING;
  private readonly decals = new Decals();
  private effects: Effects;
  private readonly visuals = new Map<string, TankVisual>();
  private session: GameView | null = null;
  /** Pixels per world unit, and the pixel at which the arena begins. */
  private scale = 1;
  private origin = { x: 0, y: 0 };
  private cssScale = 1;
  private clock = 0;
  /** Where the names were in the last frame. */
  private readonly nameSides = new Map<string, NameSide>();
  /** Where the view is being pulled to, and for how much longer. */
  private focus = { x: 0, y: 0, left: 0 };
  private readonly lights = new Lights();
  private readonly tiles = new TankTiles();
  private readonly stamps = new Stamps();
  private readonly pace = new Pace();
  private graphics: Settings["graphics"] = "auto";
  private weather = true;
  /** Another one each round. */
  private daytime = pickDaytime(null, Math.random());
  /** Seconds since the player's tank last landed in the middle of a round. */
  private sinceArrival = Infinity;

  constructor(canvas: HTMLCanvasElement, map: MapId) {
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Canvas 2D is not available");
    this.canvas = canvas;
    this.g = g;
    this.map = map;
    this.scene = this.sceneOf(map);
    this.effects = new Effects(this.decals, MAPS[map].colors);
  }

  private sceneOf(map: MapId): Scene {
    return new Scene(
      MAPS[map],
      (order, done) => {
        this.workshop.order(map, order, done);
      },
      () => {
        this.draw();
      },
    );
  }

  setMap(map: MapId): void {
    if (map === this.map) return;
    this.map = map;
    const { labelScale, facing } = this.effects;
    this.scene = this.sceneOf(map);
    this.effects = new Effects(this.decals, MAPS[map].colors);
    Object.assign(this.effects, { labelScale, facing });
    if (this.view) this.scene.setView(this.view);
  }

  /** How much there is to see. A change gives the device another chance to keep up. */
  configure({ graphics, weather }: Pick<Settings, "graphics" | "weather">): void {
    if (graphics !== this.graphics) this.pace.reset();
    this.graphics = graphics;
    this.weather = weather;
  }

  /** Lights are the first to go when the device is too slow. */
  private get isLit(): boolean {
    return this.graphics === "auto" ? this.pace.level < 1 : this.graphics === "high";
  }

  private get hasWeather(): boolean {
    return this.weather && !isCalm() && (this.graphics !== "auto" || this.pace.level < 2);
  }

  /** Draw the arena where `frame` is, an element of the screen that is shown now. */
  setFrame(frame: HTMLElement): void {
    this.frame = frame;
    this.observer.disconnect();
    // The frame also moves when what is next to it grows or shrinks.
    const around = frame.closest("section")?.children ?? [];
    for (const node of [this.canvas, ...around, frame]) this.observer.observe(node);
    // Not only once the observer calls: until then, the map would be ordered for the old place.
    this.fit();
  }

  /** Whether the arena can be seen; if not, it is still being painted. */
  get isReady(): boolean {
    return !this.canvas.classList.contains(WAITING);
  }

  /** What the screen adds to every angle of the game. */
  get turn(): number {
    return this.facing.turn;
  }

  private get shade(): string {
    return this.scene.art.colors.shade;
  }

  attach(session: GameView | null): void {
    this.session = session;
    this.scene.reset();
  }

  handle(events: readonly SessionEvent[]): void {
    const { session } = this;
    if (!session) return;
    for (const e of events) {
      if (e.type === "roundStarted") this.resetRound();
      else if (e.type === "shoot" || e.type === "missileLaunched") {
        const v = this.visuals.get(e.tank);
        if (v) v.recoil = RECOIL_TIME;
      } else if (e.type === "tankArrived" && session.localIds.includes(e.tank))
        this.sinceArrival = 0;
      this.effects.handle(e, session);
    }
  }

  highlight(h: Highlight): void {
    this.effects.highlight(h);
    if (h.kind === "finalKill" && !isCalm()) this.focus = { x: h.x, y: h.y, left: ZOOM.time };
  }

  /** Advance animations by the seconds that `passed` since the last frame; frozen while paused. */
  update(passed: number): void {
    const { session } = this;
    if (!session || session.paused) return;
    // The countdown is busy with what is painted in advance, which says nothing about the game.
    if (session.phase === "play") this.pace.add(passed);
    const dt = Math.min(passed, 0.1);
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
      v.recoil = Math.max(0, v.recoil - dt);
      // While rotating in place a tank may still be nudged; only forward motion leaves tracks.
      const moved = Math.hypot(t.x - v.x, t.y - v.y);
      v.x = t.x;
      v.y = t.y;
      v.driven += moved;
      v.steady = moved === 0 && !t.moving;
      v.sinceTrack += moved;
      if (t.alive && v.sinceTrack > TRACK_SPACING) {
        v.sinceTrack = 0;
        this.decals.track(t.x, t.y, t.a, session.looks[t.id]?.track);
      }
    }
  }

  draw(): void {
    const { g, session, scale, effects, canvas, view } = this;
    if (!session) return;
    const { state } = session;
    const isReady = this.scene.update(state.maze, session.match.round);
    canvas.classList.toggle(WAITING, !isReady);
    if (!isReady || !view) return;
    // Only now, as this clears the canvas: what was there before may fade out.
    if (canvas.width !== view.w || canvas.height !== view.h)
      [canvas.width, canvas.height] = [view.w, view.h];
    const sway = isCalm() ? null : effects.sway;

    // In quickly, out slowly, and always around the focus so that the map keeps filling the view.
    const { focus, origin, facing } = this;
    const middle = facing.at(focus);
    const zoom = 1 + ZOOM.by * Math.sin(Math.PI * (focus.left / ZOOM.time) ** 2);
    const size = scale * zoom;
    const x = origin.x + middle.x * (scale - size);
    const y = origin.y + middle.y * (scale - size);
    g.setTransform(size, 0, 0, size, x, y);
    if (sway) {
      this.scene.drawFloor(g); // shows along the edges of the shaken one
      g.setTransform(size, 0, 0, size, x + sway.x * scale, y + sway.y * scale);
    }
    this.scene.drawFloor(g);
    const time = isCalm() ? 0 : this.clock;
    this.scene.drawWaves(g, time);
    g.drawImage(this.decals.canvas, 0, 0, facing.width, facing.height);
    const poses = state.tanks.map((t) => ({ t, pose: this.poseOf(t) }));
    const living = poses.filter(({ t }) => t.alive);
    const { scene, isLit, hasWeather } = this;
    const { weather } = scene.art;
    if (hasWeather) weather.ground?.(g, view, time);
    this.drawBases();
    this.drawShadows(living);
    this.drawPickups();
    this.drawMines();
    scene.drawWalls(g);
    this.drawWater();
    if (isLit) {
      const seen = living.map(({ pose }) => pose);
      const lamps = lampsOf(session, seen, effects.flashes, facing);
      if (hasWeather)
        for (const light of weather.lights?.(view, time) ?? [])
          lamps.push({ ...light, glare: SKY_GLARE });
      this.lights.apply(
        g,
        view,
        scene.walls,
        seen,
        lamps,
        daylightOf(scene.art, this.daytime),
        scene.art.light.shine,
        time,
      );
    }
    this.drawWarning();
    this.drawArrivals();
    effects.drawLow(g);
    this.drawBullets();
    this.drawMissiles();

    const own = living.filter(({ t }) => this.isOwn(t));
    const { dim, cue } = spotlight(session, this.sinceArrival);
    if (dim > 0) for (const { pose } of own) this.drawPlate(pose, dim);
    if (!isLit) for (const { pose } of living) scene.drawHeadlight(g, pose);
    const inOrder = living.toSorted((a, b) => a.pose.y - b.pose.y);
    const { wallPicture } = scene;
    if (wallPicture && isLit)
      this.lights.prepareWalls(
        view,
        wallPicture,
        inOrder.map(({ pose }) => pose),
      );
    for (const [i, { t, pose }] of inOrder.entries()) {
      this.drawTank(t, pose);
      if (isLit)
        scene.drawCover(g, pose, () => {
          this.lights.drawWalls(g, view, i, pose);
        });
      else scene.drawCover(g, pose);
    }
    for (const { t, pose } of poses) if (t.ghost) this.drawGhost(t, pose);
    this.drawFlags(living);
    effects.draw(g);
    if (!isCalm()) scene.drawAir(g, time);
    if (hasWeather) weather.sky(g, view, time);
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

  /** Fill the canvas with the map, with the arena where the frame is. */
  private fit(): void {
    const { canvas } = this;
    const all = canvas.getBoundingClientRect();
    const frame = this.frame?.getBoundingClientRect();
    if (!all.width || !frame?.width) return; // hidden
    const most = Math.sqrt(MAX.pixels / (all.width * all.height));
    const ratio = Math.min(devicePixelRatio || 1, MAX.ratio, most);
    const [w, h] = [Math.round(all.width * ratio), Math.round(all.height * ratio)];
    const facing = frame.height > frame.width ? STANDING : LYING;
    const scale = (frame.width * ratio) / facing.width;
    const [x, y] = [(frame.left - all.left) * ratio, (frame.top - all.top) * ratio];
    const { origin } = this;
    const same =
      this.view?.w === w &&
      this.view.h === h &&
      [scale - this.scale, x - origin.x, y - origin.y].every((d) => Math.abs(d) < 0.01);
    if (same) return;
    this.scale = scale;
    this.origin = { x, y };
    this.facing = this.effects.facing = facing;
    this.decals.face(facing);
    this.cssScale = frame.width / facing.width;
    this.effects.labelScale = this.cssScale < SMALL ? 1.5 : 1;
    this.view = {
      ...{ width: facing.width, height: facing.height, scale, w, h },
      ...{ x0: -x / scale, y0: -y / scale, x1: (w - x) / scale, y1: (h - y) / scale },
    };
    this.scene.setView(this.view);
    this.draw();
  }

  private resetRound(): void {
    this.daytime = pickDaytime(this.daytime, Math.random());
    this.effects.clear();
    this.decals.clear();
    this.visuals.clear();
    this.nameSides.clear();
    this.focus.left = 0;
    this.sinceArrival = Infinity;
    for (const t of this.session?.state.tanks ?? []) this.visuals.set(t.id, freshVisual(t));
    this.scene.reset();
  }

  private poseOf(t: Tank) {
    const s = this.session;
    return this.seen(interpolate(s?.previous.get(poseKey.tank(t.id)), t, s?.alpha ?? 1));
  }

  /** Where and at which angle something is on the screen. */
  private seen(pose: Pose): Pose {
    return { ...this.facing.at(pose), a: pose.a + this.facing.turn };
  }

  /** On/off signal at `hz` toggles per second. */
  private blink(hz: number): boolean {
    return Math.floor(this.clock * hz) % 2 === 1;
  }

  private get rings(): { closed: number; unsafe: number } {
    const state = this.session?.state;
    if (!state) return { closed: 0, unsafe: 0 };
    const [zone, time] = [zoneOf(state.config), zoneTime(state)];
    return { closed: closedRings(zone, time), unsafe: unsafeRings(zone, time) };
  }

  /** Where rings of the arena are gone. */
  private drawWater(): void {
    const { closed } = this.rings;
    if (closed > 0) this.scene.drawWater(this.g, closed, isCalm() ? 0 : this.clock);
  }

  /** It blinks where the next ring will go, as bright in the shade as anywhere. */
  private drawWarning(): void {
    const { g } = this;
    const { closed, unsafe } = this.rings;
    if (unsafe <= closed) return;
    traceRing(g, this.facing, closed, unsafe);
    g.globalAlpha = this.blink(5) ? 0.5 : 0.25;
    g.fillStyle = ART.mineArmed;
    g.fill("evenodd");
    g.globalAlpha = 1;
  }

  /** Where a tank is about to land: a ring that closes in, in the colour of the tank. */
  private drawArrivals(): void {
    const { g } = this;
    for (const arrival of this.session?.state.survival?.arrivals ?? []) {
      const { left, color, botId } = arrival;
      const { x, y } = this.facing.at(arrival);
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
      const { x, y } = this.facing.at(baseOf(side));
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
      const { x, y } = thief ?? this.facing.at(flag);
      if (!thief && !isHome(flag)) {
        dot(g, x, y, 17, this.shade);
        g.lineCap = "round";
        g.beginPath();
        g.arc(x, y, 17, -Math.PI / 2, (flag.left / CTF.lies) * Math.PI * 2 - Math.PI / 2);
        paint(g, null, 6, ART.white);
        paint(g, null, 3, TEAM_COLORS[side]);
      }
      g.save();
      // Near the top the cloth would leave the picture.
      g.translate(clamp(x, 4, this.facing.width - 30), Math.max(38, y));
      paintFlag(g, side, isCalm() ? 0 : Math.sin(this.clock * 5) * 2);
      g.restore();
    }
  }

  private drawPickups(): void {
    const { g } = this;
    for (const p of this.session?.state.pickups ?? []) {
      const { x, y } = this.facing.at(p);
      ellipse(g, x + 1, y + 17, 15, 5, this.shade);
      if (p.age > PICKUP.maxAge - PICKUP_WARNING && this.blink(8)) g.globalAlpha = 0.4;
      g.save();
      g.translate(x, y + Math.sin(this.clock * 3 + p.x) * 2);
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
      const { x, y } = this.facing.at(m);
      g.save();
      g.translate(x, y);
      ellipse(g, 1, 5, 13, 9, this.shade);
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
      // It cannot reach back further than where it was fired.
      const lag = Math.min(TAIL, b.age);
      const owner = session.state.tanks.find((t) => t.id === b.owner);
      paintShell(
        g,
        this.facing.at({ x, y }),
        this.facing.at({ x: x - b.vx * lag, y: y - b.vy * lag }),
        owner?.color ?? ART.gold,
      );
    }
  }

  private drawMissiles(): void {
    const { g, session } = this;
    if (!session) return;
    const missile = powerup("missile").color;
    for (const m of session.state.missiles) {
      const pose = this.seen(
        interpolate(session.previous.get(poseKey.missile(m.id)), m, session.alpha),
      );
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
    g.save();
    // One clip after the other: in a single path, circles that overlap would cancel out.
    for (const { x, y } of lit) {
      g.beginPath();
      this.scene.trace(g);
      g.arc(x, y, OWN.light, 0, Math.PI * 2);
      g.clip("evenodd");
    }
    g.globalAlpha = strength;
    g.fillStyle = ART.dimmed;
    g.beginPath();
    this.scene.trace(g);
    g.fill();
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
      clamp(pose.x, half, this.facing.width - half),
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

  private livePoseOf(t: Tank, turn: number): LivePose {
    const v = this.visuals.get(t.id);
    return {
      turn,
      hurt: this.session ? maxLives(this.session.state.config) - t.lives : 0,
      kick: (v?.recoil ?? 0) / RECOIL_TIME,
      tread: v?.driven ?? 0,
      ...this.lookOf(t),
    };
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
    const seen = this.livePoseOf(t, pose.a);
    this.tiles.draw(g, t.color, seen, this.scale * TANK_SCALE, v?.steady ?? true);
    // Nobody moves yet, which leaves time for what comes.
    if (this.session?.phase === "count") this.tiles.prepare(t.color, seen, this.scale * TANK_SCALE);
    g.restore();
    this.drawSpinEffects(t, pose);
    const { shield } = t.buffs;
    if (shield > SHIELD_WARNING || (shield > 0 && this.blink(10))) {
      g.save();
      g.translate(pose.x, pose.y - DOME.up);
      paintDome(g, DOME.r + Math.sin(this.clock * 6) * 0.7, powerup("shield").color);
      g.restore();
    }
  }

  /** On the ground, so that a wall in front hides them. */
  private drawShadows(living: readonly { pose: Pose }[]): void {
    const { g } = this;
    for (const { pose } of living) {
      g.save();
      g.translate(pose.x, pose.y);
      g.scale(TANK_SCALE, TANK_SCALE);
      paintShadow(g, pose.a, this.shade);
      g.restore();
    }
  }

  /** Pale, hovering, and with a name, as everybody wants to know who is up to something. */
  private drawGhost(t: Tank, pose: { x: number; y: number; a: number }): void {
    const { g } = this;
    const y = pose.y - 5 + Math.sin(this.clock * 4) * 3;
    ellipse(g, pose.x, pose.y + 14, 13, 4, this.shade);
    g.globalAlpha = 0.5;
    g.save();
    g.translate(pose.x, y);
    g.rotate(pose.a);
    paintTank(g, t.color, { dead: true, ...this.lookOf(t) });
    g.restore();
    const at = { x: pose.x, y };
    const place = placeNames([this.tagOf(t, at)], this.facing).get(t.id);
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
    const left = clamp(x, half + HEART.step, this.facing.width - half - HEART.step) - half;
    const { room } = HEART;
    const top = y + (nameBelow ? -HEART.gap : HEART.gap) - room;
    const size = [2 * (half + room), 2 * room] as const;
    this.stamps.draw(
      g,
      `lives ${t.lives}/${max}`,
      [left - room, top, ...size],
      this.scale,
      (own) => {
        own.translate(room, room);
        for (let i = 0; i < max; i++) {
          traceHeart(own, HEART.r);
          paint(own, i < t.lives ? powerup("heart").color : ART.white, 2);
          own.translate(HEART.step, 0);
        }
      },
    );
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
      gap: t.buffs.shield > 0 ? 38 : 35,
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
      this.facing,
      this.nameSides,
    );
    this.nameSides.clear();
    // The player's own last, on top of all others.
    for (const { t, pose } of living.toSorted((a, b) => +this.isOwn(a.t) - +this.isOwn(b.t))) {
      const place = placed.get(t.id);
      if (!place) continue;
      this.nameSides.set(t.id, place.side);
      const own = this.isOwn(t);
      // In steps, as each strength takes a picture of its own.
      g.globalAlpha = own ? Math.round(ownStrength * 20) / 20 : 1;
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
    const own = this.isOwn(t);
    // The width also tells apart the fonts, before and after they are loaded.
    const key = ["name", t.name, t.color, t.side, own, size, w].join();
    const area = [left - NAME_EDGE, top - NAME_EDGE, w + 2 * NAME_EDGE, h + 2 * NAME_EDGE] as const;
    this.stamps.draw(g, key, area, this.scale, (g) => {
      g.translate(NAME_EDGE, NAME_EDGE);
      box(g, [0, 0, w, h, h / 2], t.color, own ? 3 : 2.2);
      drawText(g, t.name, (w + mark) / 2, h / 2 + 1.2, size, readableOn(t.color));
      if (!isTeamId(t.side)) return;
      g.translate(mark / 2 + 5, h / 2);
      paintTeam(g, t.side, size * 0.42);
    });
  }

  private drawCountdown(left: number): void {
    const n = Math.min(3, Math.ceil(left / COUNT_BEAT));
    if (n < 1) return;
    const { g } = this;
    const k = (left % COUNT_BEAT) / COUNT_BEAT;
    g.globalAlpha = Math.min(1, 0.3 + k * 1.4);
    const color = COUNTDOWN[n - 1] ?? ART.white;
    const { width, height } = this.facing;
    drawText(g, String(n), width / 2, height / 2 + 12, 150 + (1 - k) * 46, color, 26);
    g.globalAlpha = 1;
  }
}
