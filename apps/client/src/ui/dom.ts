/** Get a required element of index.html. */
export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

type Child = Node | string;

/** Create an element. Text goes in as text nodes, so names can never inject markup. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; title?: string } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.title) node.title = props.title;
  node.append(...children);
  return node;
}

export function img(src: string, className = "", alt = ""): HTMLImageElement {
  const node = el("img", { class: className });
  node.src = src;
  node.alt = alt;
  return node;
}

export const key = (label: string): HTMLElement => el("b", { class: "kc" }, label);
