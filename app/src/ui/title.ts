/**
 * The app's title (ADR-0015): Noah's ASCII "WAYSTONE", as in Write-ist.
 *
 * The art is `content/brand/waystone_home_logo.txt`, kept byte for byte as
 * Noah made it (CRLF line ends included); only here, at render time, do the
 * line ends become LF. It is set as text, never as HTML, so every backslash
 * stays a backslash. The `<pre>` never wraps: `.title-art` in app.css sets
 * its size, smaller only where the column count set below wouldn't fit in
 * the width measured below.
 *
 * Once it is on the screen, its box is trimmed to its ink (logic/title-ink.ts):
 * the top line is all underscores, so without that the space above the art
 * would look larger than the space below it.
 */
import logoText from "../../../content/brand/waystone_home_logo.txt?raw";
import { inkInsets, type LineInk } from "../logic/title-ink.ts";
import { h } from "./dom.ts";
import { watchSize } from "./sizes.ts";

/** The art as shown: the file's text with its line ends made LF. */
export const TITLE_ART = logoText.replace(/\r\n/g, "\n");

/** The widest line, in characters: what the font size is fitted to. */
export const TITLE_COLUMNS = Math.max(...TITLE_ART.split("\n").map((line) => [...line].length));

/** The lines as laid out: a last line end starts no line of its own. */
const LINES = TITLE_ART.replace(/\n$/, "").split("\n");

export function title(): HTMLElement {
  const art = h("pre", { class: "title-art-text", "aria-hidden": "true" });
  art.textContent = TITLE_ART;
  const frame = h("div", { class: "title-art", role: "img", "aria-label": "Waystone" }, art);
  frame.style.setProperty("--title-columns", String(TITLE_COLUMNS));
  // Its width, for the size of the art's glyphs where the header is narrow (app.css).
  watchSize(frame, "title");
  void document.fonts?.ready.then(() => trimToInk(art));
  return frame;
}

/** Sets the art's ink insets for the face it got; leaves the tokens' defaults where it can't measure. */
function trimToInk(art: HTMLElement): void {
  if (!art.isConnected) return;
  // At the size it is shown at: a face's ink moves a little from one size to the next.
  const style = getComputedStyle(art);
  const size = parseFloat(style.fontSize);
  const leading = parseFloat(style.lineHeight) / size;
  const context = document.createElement("canvas").getContext?.("2d");
  if (!context || !Number.isFinite(leading)) return;
  context.font = `${style.fontSize} ${style.fontFamily}`;
  const lines: LineInk[] = LINES.map((line) => {
    const m = context.measureText(line);
    return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent, inkAscent: m.actualBoundingBoxAscent, inkDescent: m.actualBoundingBoxDescent, blank: line.trim() === "" };
  });
  const ink = inkInsets(lines, size, leading);
  if (!ink) return;
  art.style.setProperty("--title-art-ink-top", `${ink.top}em`);
  art.style.setProperty("--title-art-ink-bottom", `${ink.bottom}em`);
}
