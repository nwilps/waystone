/**
 * Where the ASCII title's ink sits inside its box (ADR-0015, Noah 2026-12-13).
 *
 * The art's top line is all underscores, whose ink is at the bottom of the
 * line, and its bottom line's underscores and slashes can reach past the box
 * or stop short of it. How far depends on the monospace face the system
 * gives, so the title measures its lines once and the box is trimmed to the
 * ink: the space around it is then the space you see.
 *
 * A line box is laid out as CSS does: the line height less the face's ascent
 * and descent, split evenly above and below; the baseline under the ascent.
 */

/** One line of the art as measured in its face (canvas `TextMetrics`), in pixels. */
export interface LineInk {
  /** The face's ascent and descent: the same for every line. */
  readonly ascent: number;
  readonly descent: number;
  /** How far the line's ink reaches above and below the baseline. */
  readonly inkAscent: number;
  readonly inkDescent: number;
  /** A line with no ink at all. */
  readonly blank: boolean;
}

/**
 * The ink's distance from the box's top edge (`top`) and past its bottom edge
 * (`bottom`, less than zero when the ink stops short), in em.
 */
export function inkInsets(lines: readonly LineInk[], fontSize: number, leading: number): { top: number; bottom: number } | null {
  const lineHeight = fontSize * leading;
  let top = Infinity;
  let bottom = -Infinity;
  lines.forEach((line, i) => {
    if (line.blank) return;
    const baseline = i * lineHeight + (lineHeight - (line.ascent + line.descent)) / 2 + line.ascent;
    top = Math.min(top, baseline - line.inkAscent);
    bottom = Math.max(bottom, baseline + line.inkDescent);
  });
  if (!Number.isFinite(top) || fontSize <= 0) return null;
  return { top: top / fontSize, bottom: (bottom - lines.length * lineHeight) / fontSize };
}
