/**
 * Whether each of a scrolling box's chevrons shows (ui/scroll-chevrons.ts,
 * borrowed from Write-ist's `scroll-window.ts`, ADR-0033): up while words
 * have scrolled off the top, down while words wait under the bottom, neither
 * when everything fits. Pure: no DOM.
 *
 * **What is out of view is read off the content, not the scroll counters.**
 * `scrollTop`, `scrollHeight` and `clientHeight` are whole numbers, each
 * rounded on its own, and in WebKitGTK at a scale that is not a whole number
 * of device pixels they disagree: scrolled as far as it goes, the box can
 * read a pixel short of its end that no scroll will ever reach, and a chevron
 * stays on for good (Noah, in Write-ist). The content's boxes are not
 * rounded, so at the end the last one sits within a fraction of a pixel of
 * the box's edge.
 *
 * **But a chevron also goes when the box cannot move that way.** The content
 * alone can leave one stuck: if the last piece still sits past the bottom at
 * the end of the scroll, no scroll will bring it in. So each end asks both,
 * and either answer hides its chevron; the counters are allowed the same
 * tolerance, so their stray pixel cannot hold one up.
 */

export interface ScrollState {
  /** Whether the box scrolls at all: `overflow-y` auto or scroll. */
  readonly scrollable: boolean;
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
  /** The box's top and bottom on screen. */
  readonly viewTop: number;
  readonly viewBottom: number;
  /** The content's top and bottom on screen, or null when the box is empty. */
  readonly contentTop: number | null;
  readonly contentBottom: number | null;
  /** How far is still nothing: `edgeTolerance()`. */
  readonly tolerance: number;
}

export interface Chevrons {
  readonly up: boolean;
  readonly down: boolean;
}

export function chevronsFor(s: ScrollState): Chevrons {
  if (!s.scrollable || s.contentTop === null || s.contentBottom === null) return { up: false, down: false };
  const leftBelow = s.scrollHeight - s.clientHeight - s.scrollTop;
  const up = s.viewTop - s.contentTop > s.tolerance && s.scrollTop > s.tolerance;
  const down = s.contentBottom - s.viewBottom > s.tolerance && leftBelow > s.tolerance;
  return { up, down };
}

/**
 * How far content may sit past the edge and still count as in view, and how
 * little scroll may be left and still count as none: a CSS pixel, or one
 * device pixel where that is more (a display scaled below 1). Anything less
 * is rounding: no scroll anyone could make would show it.
 */
export function edgeTolerance(ratio: number): number {
  return ratio > 0 ? Math.max(1, 1 / ratio) : 1;
}
