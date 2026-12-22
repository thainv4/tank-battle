import type { ControlMode, MapStyle } from "@tank/core";
import type { Look } from "./looks.ts";

/** What the game server reports to the account service once a match is over. */
export interface MatchResult {
  /** Random UUID chosen by the game server; reporting the same match twice counts once. */
  id: string;
  startedAt: string;
  endedAt: string;
  control: ControlMode;
  map: MapStyle;
  target: number;
  rounds: number;
  /** Quick matches change ratings, private rooms do not. */
  rated: boolean;
  players: PlayerResult[];
}

export interface PlayerResult {
  /** Account, or null for bots and anonymous players. */
  userId: string | null;
  botId: string | null;
  name: string;
  color: string;
  wins: number;
  kills: number;
  /** 1 = champion. Players who left come last; equal results share a place. */
  place: number;
  left: boolean;
}

/** Claims of an access token issued by the account service. */
export interface AccessClaims {
  sub: string;
  name: string;
  rating: number;
  /** Only items this account has earned. */
  look: Look;
}
export const TOKEN_ISSUER = "tank-api";
export const TOKEN_AUDIENCE = "tank";
