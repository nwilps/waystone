/**
 * Where a Waystone word's reminder opens (ui/term.ts): below the word, or
 * above it when there isn't room below, and moved sideways so neither side
 * is ever cut off. The room it has is the part of the panel that shows (a
 * card that scrolls, a dialog) and the window; when the panel is too small
 * for the reminder either way, the window alone. Pure: no DOM.
 */

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface TipPlace {
  readonly left: number;
  readonly top: number;
  readonly side: "below" | "above";
}

/** Where two boxes overlap; null if they don't. */
export function overlap(a: Box, b: Box): Box | null {
  const box = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/**
 * The reminder's top-left corner, for a word at `word`, a reminder of `tip`
 * size, `gap` between them, inside `panel` (the part of the word's panel that
 * shows, or null) and `window`.
 */
export function placeTip(word: Box, tip: Size, gap: number, panel: Box | null, window: Box): TipPlace {
  const inPanel = panel ? overlap(panel, window) : null;
  const fitsBelow = (room: Box) => word.bottom + gap + tip.height <= room.bottom;
  const fitsAbove = (room: Box) => word.top - gap - tip.height >= room.top;
  // The panel first, then the window: the first that has room on one side.
  const room = inPanel && (fitsBelow(inPanel) || fitsAbove(inPanel)) ? inPanel : window;
  let side: TipPlace["side"];
  if (fitsBelow(room)) side = "below";
  else if (fitsAbove(room)) side = "above";
  else side = room.bottom - word.bottom >= word.top - room.top ? "below" : "above";
  const wanted = side === "below" ? word.bottom + gap : word.top - gap - tip.height;
  // Never past the window's top or bottom, even when the reminder must cover the word.
  const top = clamp(wanted, window.top, Math.max(window.top, window.bottom - tip.height));
  // Sideways: inside the panel if it is wide enough, else inside the window.
  const across = inPanel && inPanel.right - inPanel.left >= tip.width ? inPanel : window;
  const left = clamp(word.left, across.left, Math.max(across.left, across.right - tip.width));
  return { left, top, side };
}
