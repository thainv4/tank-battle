const STORAGE_KEY = "tank.turn-tip.v1";

/** Whether the player has closed the tip to turn the phone. */
export function turnTipHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false; // storage blocked
  }
}

export function hideTurnTip(): void {
  try {
    localStorage.setItem(STORAGE_KEY, "hidden");
  } catch {
    // Storage full or blocked: the tip comes back with the next visit.
  }
}
