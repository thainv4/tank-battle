import { choose, DEVICE_OPTIONS, hiddenDeviceOptions, shown, type Settings } from "../settings.ts";
import { setUpDialog } from "./dialog.ts";
import { byId } from "./dom.ts";
import { OptionGroups } from "./options.ts";

/** Sound, motion, graphics and touch buttons: what belongs to the device and can change during a match. */
export class SettingsDialog {
  private readonly dialog = setUpDialog("settings");
  private readonly groups;
  private settings: Settings;

  constructor(settings: Settings, onChange: (s: Settings) => void) {
    this.settings = settings;
    this.groups = new OptionGroups(DEVICE_OPTIONS, "dev", (key, value) => {
      onChange(choose(this.settings, key, value));
    });
    byId("deviceOpts").replaceChildren(...this.groups.nodes);
    this.update(settings);
  }

  open(): void {
    this.dialog.showModal();
  }

  update(settings: Settings): void {
    this.settings = settings;
    const device = {
      vibrates: "vibrate" in navigator,
      touch: matchMedia("(any-pointer: coarse)").matches,
    };
    this.groups.show(shown(settings), hiddenDeviceOptions(device));
  }
}
