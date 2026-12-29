import {
  type AchievementId,
  LOOK_SLOTS,
  LOOKS,
  mayWear,
  neededFor,
  PLAIN_LOOK,
  type Look,
  type LookSlot,
  type PlayerTotals,
} from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { boomPicture, tankPicture, trackPicture } from "../render/art.ts";
import { loadSettings } from "../settings.ts";
import { byId, el, img } from "./dom.ts";
import { ICONS } from "./icons.ts";

/** The model is free, and chosen in the menu. */
const SLOTS = LOOK_SLOTS.filter((slot) => slot !== "model");

/** The card where people choose how their tank looks. `wear` rejects when the service says no. */
export function showWardrobe(
  worn: Look,
  totals: PlayerTotals,
  wear: (look: Look) => Promise<void>,
): void {
  const choose = async (look: Look) => {
    byId("looksNote").textContent = "";
    try {
      await wear(look);
      showWardrobe(look, totals, wear);
    } catch {
      byId("looksNote").textContent = vi.looks.failed;
    }
  };
  byId("looks").replaceChildren(
    ...SLOTS.map((slot) => {
      const items = Object.keys(LOOKS[slot]).map((item) => {
        const look = { ...PLAIN_LOOK, [slot]: item };
        const open = mayWear(look, totals);
        const needs = neededFor(slot, item);
        const node = el(
          "button",
          { class: worn[slot] === item ? "on" : "" },
          img(pictureOf(slot, { ...look, model: worn.model })),
          el("span", {}, (vi.looks[slot] as Record<string, string>)[item] ?? item),
          ...(open || needs === null ? [] : [locked(needs)]),
        );
        node.type = "button";
        node.disabled = !open;
        node.setAttribute("aria-pressed", String(worn[slot] === item));
        node.addEventListener("click", () => void choose({ ...worn, [slot]: item }));
        return node;
      });
      const title = el("div", { class: "lb" }, vi.looks.slots[slot]);
      return el("div", {}, title, el("div", { class: "wear" }, ...items));
    }),
  );
}

function locked(needs: AchievementId): HTMLElement {
  const node = el("small", {}, vi.looks.locked(needs));
  node.insertAdjacentHTML("afterbegin", ICONS.lock);
  return node;
}

function pictureOf(slot: LookSlot, look: Look): string {
  if (slot === "pattern") return tankPicture(loadSettings().colors[0], false, 4, look);
  return slot === "track" ? trackPicture(look.track) : boomPicture(look.boom);
}
