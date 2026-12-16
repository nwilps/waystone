/**
 * Dialogs for secondary things (ADR-0015), on the native `<dialog>`: Escape
 * and the close button both close it, and focus returns where it was. A
 * long one scrolls under its header, with chevrons (ui/scroll-chevrons.ts).
 */
import { X } from "lucide";
import { copyFrom } from "../logic/copy.ts";
import { button, h } from "./dom.ts";
import { scrollChevrons } from "./scroll-chevrons.ts";

const t = copyFrom("interface/everyday.txt");

export interface Dialog {
  readonly body: HTMLElement;
  close(): void;
}

export function openDialog(title: string, onClose?: () => void): Dialog {
  const body = h("div", { class: "dialog-body" });
  const dialog = h(
    "dialog",
    { class: "dialog" },
    h("header", { class: "dialog-header" }, h("h2", {}, title), button(t("dialog.close"), () => dialog.close(), { icon: X, iconOnly: true, className: "icon-button" })),
    body,
  );
  dialog.addEventListener("close", () => {
    dialog.remove();
    onClose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  scrollChevrons(body, "outside");
  return { body, close: () => dialog.close() };
}
