/**
 * The LED gauge's arithmetic (ui/led-gauge.ts): a row of bars like an audio
 * level meter, from 1 to the number of bars. Which bar a pointer is over,
 * where a key moves the value, and each bar's colour and whether it is lit.
 */

export type LedZone = "red" | "yellow" | "green";

/** The bar under a pointer `x` across a row from `left`, `width` wide: 1 to `bars`, held at the ends. */
export function valueAt(x: number, left: number, width: number, bars: number): number {
  if (width <= 0) return 1;
  return Math.min(bars, Math.max(1, Math.ceil(((x - left) / width) * bars)));
}

/**
 * Where a key moves the value: the arrows by one, Page Up and Down by a
 * tenth of the bars (ten on a hundred), Home to 1, End to the top. Null for
 * any other key. Unset, the arrows start at 1 and the page keys a tenth up.
 */
export function gaugeKey(value: number | null, key: string, bars: number): number | null {
  const clamp = (n: number) => Math.min(bars, Math.max(1, n));
  const page = Math.max(1, Math.round(bars / 10));
  switch (key) {
    case "PageUp":
      return value === null ? page : clamp(value + page);
    case "PageDown":
      return value === null ? 1 : clamp(value - page);
    case "ArrowRight":
    case "ArrowUp":
      return value === null ? 1 : clamp(value + 1);
    case "ArrowLeft":
    case "ArrowDown":
      return value === null ? 1 : clamp(value - 1);
    case "Home":
      return 1;
    case "End":
      return bars;
    default:
      return null;
  }
}

/**
 * Delete or Backspace clears a gauge back to unset (ADR-0038): both, so a
 * Mac keyboard's Delete, which the browser reads as Backspace, clears too.
 */
export const isClearKey = (key: string): boolean => key === "Delete" || key === "Backspace";

/** A bar's colour by where it sits (1-based): the first three tenths red, the next three yellow, the rest green. */
export function zoneOf(bar: number, bars: number): LedZone {
  if (bar <= Math.round(bars * 0.3)) return "red";
  if (bar <= Math.round(bars * 0.6)) return "yellow";
  return "green";
}

/** A bar is lit up to and including the value; unset, none is. */
export const isLit = (bar: number, value: number | null): boolean => value !== null && bar <= value;
