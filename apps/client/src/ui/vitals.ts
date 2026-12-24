import { LOCK_TIME, maxLives, POWERUPS, type PowerupId, type Tank } from "@tank/core";
import type { GameView } from "../game/view.ts";
import { vi } from "../i18n/vi.ts";
import { powerupPicture } from "../render/art.ts";
import { byId, el, img } from "./dom.ts";

/** Lives a run in `survival` begins with, so that the lost ones leave a gap. */
const RUN_LIVES = 3;
/** The clocks around the effects move in this many steps. */
const STEPS = 40;

interface Effect {
  id: PowerupId;
  label: string;
  /** Share of its time that is left, from 0 to 1. */
  left: number;
}

/** What is at work on a tank right now. */
export function effectsOf({ buffs }: Pick<Tank, "buffs">): Effect[] {
  return POWERUPS.flatMap(({ id, label, ...def }): Effect[] => {
    const [left, whole] =
      id === "lock"
        ? [buffs.locked, LOCK_TIME]
        : def.kind === "buff"
          ? [buffs[id as keyof typeof buffs], def.duration]
          : [0, 1];
    return left > 0 ? [{ id, label, left: Math.min(1, left / whole) }] : [];
  });
}

/** Lives and effects of the one person at this device, large enough for the corner of an eye. */
export class Vitals {
  private readonly hearts = el("div", { class: "hearts" });
  private readonly effects = el("div", { class: "effects" });
  private lives = -1;
  private signature = "";

  constructor() {
    byId("vitals").append(this.hearts, this.effects);
  }

  /** A new round: nothing was lost yet. */
  reset(): void {
    this.lives = -1;
  }

  /** Cheap to call every frame: only touches what changed. */
  update({ state, localIds }: GameView): void {
    const own = localIds.length === 1 && state.tanks.find((t) => t.id === localIds[0]);
    byId("vitals").hidden = !own;
    if (!own) return;
    const { survival } = state;
    const lives = Math.max(0, survival ? survival.lives : own.alive ? own.lives : 0);
    this.showLives(lives, survival ? Math.max(RUN_LIVES, lives) : maxLives(state.config));
    this.showEffects(own.alive ? effectsOf(own) : []);
  }

  private showLives(lives: number, max: number): void {
    if (lives === this.lives) return;
    const before = this.lives;
    this.lives = lives;
    this.hearts.title = vi.livesLeft(lives);
    this.hearts.replaceChildren(
      ...Array.from({ length: max }, (_, i) => {
        const state = i < lives ? "" : i < before ? "gone lost" : "gone";
        return el("span", { class: state }, "♥");
      }),
    );
  }

  private showEffects(effects: readonly Effect[]): void {
    const signature = effects.map((e) => e.id).join();
    if (signature !== this.signature) {
      this.signature = signature;
      this.effects.replaceChildren(
        ...effects.map((e) =>
          el("span", { title: e.label }, img(powerupPicture(e.id), "", e.label)),
        ),
      );
    }
    effects.forEach(({ left }, i) => {
      const node = this.effects.children[i] as HTMLElement;
      const share = String(Math.ceil(left * STEPS) / STEPS);
      if (node.style.getPropertyValue("--left") !== share) node.style.setProperty("--left", share);
    });
  }
}
