import type { GameState, MatchState } from "@tank/core";
import type { Look } from "@tank/protocol";

export interface Pose {
  x: number;
  y: number;
  a: number;
}

/** A game as the screen sees it, whether it runs in this page or on a server. */
export interface GameView {
  readonly state: GameState;
  readonly match: Pick<MatchState, "round" | "wins" | "target">;
  readonly phase: MatchState["phase"];
  /** Seconds left in the countdown. */
  readonly countdown: number;
  /** Set once somebody has won the match. */
  readonly champion: string | null;
  readonly paused: boolean;
  /** Tanks driven from this device. */
  readonly localIds: readonly string[];
  /** Every tank in `localIds` is destroyed. */
  readonly humansDown: boolean;
  /** The rest of the round is only bots, and can be left out. */
  readonly canSkip?: boolean;
  /** Looks by tank id; who is missing looks plain. */
  readonly looks: Readonly<Record<string, Look>>;
  /** Rounds of a challenge, whoever wins them. */
  readonly roundLimit?: number | null;
  /** The last of them is over. */
  readonly finished?: boolean;
  /** Fraction of the way from `previous` to the current poses. */
  readonly alpha: number;
  /** Earlier poses, keyed by `poseKey`; what is missing here is drawn where it is. */
  readonly previous: ReadonlyMap<string, Pose>;
}

export const poseKey = {
  tank: (id: string) => id,
  bullet: (id: number) => `b${id}`,
  missile: (id: number) => `m${id}`,
};
