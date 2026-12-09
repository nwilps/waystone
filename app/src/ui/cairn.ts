/**
 * The cairn (ADR-0016): a stack of stones, one laid by each meeting, for now
 * drawn with Lucide's stone icon. Stones not yet laid show faintly above the
 * ones that are, largest at the bottom.
 */
import { Stone } from "lucide";
import { h, icon } from "./dom.ts";

const SIZES = ["small", "medium", "large"] as const;

export function cairn(laid: number): HTMLElement {
  return h(
    "div",
    { class: "cairn", "aria-hidden": "true" },
    SIZES.map((size, i) => icon(Stone, `stone stone-${size} ${SIZES.length - i <= laid ? "stone-laid" : "stone-to-come"}`)),
  );
}
