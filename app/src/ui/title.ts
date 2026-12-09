/**
 * The app's title (ADR-0015): Noah's ASCII "WAYSTONE", as in Write-ist.
 *
 * The art is `content/brand/waystone_home_logo.txt`, kept byte for byte as
 * Noah made it (CRLF line ends included); only here, at render time, do the
 * line ends become LF. It is set as text, never as HTML, so every backslash
 * stays a backslash. The `<pre>` never wraps: `.title-art` in app.css scales
 * its font to the width it has, from the column count set below.
 */
import logoText from "../../../content/brand/waystone_home_logo.txt?raw";
import { h } from "./dom.ts";

/** The art as shown: the file's text with its line ends made LF. */
export const TITLE_ART = logoText.replace(/\r\n/g, "\n");

/** The widest line, in characters: what the font size is fitted to. */
export const TITLE_COLUMNS = Math.max(...TITLE_ART.split("\n").map((line) => [...line].length));

export function title(): HTMLElement {
  const art = h("pre", { class: "title-art-text", "aria-hidden": "true" });
  art.textContent = TITLE_ART;
  const frame = h("div", { class: "title-art", role: "img", "aria-label": "Waystone" }, art);
  frame.style.setProperty("--title-columns", String(TITLE_COLUMNS));
  return frame;
}
