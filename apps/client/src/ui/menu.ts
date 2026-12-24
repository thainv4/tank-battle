import { LOOKS, type Look } from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { loadLook, saveLook } from "../look-store.ts";
import { heroPicture, tankPicture } from "../render/art.ts";
import { choose, hiddenOptions, MATCH_OPTIONS, type Settings } from "../settings.ts";
import { PLAYERS } from "../theme.ts";
import { byId, el, img } from "./dom.ts";
import { helpContent } from "./help.ts";
import { OptionGroups } from "./options.ts";

/** Settings menu. Calls `onChange` with the new settings, which come back through `update`. */
export class Menu {
  private settings: Settings;
  private readonly groups;

  constructor(settings: Settings, onChange: (s: Settings) => void, onStart: () => void) {
    this.settings = settings;
    byId("bStart").addEventListener("click", onStart);
    this.groups = new OptionGroups(MATCH_OPTIONS, "opt", (key, value) => {
      onChange(choose(this.settings, key, value));
    });
    byId("opts").replaceChildren(...this.groups.nodes);
    this.refresh();
  }

  /** Reflect the settings, and the look worn now. */
  update(settings: Settings): void {
    this.settings = settings;
    this.refresh();
  }

  private refresh(): void {
    this.showModels();
    this.groups.show(this.settings, hiddenOptions(this.settings));
    byId("helpDesk").replaceChildren(...helpContent(this.settings));
    byId("helpMob").replaceChildren(...helpContent(this.settings));
  }

  /** The tank to play with, and a button for each model of it. */
  private showModels(): void {
    const look = loadLook();
    byId("heroPic").replaceChildren(img(heroPicture(PLAYERS.p1, look)));
    const box = byId("models");
    const models = Object.keys(LOOKS.model) as Look["model"][];
    if (!box.children.length)
      box.append(
        ...models.map((model) => {
          const node = el("button", {}, img(""), el("span", {}, vi.looks.model[model]));
          node.type = "button";
          node.addEventListener("click", () => {
            saveLook({ ...loadLook(), model });
            this.showModels();
          });
          return node;
        }),
      );
    // The buttons stay, so that the one just pressed keeps the focus.
    models.forEach((model, i) => {
      const node = box.children[i] as HTMLElement;
      const on = look.model === model;
      node.classList.toggle("on", on);
      node.setAttribute("aria-pressed", String(on));
      const picture = node.querySelector("img");
      if (picture) picture.src = tankPicture(PLAYERS.p1, false, 4, { ...look, model });
    });
  }
}
