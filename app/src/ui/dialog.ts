/**
 * Dialogs for secondary things (ADR-0015), on the native `<dialog>`: Escape,
 * the close button and a click on the empty space around it all close it,
 * and focus returns where it was. Opening one never puts focus on its close
 * button: nothing is lit until you reach for something. A long one scrolls under its header, with
 * chevrons (ui/scroll-chevrons.ts).
 *
 * A small one (Add memory, Add task) has no title and no close button: it
 * fits its few fields snugly, and Escape or a click outside closes it.
 */
import { X } from "lucide";
import { copyFrom } from "../logic/copy.ts";
import { button, h } from "./dom.ts";
import { scrollChevrons } from "./scroll-chevrons.ts";

const t = copyFrom("interface/everyday.txt");

export interface Dialog {
  readonly element: HTMLDialogElement;
  readonly body: HTMLElement;
  close(): void;
}

/** Whether a point is outside an element's box: the backdrop, not the panel's own padding. */
const outsideOf = (element: Element, x: number, y: number) => {
  const box = element.getBoundingClientRect();
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
};

/** `title` null makes the small kind. `className` is added to the dialog's own. */
export function openDialog(title: string | null, onClose?: () => void, options: { className?: string } = {}): Dialog {
  const body = h("div", { class: "dialog-body" });
  const classes = ["dialog", title === null ? "dialog-small" : null, options.className ?? null].filter(Boolean).join(" ");
  const closer = title === null ? null : button(t("dialog.close"), () => dialog.close(), { icon: X, iconOnly: true, className: "icon-button dialog-close" });
  const dialog = h("dialog", { class: classes }, title === null ? null : h("header", { class: "dialog-header" }, h("h2", {}, title), closer), body);
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  // A click on the empty space around it closes it, as Escape does: pressed and let go out
  // there, so the click that opened it, a drag out of a field, or a pick from an open list
  // never does.
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => {
    const listOpen = !!dialog.querySelector(".dropdown-list:not([hidden]), .context-menu");
    pressedOutside = event.target === dialog && !listOpen && outsideOf(dialog, event.clientX, event.clientY);
  });
  dialog.addEventListener("click", (event) => {
    if (pressedOutside && event.target === dialog && outsideOf(dialog, event.clientX, event.clientY)) dialog.close();
    pressedOutside = false;
  });
  document.body.append(dialog);
  dialog.showModal();
  // The browser puts focus on the first thing it can, the close button; let it go.
  if (closer && document.activeElement === closer) closer.blur();
  scrollChevrons(body, "outside");
  return { element: dialog, body, close: () => dialog.close() };
}
