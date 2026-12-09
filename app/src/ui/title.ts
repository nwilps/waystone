/**
 * The app's title (ADR-0015).
 *
 * PLACEHOLDER: Noah is making an ASCII "WAYSTONE" title, as in Write-ist.
 * Replace `TITLE_ART` with it; the `<pre>` keeps its spacing, and the
 * `.title-art` style in app.css sizes it. Until then, the word itself.
 */
import { h } from "./dom.ts";

export const TITLE_ART = "WAYSTONE";

export function title(): HTMLElement {
  return h("pre", { class: "title-art", "aria-label": "Waystone", "data-placeholder": "ascii-title" }, TITLE_ART);
}
