import { TANK_COLORS } from "@tank/core";
import { vi } from "../i18n/vi.ts";
import { readableOn } from "../render/color.ts";
import { el } from "./dom.ts";

/** All the colours a tank can have, to choose one from. */
export class ColorPicker {
  readonly node: HTMLElement;
  private readonly title = el("div", { class: "lb" });
  private readonly swatches = new Map<string, HTMLButtonElement>();

  constructor(onPick: (color: string) => void) {
    const grid = el("div", { class: "swatches" });
    for (const { color } of TANK_COLORS) {
      const node = el("button");
      node.type = "button";
      node.style.setProperty("--tank", color);
      node.style.setProperty("--on-tank", readableOn(color));
      node.addEventListener("click", () => {
        onPick(color);
      });
      this.swatches.set(color, node);
      grid.append(node);
    }
    this.node = el("div", {}, this.title, grid);
    this.node.setAttribute("role", "group");
  }

  /** `taken`: who has a colour that is not to be had, by that colour. */
  show(title: string, chosen: string, taken: ReadonlyMap<string, string>): void {
    this.title.textContent = title;
    this.node.setAttribute("aria-label", title);
    for (const { id, color } of TANK_COLORS) {
      const node = this.swatches.get(color);
      if (!node) continue;
      const owner = taken.get(color);
      const name = vi.colors[id];
      const label = owner === undefined ? name : vi.colorTakenBy(name, owner);
      node.title = label;
      node.setAttribute("aria-label", label);
      node.setAttribute("aria-pressed", String(color === chosen));
      node.classList.toggle("on", color === chosen);
      node.disabled = owner !== undefined;
      node.replaceChildren(...(owner === undefined ? [] : [el("span", {}, owner)]));
    }
  }
}
