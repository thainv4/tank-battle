import type { GameMode } from "@tank/core";
import { LOOKS, type Look } from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { loadLook, saveLook } from "../look-store.ts";
import { heroPicture } from "../render/art.ts";
import { MAPS, type MapId } from "../render/maps/index.ts";
import { mapPicture } from "../render/maps/picture.ts";
import {
  choose,
  describeMatch,
  effective,
  hiddenOptions,
  MATCH_OPTIONS,
  pickColor,
  type Settings,
} from "../settings.ts";
import { ColorPicker } from "./color-picker.ts";
import { setUpDialog } from "./dialog.ts";
import { byId, el, img } from "./dom.ts";
import { helpContent } from "./help.ts";
import { ICONS } from "./icons.ts";
import { OptionGroups } from "./options.ts";

const MODELS = Object.keys(LOOKS.model) as Look["model"][];
/** Pixels a finger has to travel to change the model. */
const SWIPE = 40;

/** Pictures of the maps, in pixels. */
const PICTURE = { w: 480, h: 270 };
/** Milliseconds between two of them, so that the page does not stand still. */
const PICTURE_PAUSE = 120;

/** Start page. Calls `onChange` with the new settings, which come back through `update`. */
export class Menu {
  private settings: Settings;
  private readonly groups;
  private readonly maps = new Map<MapId, HTMLButtonElement>();
  private readonly formats = new Map<GameMode, HTMLButtonElement>();
  /** Maps without a picture so far. */
  private waiting: [MapId, HTMLButtonElement][] = [];
  private painting = false;
  private readonly colors: readonly [ColorPicker, ColorPicker];
  /** The finger that was lifted last had changed the model: that is no tap on the picture. */
  private swiped = false;
  private readonly dots = new Map<Look["model"], HTMLButtonElement>();

  constructor(settings: Settings, onChange: (s: Settings) => void, onStart: () => void) {
    this.settings = settings;
    byId("bStart").addEventListener("click", onStart);
    byId("bSettings").innerHTML = ICONS.gear;
    byId("bOnline").insertAdjacentHTML("afterbegin", ICONS.globe);
    byId("bCustom").insertAdjacentHTML("afterbegin", ICONS.tune);
    this.setUpMaps((scene) => {
      onChange({ ...this.settings, scene });
    });
    this.groups = new OptionGroups(MATCH_OPTIONS, "opt", (key, value) => {
      onChange(choose(this.settings, key, value));
    });
    byId("opts").replaceChildren(...this.groups.nodes);
    const custom = setUpDialog("custom");
    byId("bCustom").addEventListener("click", () => {
      custom.showModal();
    });
    const picker = (person: 0 | 1) =>
      new ColorPicker((color) => {
        onChange(pickColor(this.settings, person, color));
      });
    this.colors = [picker(0), picker(1)];
    byId("colorOpts").replaceChildren(...this.colors.map((c) => c.node));
    const colors = setUpDialog("colors");
    byId("bColor").addEventListener("click", (e) => {
      const byKey = e.detail === 0;
      if (byKey || !this.swiped) colors.showModal();
    });
    for (const [format, name] of Object.entries(vi.format) as [GameMode, string][]) {
      const node = el("button", {}, name);
      node.type = "button";
      node.addEventListener("click", () => {
        onChange(choose(this.settings, "format", format));
      });
      this.formats.set(format, node);
    }
    byId("formats").replaceChildren(...this.formats.values());
    this.setUpModels();
    this.update(settings);
  }

