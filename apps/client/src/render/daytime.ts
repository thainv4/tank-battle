import { DAYLIGHT } from "../theme.ts";
import type { MapArt } from "./maps/types.ts";

export const DAYTIMES = ["morning", "noon", "evening", "night"] as const;
export type Daytime = (typeof DAYTIMES)[number];

export interface Daylight {
  /** What is left of white in the shade. */
  sky: string;
  sunbeam: string;
  /** Number of beams on the ground. */
  beams: number;
}

/** Any time of day but the last one, all equally likely. `random`: from 0 up to 1. */
export function pickDaytime(last: Daytime | null, random: number): Daytime {
  const others = DAYTIMES.filter((time) => time !== last);
  return others[Math.floor(random * others.length)] ?? "noon";
}

/** The light on a map. One that is painted as a night stays one. */
export function daylightOf({ colors, light, night }: MapArt, time: Daytime): Daylight {
  const { beams } = light;
  if (night || time === "evening") return { sky: colors.sky, sunbeam: colors.sunbeam, beams };
  return { ...DAYLIGHT[time], beams };
}
