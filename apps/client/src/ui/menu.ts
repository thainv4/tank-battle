import { heroPicture } from "../render/art.ts";
import { choose, hiddenOptions, OPTIONS, shown, type Settings } from "../settings.ts";
import { PLAYERS } from "../theme.ts";
import { byId, img } from "./dom.ts";
import { helpContent } from "./help.ts";
import { OptionGroups } from "./options.ts";

/** Settings menu. Calls `onChange` with the new settings after every click. */
export class Menu {
  private settings: Settings;
  private readonly groups;

  constructor(settings: Settings, onChange: (s: Settings) => void, onStart: () => void) {
    this.settings = settings;
    byId("heroPic").replaceChildren(img(heroPicture(PLAYERS.p1)));
    byId("bStart").addEventListener("click", onStart);
    this.groups = new OptionGroups(OPTIONS, "opt", (key, value) => {
      this.settings = choose(this.settings, key, value);
      onChange(this.settings);
      this.refresh();
    });
    byId("opts").replaceChildren(...this.groups.nodes);
    this.refresh();
  }

  /** Reflect a setting changed elsewhere (the sound button). */
  update(settings: Settings): void {
    this.settings = settings;
    this.refresh();
  }

  private refresh(): void {
    this.groups.show(shown(this.settings), hiddenOptions(this.settings));
    byId("helpDesk").replaceChildren(...helpContent(this.settings));
    byId("helpMob").replaceChildren(...helpContent(this.settings));
  }
}
