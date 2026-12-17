/**
 * Settings' one layout (Noah, 2026-12-17): a setting's name on the left,
 * what sets it on the right, in rows on a quiet card like Updates'. No
 * question, no explainer: the name is enough.
 */
import { h } from "./dom.ts";

type Child = Node | string | null;

/** One row: `name` on the left, the control on the right. A field's row is its label, so pressing the name reaches it. */
export function settingRow(name: string | Node, control: Child | Child[], options: { field?: boolean; detail?: string | null } = {}): HTMLElement {
  return h(
    options.field ? "label" : "div",
    { class: "setting-row" },
    h("span", { class: "setting-name" }, name, options.detail ? h("span", { class: "setting-detail" }, options.detail) : null),
    h("span", { class: "setting-control" }, ...(Array.isArray(control) ? control : [control])),
  );
}

/** Rows together on their card, under a small heading if they have one. */
export function settingGroup(heading: string | null, ...rows: (HTMLElement | null)[]): HTMLElement {
  return h("div", { class: "setting-group-wrap" }, heading ? h("h4", { class: "setting-heading" }, heading) : null, h("div", { class: "setting-group" }, rows));
}
