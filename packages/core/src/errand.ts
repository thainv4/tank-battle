import { CTF_BOT } from "./data/bots.ts";
import { baseOf, isHome, otherTeam } from "./ctf.ts";
import { distance } from "./math.ts";
import { isTeamId } from "./sides.ts";
import type { GameState, Tank } from "./types.ts";

type Point = Pick<Tank, "x" | "y">;

/** What a bot is up to besides fighting. */
export interface Errand extends Point {
  /** Keep driving with an enemy in sight, and only shoot at what lies on the way. */
  urgent: boolean;
  /** Being this close to the point is enough: then it stays and looks out. */
  within: number;
}

/**
 * Where the flags call a bot; null = nowhere, it may hunt. One tank of a side attacks, the one
 * nearest to the other flag. People only count once they are on the other half: who stays at home,
 * or does nothing at all, leaves the attack to the bot.
 */
export function errandOf(state: GameState, t: Tank): Errand | null {
  const { ctf } = state;
  if (!ctf || !isTeamId(t.side)) return null;
  const mine = ctf.flags[t.side];
  const theirs = ctf.flags[otherTeam(t.side)];
  const home = baseOf(t.side);
  if (theirs.carrier === t.id) return { ...home, urgent: true, within: 0 };

  const crew = state.tanks.filter((o) => o.alive && o.side === t.side);
  /** The first in the roster wins a tie. */
  const isNearest = (p: Point, among: readonly Tank[]) =>
    among.reduce((best, o) => (distance(o, p) < distance(best, p) ? o : best)) === t;
  const away = baseOf(otherTeam(t.side));
  const raiders = crew.filter((o) => o.botId !== null || distance(o, away) < distance(o, home));
  const isRaider = isNearest(theirs, raiders);
  /** Bots that have their hands free. */
  const helpers = crew.filter((o) => o.botId !== null && o.id !== theirs.carrier);
  const lying = mine.carrier === null && !isHome(mine);
  if (lying && isNearest(mine, helpers)) return { x: mine.x, y: mine.y, urgent: true, within: 0 };
  // The thief: catch up, but stop to shoot.
  if (mine.carrier !== null && (theirs.carrier !== null || !isRaider))
    return { x: mine.x, y: mine.y, urgent: false, within: 0 };
  if (theirs.carrier !== null) return null;
  // Stopping for every fight on the way, hardly anybody ever got there.
  if (isRaider) return { x: theirs.x, y: theirs.y, urgent: true, within: 0 };
  return { ...home, urgent: false, within: CTF_BOT.guard };
}