  /** Reflect the settings, and the look worn now. */
  update(settings: Settings): void {
    this.settings = settings;
    this.showModel();
    this.showColors();
    const { name, note } = vi.scene[settings.scene];
    byId("mapName").textContent = name;
    byId("mapNote").textContent = note;
    this.maps.forEach((node, id) => {
      const on = id === settings.scene;
      // On phones the row is longer than the screen.
      if (on && !node.classList.contains("on"))
        node.scrollIntoView({ block: "nearest", inline: "center" });
      press(node, on);
    });
    // The cards on the page choose the format.
    this.groups.show(settings, ["format", ...hiddenOptions(settings)]);
    this.formats.forEach((node, format) => {
      press(node, format === settings.format);
    });
    byId("summary").textContent = describeMatch(settings);
    byId("helpBody").replaceChildren(...helpContent(settings));
  }

  private setUpMaps(onPick: (id: MapId) => void): void {
    for (const id of Object.keys(MAPS) as MapId[]) {
      const node = el("button", {}, el("span", {}, vi.scene[id].name));
      node.type = "button";
      node.addEventListener("click", () => {
        onPick(id);
      });
      this.maps.set(id, node);
    }
    byId("maps").replaceChildren(...this.maps.values());
    this.waiting = [...this.maps];
  }

  /**
   * Paint the pictures of the maps that are still missing, for as long as the page is shown. They
   * are not loaded, as they are the maps themselves, only smaller.
   */
  paintMaps(): void {
    if (this.painting) return;
    this.painting = true;
    const paintNext = () => {
      const [id, node] = (byId("menu").hidden ? undefined : this.waiting.shift()) ?? [];
      this.painting = !!id;
      if (!id || !node) return;
      node.prepend(img(mapPicture(MAPS[id], PICTURE.w, PICTURE.h)));
      setTimeout(paintNext, PICTURE_PAUSE);
    };
    setTimeout(paintNext, PICTURE_PAUSE);
  }

  private setUpModels(): void {
    for (const model of MODELS) {
      const dot = el("button", { title: vi.looks.model[model] });
      dot.type = "button";
      dot.setAttribute("aria-label", vi.looks.model[model]);
      dot.addEventListener("click", () => {
        this.wear(model);
      });
      this.dots.set(model, dot);
    }
    byId("models").replaceChildren(...this.dots.values());
    byId("bPrevModel").addEventListener("click", () => {
      this.turn(-1);
    });
    byId("bNextModel").addEventListener("click", () => {
      this.turn(1);
    });
    const picker = byId("picker");
    let from: number | null = null;
    picker.addEventListener("pointerdown", (e) => {
      from = e.clientX;
    });
    // On the window: the finger may leave the picture on its way.
    addEventListener("pointerup", (e) => {
      const way = from === null ? 0 : e.clientX - from;
      from = null;
      this.swiped = Math.abs(way) >= SWIPE;
      if (this.swiped) this.turn(way < 0 ? 1 : -1);
    });
    addEventListener("pointercancel", () => {
      from = null;
    });
  }

  private turn(by: number): void {
    const next = (MODELS.indexOf(loadLook().model) + by + MODELS.length) % MODELS.length;
    this.wear(MODELS[next] ?? "plain");
  }

  private wear(model: Look["model"]): void {
    saveLook({ ...loadLook(), model });
    this.showModel();
  }

  private showColors(): void {
    const [first, second] = this.settings.colors;
    const [one, two] = this.colors;
    byId("bColor").style.setProperty("--tank", first);
    const duo = effective(this.settings).mode === "duo";
    const [name, mate] = [vi.player(1), vi.player(2)];
    one.show(duo ? vi.colorOf(name) : vi.color, first, new Map(duo ? [[second, mate]] : []));
    two.show(vi.colorOf(mate), second, new Map([[first, name]]));
    two.node.hidden = !duo;
  }

  private showModel(): void {
    const look = loadLook();
    byId("heroPic").replaceChildren(img(heroPicture(this.settings.colors[0], look)));
    byId("modelName").textContent = vi.looks.model[look.model];
    this.dots.forEach((node, model) => {
      press(node, model === look.model);
    });
  }
}

function press(node: HTMLElement, on: boolean): void {
  node.classList.toggle("on", on);
  node.setAttribute("aria-pressed", String(on));
}
