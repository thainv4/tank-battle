import { POWERUPS } from "@tank/core";
import { vi } from "../i18n/vi.ts";
import { powerupPicture } from "../render/art.ts";
import { effective, type Settings } from "../settings.ts";
import { el, img, key } from "./dom.ts";

/** The settings that decide which keys and buttons there are. */
export type ModeAndControl = Pick<Settings, "mode" | "control">;

const hint = (keyLabel: string, text: string) => el("span", {}, key(keyLabel), text);

/** Key hints for the chosen mode and controls, one array of nodes per player. */
export function keyHints({ mode, control }: ModeAndControl, online = false): HTMLElement[][] {
  const free = control === "free";
  const k = vi.keys;
  if (mode === "duo")
    return [
      [vi.player(1), free ? "WASD" : "W", "F", "G"],
      [vi.player(2), free ? "← ↑ ↓ →" : "↑", "Enter", "/"],
    ].map(([who = "", drive = "", fire = "", item = ""]) => [
      el("span", {}, who),
      hint(drive, free ? k.drive : k.go),
      hint(fire, k.fire),
      hint(item, k.item),
    ]);
  if (mode === "solo")
    return [
      [
        hint(free ? "WASD" : "W", free ? k.drive : k.goStraight),
        hint("Space", k.fire),
        hint("G", k.item),
        ...(online ? [] : [hint("P", k.pause)]),
      ],
    ];
  return [[hint("P", k.pause), el("span", {}, k.fastForward)]];
}

/** One-line tip under the board on phones. */
export function tipFor({ mode, control }: ModeAndControl): string {
  const free = control === "free";
  if (mode === "duo") return vi.tip.duo;
  if (mode === "solo") return free ? vi.tip.soloFree : vi.tip.soloSpin;
  return free ? vi.tip.watchFree : vi.tip.watchSpin;
}

/** Contents of the "how to play" panel. */
export function helpContent(s: Settings): HTMLElement[] {
  const keys = keyHints(effective(s)).map((group) => el("div", { class: "keys" }, ...group));
  const powerups = POWERUPS.filter((p) => p.controls?.includes(s.control) ?? true).map((p) =>
    el("span", {}, img(powerupPicture(p.id)), vi.powerupHelp[p.id]),
  );
  return [
    el("h2", {}, vi.howTo),
    el("p", {}, `${vi.how[s.control]} ${s.format === "survival" ? vi.survivalRules : vi.rules}`),
    ...keys,
    el("div", { class: "pus" }, ...powerups),
  ];
}
