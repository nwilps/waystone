/**
 * The felt gauge's colours (Noah, 2026-12-14): a felt score from 1 to 100 on
 * a hundred bars, each bar coloured by where it sits. Red up to 25, orange to
 * 50, yellow to 75, green to 100, each blending into the next: red into
 * orange across 15 to 35, orange into yellow across 40 to 60, yellow into
 * green across 65 to 85. Below 15 the red darkens toward 1, nearly the
 * colour of dried blood; above 85 the green deepens toward 100, a rich
 * emerald. Between the blends, orange (35 to 40) and yellow (60 to 65) are
 * pure.
 *
 * The colours themselves are tokens, `--colour-felt-<stop>`, one set for
 * each theme; here is only which two a value sits between, and how far.
 * Pure: no DOM.
 */

export type FeltStop = "blood" | "red" | "orange" | "yellow" | "green" | "emerald";

/** Each stretch of the scale: from `from` to `to`, the colour runs from `a` into `b`. */
export const FELT_STRETCHES: readonly { readonly from: number; readonly to: number; readonly a: FeltStop; readonly b: FeltStop }[] = [
  { from: 1, to: 15, a: "blood", b: "red" },
  { from: 15, to: 35, a: "red", b: "orange" },
  { from: 35, to: 40, a: "orange", b: "orange" },
  { from: 40, to: 60, a: "orange", b: "yellow" },
  { from: 60, to: 65, a: "yellow", b: "yellow" },
  { from: 65, to: 85, a: "yellow", b: "green" },
  { from: 85, to: 100, a: "green", b: "emerald" },
];

/** A colour as two stops and how much of the second: `mix` 0 is `from` alone. */
export interface FeltColour {
  readonly from: FeltStop;
  readonly to: FeltStop;
  readonly mix: number;
}

/** The colour at a value from 1 to 100 (held to the ends). A pure colour has `mix` 0 and `to` the same as `from`. */
export function feltColour(value: number): FeltColour {
  const v = Math.min(100, Math.max(1, value));
  const stretch = FELT_STRETCHES.find((s) => v <= s.to)!;
  const mix = stretch.a === stretch.b ? 0 : (v - stretch.from) / (stretch.to - stretch.from);
  if (mix <= 0) return { from: stretch.a, to: stretch.a, mix: 0 };
  if (mix >= 1) return { from: stretch.b, to: stretch.b, mix: 0 };
  return { from: stretch.a, to: stretch.b, mix };
}

/** The colour as CSS, built on the theme's tokens: blended in OKLab, so lightness runs evenly. */
export function feltColourCss(value: number): string {
  const { from, to, mix } = feltColour(value);
  if (mix === 0) return `var(--colour-felt-${from})`;
  return `color-mix(in oklab, var(--colour-felt-${from}), var(--colour-felt-${to}) ${Math.round(mix * 1000) / 10}%)`;
}
