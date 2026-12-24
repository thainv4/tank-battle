/** A name to put next to a tank, in world units. */
export interface NameTag {
  id: string;
  /** Middle of the tank. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** From the middle of the tank to the near edge of the name. */
  gap: number;
  /** Driven from this device: comes first, and nothing may cover its tank. */
  own: boolean;
}
export type NameSide = "above" | "below";
export interface PlacedName {
  side: NameSide;
  /** Left and top edge. */
  left: number;
  top: number;
  /** There was no room: it has to share the place with another name. */
  crowded: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Kept free between a name and the border. */
const EDGE = 4;
/** Extra room above a tank before its name moves back up there, so that it does not flicker. */
const RETURN_ROOM = 8;
/** Half the side of the square kept free around the player's own tank. */
const OWN_TANK = 20;

const overlap = (a: Box, b: Box, margin = 0) =>
  a.x < b.x + b.w + margin &&
  b.x < a.x + a.w + margin &&
  a.y < b.y + b.h + margin &&
  b.y < a.y + a.h + margin;

/**
 * Put every name above its tank, or below where another name or the border is in the way.
 * `before`: the sides in the last frame.
 */
export function placeNames(
  tags: readonly NameTag[],
  arena: { width: number; height: number },
  before: ReadonlyMap<string, NameSide> = new Map(),
): Map<string, PlacedName> {
  const out = new Map<string, PlacedName>();
  const taken: Box[] = tags
    .filter((t) => t.own)
    .map((t) => ({ x: t.x - OWN_TANK, y: t.y - OWN_TANK, w: 2 * OWN_TANK, h: 2 * OWN_TANK }));
  const ownTanks = taken.length;
  for (const tag of [...tags.filter((t) => t.own), ...tags.filter((t) => !t.own)]) {
    const { w, h, gap } = tag;
    const x = Math.max(EDGE, Math.min(arena.width - w - EDGE, tag.x - w / 2));
    const boxes = {
      above: { x, y: tag.y - gap - h, w, h },
      below: { x, y: tag.y + gap, w, h },
    };
    // The names of two people may cover each other's tank rather than hide.
    const others = tag.own ? taken.slice(ownTanks) : taken;
    const inside = (side: NameSide) =>
      side === "above" ? boxes.above.y >= EDGE : boxes.below.y + h <= arena.height - EDGE;
    const free = (side: NameSide) => {
      const margin = side === "above" && before.get(tag.id) === "below" ? RETURN_ROOM : 0;
      return inside(side) && !others.some((o) => overlap(boxes[side], o, margin));
    };
    const usual: NameSide = inside("above") ? "above" : "below";
    const side = free("above") ? "above" : free("below") ? "below" : usual;
    const box = boxes[side];
    out.set(tag.id, { side, left: box.x, top: box.y, crowded: !free(side) && !tag.own });
    taken.push(box);
  }
  return out;
}
