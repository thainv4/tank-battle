import { areFoes, POWERUPS, type PowerupId } from "@tank/core";
import type { SessionEvent } from "../game/session.ts";
import type { GameView } from "../game/view.ts";

const STORAGE_KEY = "tank.powerups-seen.v1";

/** `reversed`: somebody else took the box that turns this tank the other way. */
export type Lesson = PowerupId | "reversed";
const LESSONS: readonly string[] = [...POWERUPS.map((p) => p.id), "reversed"];

type Store = Pick<Storage, "getItem" | "setItem">;

/** Finds out when the player meets a power-up for the first time on this device. */
export class FirstTimes {
  private readonly store: Store;
  private readonly seen: Set<string>;

  constructor(store: Store) {
    this.store = store;
    this.seen = new Set(this.load());
  }

  /** What to explain after these events; each lesson comes only once. */
  watch(events: readonly SessionEvent[], { state, localIds }: GameView): Lesson | null {
    let found: Lesson | null = null;
    for (const e of events) {
      if (e.type !== "pickupTaken") continue;
      const taker = state.tanks.find((t) => t.id === e.tank);
      const lesson = localIds.includes(e.tank)
        ? e.powerup
        : e.powerup === "reverse" &&
            taker &&
            state.tanks.some((t) => t.alive && localIds.includes(t.id) && areFoes(t, taker))
          ? "reversed"
          : null;
      if (!lesson || this.seen.has(lesson) || found) continue;
      found = lesson;
      this.seen.add(lesson);
      this.save();
    }
    return found;
  }

  private load(): string[] {
    try {
      const data: unknown = JSON.parse(this.store.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(data)
        ? data.filter((id: unknown): id is string => LESSONS.includes(String(id)))
        : [];
    } catch {
      return []; // storage blocked, or not ours
    }
  }

  private save(): void {
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify([...this.seen]));
    } catch {
      // Storage full or blocked: explained again with the next visit.
    }
  }
}
