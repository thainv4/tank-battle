import { parseLook, type Look } from "@tank/protocol";

const STORAGE_KEY = "tank.look.v1";

/** The look last chosen on this device, for matches that need no service. */
export function loadLook(): Look {
  try {
    return parseLook(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return parseLook(null); // blocked or damaged
  }
}

export function saveLook(look: Look): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(look));
  } catch {
    // Then offline matches show the plain tank.
  }
}
