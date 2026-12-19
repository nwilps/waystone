/**
 * A right-click menu, used only where it has a purpose: clearing a day's
 * entry back to unknown. Closes on any click, Escape or scroll. The system's
 * own menu never opens anywhere in Waystone (ADR-0038).
 */
import { h } from "./dom.ts";

export interface MenuItem {
  readonly label: string;
  readonly action: () => void;
}

/** Keeps the system's right-click menu from ever opening in `target` and everything in it. */
export function suppressSystemMenu(target: Pick<Document, "addEventListener">): void {
  target.addEventListener("contextmenu", (event) => event.preventDefault());
}

export function onContextMenu(target: HTMLElement, items: () => MenuItem[]): void {
  target.addEventListener("contextmenu", (event) => {
    const list = items();
    if (list.length === 0) return;
    event.preventDefault();
    showMenu(event.clientX, event.clientY, list);
  });
}

function showMenu(x: number, y: number, items: readonly MenuItem[]): void {
  document.querySelector(".context-menu")?.remove();
  const menu = h(
    "div",
    { class: "context-menu", role: "menu" },
    items.map((item) =>
      h("button", { type: "button", class: "context-menu-item", role: "menuitem", onclick: () => (close(), item.action()) }, item.label),
    ),
  );
  // Placed by the pointer: a position, not a styling value.
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  const close = () => {
    menu.remove();
    window.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("keydown", escape, true);
    window.removeEventListener("scroll", close, true);
  };
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node)) close();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  window.addEventListener("pointerdown", outside, true);
  window.addEventListener("keydown", escape, true);
  window.addEventListener("scroll", close, true);
  (document.querySelector("dialog[open]") ?? document.body).append(menu);
  menu.querySelector("button")?.focus();
}
