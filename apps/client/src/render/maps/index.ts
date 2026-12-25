import { jungle } from "./jungle.ts";
import type { MapArt } from "./types.ts";

/** Every map there is. They differ in looks only. */
export const MAPS = { jungle } satisfies Record<string, MapArt>;
export type MapId = keyof typeof MAPS;
export const DEFAULT_MAP: MapId = "jungle";
