/**
 * A dashboard card (docs/design/visual-pass.md): one way to make a panel.
 *
 * The title is a heading, or a header of its own (the calendar's, with its
 * arrows). A panel that scrolls does so inside itself where the dashboard
 * fills the window, and grows with the rest where the dashboard scrolls.
 */
import { h } from "./dom.ts";

type Body = Node | null | (Node | null)[];

export function panel(title: string | HTMLElement, body: Body, options: { scroll?: boolean; className?: string; label?: string } = {}): HTMLElement {
  const heading = typeof title === "string" ? h("h3", { class: "panel-title" }, title) : title;
  const classes = ["panel", options.scroll ? "panel-scroll" : null, options.className ?? null].filter(Boolean).join(" ");
  const label = options.label ?? (typeof title === "string" ? title : undefined);
  return h("section", { class: classes, "aria-label": label }, heading, ...(Array.isArray(body) ? body : [body]));
}
