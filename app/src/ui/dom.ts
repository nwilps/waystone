/**
 * A few helpers for building the interface with plain DOM: no framework.
 */
import { createElement, type IconNode } from "lucide";

type Child = Node | string | null | undefined | false;
type Attributes = Record<string, string | number | boolean | null | undefined | EventListener>;

/** An element with attributes, `on*` listeners and children. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === "function") element.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "class") element.className = String(value);
    else if (key in element && typeof (element as unknown as Record<string, unknown>)[key] !== "function" && key !== "list") {
      (element as unknown as Record<string, unknown>)[key] = value;
    } else element.setAttribute(key, value === true ? "" : String(value));
  }
  append(element, children);
  return element;
}

function append(parent: Node, children: (Child | Child[])[]): void {
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
}

/** A Lucide icon, hidden from screen readers (the button carries the words). */
export function icon(node: IconNode, className = "icon"): SVGElement {
  const svg = createElement(node);
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

/**
 * A button with an icon and words; `iconOnly` gives an icon-only button with
 * a tooltip. `label` names it for a screen reader when its words alone are
 * too short to say what it does (a plain "Edit").
 */
export function button(
  text: string,
  onClick: (event: MouseEvent) => void,
  options: { icon?: IconNode; className?: string; iconOnly?: boolean; type?: "button" | "submit"; label?: string } = {},
): HTMLButtonElement {
  return h(
    "button",
    {
      type: options.type ?? "button",
      class: options.className ?? "button",
      title: options.iconOnly ? text : null,
      "aria-label": options.iconOnly ? text : options.label ?? null,
      onclick: onClick as EventListener,
    },
    options.icon ? icon(options.icon) : null,
    options.iconOnly ? null : h("span", {}, text),
  );
}

/** Replaces an element's children. */
export function fill(parent: Element, ...children: (Child | Child[])[]): void {
  parent.replaceChildren();
  append(parent, children);
}

/** A quiet line of text under a field, for a problem worth saying (no toasts). */
export function note(): { element: HTMLElement; say: (text: string | null) => void } {
  const element = h("p", { class: "note", role: "status" });
  return { element, say: (text) => (element.textContent = text ?? "") };
}

/** Runs `save` after typing pauses, and at once when the field is left. */
export function autosave<V>(save: (value: V) => Promise<unknown>, delay = 400): { change: (value: V) => void; flush: () => Promise<void> } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { value: V } | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  const flush = async () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (!pending) return chain.then(() => undefined);
    const { value } = pending;
    pending = undefined;
    chain = chain.then(() => save(value)).catch(() => undefined);
    await chain;
  };
  return {
    change: (value) => {
      pending = { value };
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
  };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const monthName = (month: number) => MONTHS[month - 1]!;

/** "Monday 4 January 2027". */
export function longDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[(date.getUTCDay() + 6) % 7]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
