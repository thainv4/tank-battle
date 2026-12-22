import { el } from "./dom.ts";

export type Value = string | number | boolean;
export interface Option<K extends string = string> {
  key: K;
  label: string;
  choices: [value: Value, label: string][];
  /** Few enough choices to share a row with its neighbour where there is room. */
  short?: boolean;
}

/** Rows of buttons, one per option, of which one is pressed. Used by every settings form. */
export class OptionGroups<K extends string> {
  readonly nodes: HTMLElement[];
  private readonly keys: readonly K[];
  private readonly buttons: { key: K; value: Value; node: HTMLButtonElement }[] = [];

  /** `prefix` keeps the ids of several forms on one page apart. */
  constructor(
    options: readonly Option<K>[],
    prefix: string,
    onPick: (key: K, value: Value) => void,
  ) {
    this.keys = options.map((o) => o.key);
    this.nodes = options.map(({ key, label, choices, short }) => {
      const title = el("div", { class: "lb" }, label);
      title.id = `${prefix}-${key}`;
      const seg = el("div", { class: "seg" });
      seg.setAttribute("role", "group");
      seg.setAttribute("aria-labelledby", title.id);
      for (const [value, text] of choices) {
        const node = el("button", {}, text);
        node.type = "button";
        node.addEventListener("click", () => {
          onPick(key, value);
        });
        this.buttons.push({ key, value, node });
        seg.append(node);
      }
      return el("div", { class: short ? "grp short" : "grp" }, title, seg);
    });
  }

  /** Press the buttons that belong to `values`; `hidden` options do not matter right now. */
  show(values: Readonly<Record<K, Value>>, hidden: readonly K[] = []): void {
    this.nodes.forEach((node, i) => (node.hidden = hidden.includes(this.keys[i] as K)));
    for (const { key, value, node } of this.buttons) {
      const on = values[key] === value;
      node.classList.toggle("on", on);
      node.setAttribute("aria-pressed", String(on));
    }
  }
}
