/**
 * Settings' forms that drop down right under what they change (ADR-0037):
 * changing or stopping one opens its form right under its row, and adding
 * from a heading's plus under the heading. One is open at a time: opening
 * another, its cross, Escape or a press anywhere else lets it go. Pressing
 * the same button again closes it. With no row or heading to open under (a
 * meeting's Add), the form goes in `slot`. Used by the plan editor and
 * Settings ▸ Memories.
 */
import { h } from "./dom.ts";

export interface InlineForms {
  /** Opens `form` under the row or heading the pressed button is in. */
  openFrom(event: Event | undefined, kind: string, form: () => HTMLElement): void;
  /** Puts `form` in the slot, at the foot. */
  show(form: HTMLElement): void;
  close(): void;
}

export function inlineForms(slot: HTMLElement): InlineForms {
  let open: { readonly anchor: HTMLElement; readonly kind: string; readonly holder: HTMLElement } | null = null;
  const outside = (event: PointerEvent) => {
    const target = event.target as Element | null;
    if (!open || !target || open.holder.contains(target) || open.anchor.contains(target) || target.closest(".dropdown-list")) return;
    close();
  };
  const close = () => {
    slot.replaceChildren();
    if (!open) return;
    open.holder.remove();
    open.anchor.classList.remove("is-open");
    open = null;
    document.removeEventListener("pointerdown", outside, true);
  };
  const show = (form: HTMLElement) => {
    close();
    slot.replaceChildren(form);
    slot.scrollIntoView({ block: "nearest" });
  };
  const below = (anchor: HTMLElement, kind: string, form: HTMLElement) => {
    const again = open?.anchor === anchor && open.kind === kind;
    close();
    if (again) return;
    const holder: HTMLElement = h(anchor.tagName === "LI" ? "li" : "div", { class: "plan-inline" }, form);
    // Escape lets it go, and only it: in Settings it would close the dialog too.
    holder.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || (event.target as Element).closest(".dropdown")) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      anchor.querySelector<HTMLElement>("button")?.focus();
    });
    anchor.after(holder);
    anchor.classList.add("is-open");
    open = { anchor, kind, holder };
    document.addEventListener("pointerdown", outside, true);
    holder.scrollIntoView({ block: "nearest" });
  };
  const openFrom = (event: Event | undefined, kind: string, form: () => HTMLElement) => {
    const anchor = (event?.currentTarget as Element | null)?.closest<HTMLElement>(".plan-item, .panel-header");
    if (anchor) below(anchor, kind, form());
    else show(form());
  };
  return { openFrom, show, close };
}
