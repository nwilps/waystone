/**
 * Every dropdown in Waystone (Noah, 2026-12-14, third round): Waystone's own
 * button and list in place of the system's, whose list can't be styled. The
 * `<select>` stays underneath, hidden, and holds the value: the code reads
 * and sets it as before, and a change to it shows on the button.
 *
 * From the keyboard: Enter, Space or the up and down arrows open the list;
 * in it the arrows, Home and End move, a letter jumps to the next choice
 * starting with it, Enter or Space picks, and Escape or Tab closes it.
 *
 * Open, the list lives in a layer on the window's body (in an open dialog,
 * on the dialog, whose layer is above the body's), out of every card,
 * so no panel's edge or scrolling can clip it (fourth round). It opens below
 * the button, or above it when there is more room there, is never taller
 * than the room it has, and never runs past the window's sides. Closed, it
 * goes back beside its button.
 */
import { ChevronDown } from "lucide";
import { h, icon } from "./dom.ts";

let made = 0;

/** Wraps `select`, which keeps its value, its options and its change event; put the returned element where the select would go. */
export function dropdown(select: HTMLSelectElement): HTMLElement {
  const id = `dropdown-${++made}`;
  const label = select.getAttribute("aria-label") ?? "";
  const shown = h("span", { class: "dropdown-text" });
  const toggle = h(
    "button",
    { type: "button", class: "dropdown-button", role: "combobox", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-controls": id, "aria-label": label },
    shown,
    icon(ChevronDown, "icon dropdown-chevron"),
  );
  const list = h("ul", { class: "dropdown-list", id, role: "listbox", tabindex: -1, "aria-label": label, hidden: true });
  select.hidden = true;
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  const element = h("span", { class: "dropdown" }, select, toggle, list);

  let active = 0;
  const options = () => [...select.options];
  const sync = () => {
    shown.textContent = select.selectedOptions[0]?.textContent ?? "";
    toggle.disabled = select.disabled;
  };
  const mark = () => {
    [...list.children].forEach((item, i) => {
      item.classList.toggle("dropdown-active", i === active);
      item.setAttribute("aria-selected", String(i === select.selectedIndex));
    });
    const current = list.children[active];
    if (current) {
      list.setAttribute("aria-activedescendant", current.id);
      (current as HTMLElement).scrollIntoView?.({ block: "nearest" });
    }
  };

  const place = () => {
    // Fixed to the window, in the body's layer: measured against the window alone.
    const box = toggle.getBoundingClientRect();
    const below = window.innerHeight - box.bottom;
    const above = box.top;
    const upward = below < list.scrollHeight && above > below;
    list.classList.toggle("dropdown-above", upward);
    list.style.setProperty("--dropdown-room", `${upward ? above : below}px`);
    list.style.setProperty("--dropdown-min-width", `${box.width}px`);
    list.style.setProperty("--dropdown-top", `${box.bottom}px`);
    list.style.setProperty("--dropdown-bottom", `${window.innerHeight - box.top}px`);
    list.style.setProperty("--dropdown-left", `${box.left}px`);
    // Kept inside the window's right edge.
    const spill = box.left + list.offsetWidth - document.documentElement.clientWidth;
    if (spill > 0) list.style.setProperty("--dropdown-left", `${Math.max(0, box.left - spill)}px`);
  };
  // A screen redrawn under an open list takes the list with it.
  const gone = new MutationObserver(() => {
    if (!element.isConnected) dismiss();
  });

  const open = () => {
    if (select.disabled || !list.hidden) return;
    list.replaceChildren(
      ...options().map((o, i) =>
        h("li", { class: "dropdown-option", id: `${id}-${i}`, role: "option", onclick: () => pick(i), onpointermove: () => ((active = i), mark()) }, o.textContent ?? ""),
      ),
    );
    active = Math.max(0, select.selectedIndex);
    // Inside an open dialog, in its layer: on the body it would sit under the dialog.
    (element.closest("dialog") ?? document.body).append(list);
    list.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    place();
    mark();
    list.focus();
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", onScroll, true);
    gone.observe(document.body, { childList: true, subtree: true });
  };
  const close = (refocus: boolean) => {
    if (list.hidden) return;
    list.hidden = true;
    gone.disconnect();
    element.append(list);
    toggle.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("resize", dismiss);
    window.removeEventListener("scroll", onScroll, true);
    if (refocus) toggle.focus();
  };
  const dismiss = () => close(false);
  const onScroll = (event: Event) => {
    if (event.target !== list) dismiss();
  };
  const within = (node: Node | null) => !!node && (element.contains(node) || list.contains(node));
  const outside = (event: Event) => {
    if (!within(event.target as Node)) dismiss();
  };
  const pick = (i: number) => {
    const changed = select.selectedIndex !== i;
    select.selectedIndex = i;
    sync();
    close(true);
    if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
  };

  toggle.addEventListener("click", () => (list.hidden ? open() : close(true)));
  toggle.addEventListener("keydown", (event) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      open();
    }
  });
  list.addEventListener("keydown", (event) => {
    const count = options().length;
    const moveTo = (i: number) => ((active = Math.min(count - 1, Math.max(0, i))), mark());
    if (event.key === "ArrowDown") moveTo(active + 1);
    else if (event.key === "ArrowUp") moveTo(active - 1);
    else if (event.key === "Home") moveTo(0);
    else if (event.key === "End") moveTo(count - 1);
    else if (event.key === "Enter" || event.key === " ") pick(active);
    else if (event.key === "Escape") close(true);
    else if (event.key === "Tab") return close(true);
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const letter = event.key.toLowerCase();
      const texts = options().map((o) => (o.textContent ?? "").trim().toLowerCase());
      const next = [...texts.keys()].map((k) => (active + 1 + k) % count).find((k) => texts[k]!.startsWith(letter));
      if (next === undefined) return;
      moveTo(next);
    } else return;
    // Kept here: not a step's arrow, not Enter's move to the next field.
    event.preventDefault();
    event.stopPropagation();
  });
  list.addEventListener("focusout", (event) => {
    if (!within(event.relatedTarget as Node | null)) dismiss();
  });
  // The value set in code (or by a test) shows on the button.
  select.addEventListener("change", sync);
  new MutationObserver(sync).observe(select, { attributes: true, attributeFilter: ["disabled"] });
  sync();
  return element;
}
