import { canyon } from "./canyon.ts";
import { island } from "./island.ts";
import { jungle } from "./jungle.ts";
import { lantern } from "./lantern.ts";
import { snow } from "./snow.ts";
import type { MapArt } from "./types.ts";

export type MapId = "jungle" | "island" | "snow" | "canyon" | "lantern";
export const DEFAULT_MAP: MapId = "jungle";

/** Every map there is. They differ in looks only. */
export const MAPS: Readonly<Record<MapId, MapArt>> = { jungle, island, snow, canyon, lantern };

export const isMapId = (id: string): id is MapId => Object.hasOwn(MAPS, id);
