/**
 * A dashboard card (docs/design/visual-pass.md): one way to make a panel.
 *
 * The title is a heading, or a header of its own (the calendar's, with its
 * arrows). A panel that scrolls does so inside itself where the dashboard
 * fills the window, and grows with the rest where the dashboard scrolls.
 * A panel that can scroll shows chevrons while there is more (ui/scroll-chevrons.ts).
 * With `plus`, a small plus in the title's top-right corner adds one more of
 * what the panel holds, the same on every panel.
 */
import { Plus } from "lucide";
import { button, h } from "./dom.ts";
import { scrollChevrons } from "./scroll-chevrons.ts";

type Body = Node | null | (Node | null)[];

export interface PanelPlus {
  /** Said for a screen reader and as the tooltip: the button has no words of its own. */
  label: string;
  onClick: () => void;
}

export function panel(
  title: string | HTMLElement,
  body: Body,
  options: { scroll?: boolean; className?: string; label?: string; plus?: PanelPlus | null } = {},
): HTMLElement {
  let heading = typeof title === "string" ? h("h3", { class: "panel-title" }, title) : title;
  if (options.plus) {
    const plus = button(options.plus.label, options.plus.onClick, { icon: Plus, iconOnly: true, className: "panel-plus" });
    heading = h("header", { class: "panel-header" }, heading, plus);
  }
  const classes = ["panel", options.scroll ? "panel-scroll" : null, options.className ?? null].filter(Boolean).join(" ");
  const label = options.label ?? (typeof title === "string" ? title : undefined);
  const element = h("section", { class: classes, "aria-label": label }, heading, ...(Array.isArray(body) ? body : [body]));
  if (options.scroll) scrollChevrons(element);
  return element;
}
