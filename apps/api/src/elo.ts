export const START_RATING = 1000;
/** Most points a match can move. */
const K = 32;
/** A lead of this many points means winning ten times as often. */
const SCALE = 400;

export interface Contender {
  rating: number;
  /** 1 = best; equal places are a draw. */
  place: number;
}

/**
 * New ratings after a match of any size: everybody is compared with everybody else as if they had
 * played a duel, and the average counts. Two players make it plain Elo.
 */
export function rate(players: readonly Contender[]): number[] {
  if (players.length < 2) return players.map((p) => p.rating);
  return players.map((p, i) => {
    let surprise = 0;
    players.forEach((o, j) => {
      if (i === j) return;
      const score = p.place < o.place ? 1 : p.place > o.place ? 0 : 0.5;
      surprise += score - 1 / (1 + 10 ** ((o.rating - p.rating) / SCALE));
    });
    return Math.max(0, Math.round(p.rating + (K * surprise) / (players.length - 1)));
  });
}
