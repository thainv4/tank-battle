import type { ControlMode, MapStyle } from "@tank/core";
import type { Look } from "./looks.ts";

/** Answers of the account service. Dates are ISO strings. */

export interface Account {
  id: string;
  name: string;
  /** What to sign in with. Guests have none: they lose their account with the browser's storage. */
  username: string | null;
  /** A Google account opens this one as well. */
  linked: boolean;
  rating: number;
  look: Look;
}

export interface SignedIn {
  /** Short-lived token for the account service and the game server. */
  access: string;
  account: Account;
}
export interface NewSession extends SignedIn {
  /** Long-lived secret of this device, good for new access tokens. */
  refresh: string;
}

export interface Profile {
  id: string;
  name: string;
  rating: number;
  /** Rated matches. */
  games: number;
  wins: number;
  /** Place in the leaderboard, null before the first rated match. */
  rank: number | null;
}

export type LeaderboardRow = Profile & { rank: number };

export interface HistoryPlayer {
  userId: string | null;
  bot: boolean;
  name: string;
  color: string;
  wins: number;
  kills: number;
  place: number;
  left: boolean;
}

export interface HistoryMatch {
  id: string;
  endedAt: string;
  seconds: number;
  control: ControlMode;
  map: MapStyle;
  target: number;
  rated: boolean;
  /** Rating won or lost by the player whose history this is. */
  ratingChange: number | null;
  players: HistoryPlayer[];
}

export interface HistoryPage {
  matches: HistoryMatch[];
  /** Pass as `before` to get older ones; null at the end. */
  next: string | null;
}

/** Every failure looks like this. */
export interface ApiFailure {
  statusCode: number;
  message: string;
}
