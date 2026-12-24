import { byId } from "./dom.ts";

/** Prepare a `<dialog>`: a tap next to it closes it, like its own button and Escape do. */
export function setUpDialog(id: string): HTMLDialogElement {
  const dialog = byId(id) as HTMLDialogElement;
  dialog.addEventListener("click", (e) => {
    const button = e.target instanceof Element && e.target.closest("[data-close]");
    // The content fills the dialog, so only its backdrop is the dialog itself.
    if (e.target === dialog || button) dialog.close();
  });
  dialog.addEventListener("close", () => {
    // The browser hands the focus back to a button, which would swallow Space, a fire key.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  return dialog;
}

/** The keyboard belongs to a dialog while one is open. */
export function isDialogOpen(): boolean {
  return document.querySelector("dialog[open]") !== null;
}
