import { PLAIN_LOOK } from "@tank/protocol";
import { createSheet } from "./maps/bake.ts";
import { TREAD_GAP, type TankPose } from "./model.ts";
import type { Ctx } from "./shapes.ts";
import { paintSteelBurns } from "./steel.ts";
import { paintTank } from "./tanks.ts";

const FULL = Math.PI * 2;
/** Pictures per full turn. The little that is missing to the real angle is made up for. */
const TURNS = 96;
/** Pictures between one link of the tracks and the next. */
const TREADS = 4;
/** How far a tank reaches from the point it stands on; it is lifted upwards. */
const REACH = { side: 33, up: 47, down: 33 };
/** Pixels of all pictures together: seven tanks, a full turn each, on a large screen. */
const MOST = 24e6;

/** Up to how many lost lives are painted in advance. */
const HURTS = 2;

/** Angles per tank and frame: the countdown has fewer than a hundred frames on a slow device. */
const AT_ONCE = 2;

/**
 * Dozens of new pictures per frame, of hundreds of shapes each, make the GPU fall behind: the
 * countdown then stands still for up to half a second.
 */
const ON_CPU = { willReadFrequently: true };

/** What a tank looks like right now. `turn` is needed: this is for the arena. */
export type LivePose = TankPose & { turn: number };

/**
 * Which picture shows a pose, and what is left to turn it by; null: none does. `steady`: it does
 * not drive. `marks`: lost lives that a picture of their own shows, the same for all colours. With
 * them in the first one, a tank would need all angles again after every hit.
 */
export function tileOf(
  color: string,
  { turn, hurt = 0, kick = 0, tread = 0, look = PLAIN_LOOK }: LivePose,
  steady: boolean,
): { key: string; pose: LivePose; rest: number; marks: number } | null {
  if (kick > 0) return null; // over in a moment
  const plain = look.model === "plain";
  // Animals wag and step as they drive, which hardly ever repeats.
  if (!plain && !steady) return null;
  const n = Math.round((turn / FULL) * TURNS);
  const at = ((n % TURNS) + TURNS) % TURNS;
  // Where tracks come to a halt does not show; every place would need all angles again.
  const part = steady ? 0 : Math.floor(((tread % TREAD_GAP) / TREAD_GAP) * TREADS) / TREADS;
  const link = plain ? part * TREAD_GAP : tread;
  const [own, marks] = plain ? [0, hurt] : [hurt, 0];
  const key = [color, look.model, look.pattern, own, link, at].join();
  const pose = { turn: (at / TURNS) * FULL, hurt: own, tread: link, look };
  return { key, pose, rest: turn - (n / TURNS) * FULL, marks };
}

/**
 * Tanks turn all the time, and each is made of hundreds of shapes. So every angle is painted once
 * and kept: from the second turn on, a tank is a single picture.
 */
export class TankTiles {
  /** The one that has not been used for longest comes first. */
  private readonly tiles = new Map<string, HTMLCanvasElement>();
  /**
   * The marks of lost lives. They wait for a hit that may come late in a round: among the others,
   * they would be the first to go. There are only a few, so all of them stay.
   */
  private readonly marks = new Map<string, HTMLCanvasElement>();
  /** How many pictures of a tank have been painted in advance, by what it looks like. */
  private readonly ready = new Map<string, number>();
  /** The same for the marks. */
  private marksReady = 0;
  /** Pixels per unit of the tank. */
  private scale = 0;

  /**
   * Draw a tank at the origin of `g`, which is not turned; `scale`: pixels per unit there.
   * `steady`: it looks the same as in the last frame, except for its angle.
   */
  draw(g: Ctx, color: string, pose: LivePose, scale: number, steady: boolean): void {
    const tile = tileOf(color, pose, steady);
    if (!tile) {
      g.save();
      g.rotate(pose.turn);
      paintTank(g, color, pose);
      g.restore();
      return;
    }
    const pictures = [this.tankAt(color, tile.pose, tile.key, scale)];
    if (tile.marks) pictures.push(this.marksAt(tile.pose.turn, tile.marks, scale));
    g.save();
    g.rotate(tile.rest);
    for (const picture of pictures) {
      const [w, h] = [picture.width / scale, picture.height / scale];
      g.drawImage(picture, -REACH.side, -REACH.up, w, h);
    }
    g.restore();
  }

  /**
   * Paint a few more angles of a tank that is about to turn, and of the marks that it may get, as
   * long as there are any left. The marks of an animal are part of its picture, so it is painted
   * with them as well, but only where that takes no room from others.
   */
  prepare(color: string, pose: LivePose, scale: number): void {
    const tile = tileOf(color, { ...pose, turn: 0, hurt: 0 }, true);
    if (!tile) return;
    this.fit(scale);
    const looks = tile.pose.look?.model === "plain" ? 1 : 1 + HURTS;
    for (let i = 0; i < AT_ONCE; i++) {
      const done = this.ready.get(tile.key) ?? 0;
      const hurt = Math.floor(done / TURNS);
      if (hurt < looks && (!hurt || this.hasRoom(scale))) {
        this.ready.set(tile.key, done + 1);
        const turn = ((done % TURNS) / TURNS) * FULL;
        const next = tileOf(color, { ...pose, turn, hurt }, true);
        if (next) this.tankAt(color, next.pose, next.key, scale);
      }
      if (this.marksReady < TURNS * HURTS) {
        const n = this.marksReady++;
        this.marksAt(((n % TURNS) / TURNS) * FULL, 1 + Math.floor(n / TURNS), scale);
      }
    }
  }

  /** Pictures of another size are of no use. */
  private fit(scale: number): void {
    if (scale === this.scale) return;
    this.scale = scale;
    this.tiles.clear();
    this.marks.clear();
    this.ready.clear();
    this.marksReady = 0;
  }

  /** Whether one more picture of a tank fits without another one having to go. */
  private hasRoom(scale: number): boolean {
    const [w, h] = sizeAt(scale);
    return (this.tiles.size + 1) * w * h <= MOST;
  }

  private tankAt(color: string, pose: LivePose, key: string, scale: number): HTMLCanvasElement {
    this.fit(scale);
    const { tiles } = this;
    const known = tiles.get(key);
    if (known) {
      tiles.delete(key);
      tiles.set(key, known);
      return known;
    }
    const [oldest] = tiles.keys();
    if (oldest !== undefined && !this.hasRoom(scale)) tiles.delete(oldest);
    const picture = pictureOf(scale, (g) => {
      g.rotate(pose.turn);
      paintTank(g, color, pose);
    });
    tiles.set(key, picture);
    return picture;
  }

  private marksAt(turn: number, hurt: number, scale: number): HTMLCanvasElement {
    this.fit(scale);
    const key = [hurt, turn].join();
    let picture = this.marks.get(key);
    if (!picture) {
      picture = pictureOf(scale, (g) => {
        paintSteelBurns(g, turn, hurt);
      });
      this.marks.set(key, picture);
    }
    return picture;
  }
}

/** Pixels of a picture, `scale` of them per unit of the tank. */
const sizeAt = (scale: number) =>
  [Math.ceil(REACH.side * 2 * scale), Math.ceil((REACH.up + REACH.down) * scale)] as const;

function pictureOf(scale: number, paint: (g: Ctx) => void): HTMLCanvasElement {
  const { canvas, g } = createSheet(...sizeAt(scale), ON_CPU);
  g.setTransform(scale, 0, 0, scale, REACH.side * scale, REACH.up * scale);
  paint(g);
  return canvas;
}
