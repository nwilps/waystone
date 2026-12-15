import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FELT_STRETCHES, feltColour, feltColourCss, type FeltStop } from "../../../app/src/logic/felt-colour.ts";

/*
 * The felt gauge's colours (2026-12-14). The colours are the theme's tokens,
 * so the checks on how light each value looks read them from tokens.css, for
 * light and for dark, and blend them the way the CSS does (in OKLab).
 */
const tokens = readFileSync("app/src/style/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const STOPS: readonly FeltStop[] = ["blood", "red", "orange", "yellow", "green", "emerald"];

function stopsIn(selector: string): Record<FeltStop, string> {
  const start = tokens.indexOf(`${selector} {`);
  const body = tokens.slice(start, tokens.indexOf("}", start));
  return Object.fromEntries(STOPS.map((stop) => [stop, new RegExp(`--colour-felt-${stop}:\\s*(#[0-9a-f]{6});`, "i").exec(body)![1]!])) as Record<FeltStop, string>;
}

/** A hex colour in OKLab (Björn Ottosson's matrices). */
function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817104843 * g + 0.6299870508 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** A value's colour in OKLab, as `color-mix(in oklab, …)` makes it. */
function shown(value: number, stops: Record<FeltStop, string>): [number, number, number] {
  const { from, to, mix } = feltColour(value);
  const [a, b] = [oklab(stops[from]), oklab(stops[to])];
  return [0, 1, 2].map((i) => a[i]! * (1 - mix) + b[i]! * mix) as [number, number, number];
}

const values = Array.from({ length: 100 }, (_, i) => i + 1);
const THEMES = { light: stopsIn(":root"), dark: stopsIn(':root[data-theme="dark"]') };

describe("the felt gauge's colours", () => {
  it("cover 1 to 100 in stretches that meet end to end", () => {
    expect(FELT_STRETCHES[0]!.from).toBe(1);
    expect(FELT_STRETCHES.at(-1)!.to).toBe(100);
    FELT_STRETCHES.slice(1).forEach((s, i) => expect(s.from).toBe(FELT_STRETCHES[i]!.to));
  });

  it("are pure between the blends: orange from 35 to 40, yellow from 60 to 65, red at 15, green at 85", () => {
    for (let v = 35; v <= 40; v++) expect(feltColour(v)).toEqual({ from: "orange", to: "orange", mix: 0 });
    for (let v = 60; v <= 65; v++) expect(feltColour(v)).toEqual({ from: "yellow", to: "yellow", mix: 0 });
    expect(feltColour(15)).toEqual({ from: "red", to: "red", mix: 0 });
    expect(feltColour(85)).toEqual({ from: "green", to: "green", mix: 0 });
    expect(feltColourCss(37)).toBe("var(--colour-felt-orange)");
  });

  it("blend red into orange across 15–35, orange into yellow across 40–60, yellow into green across 65–85, evenly", () => {
    for (const [lo, hi, a, b] of [[15, 35, "red", "orange"], [40, 60, "orange", "yellow"], [65, 85, "yellow", "green"]] as const) {
      let last = 0;
      for (let v = lo + 1; v < hi; v++) {
        const c = feltColour(v);
        expect(c.from).toBe(a);
        expect(c.to).toBe(b);
        expect(c.mix).toBeGreaterThan(last);
        last = c.mix;
      }
      expect(feltColour((lo + hi) / 2).mix).toBeCloseTo(0.5);
    }
    // 25, 50 and 75, where one colour gives way to the next, sit halfway through a blend.
    expect(feltColour(25)).toEqual({ from: "red", to: "orange", mix: 0.5 });
    expect(feltColour(50)).toEqual({ from: "orange", to: "yellow", mix: 0.5 });
    expect(feltColour(75)).toEqual({ from: "yellow", to: "green", mix: 0.5 });
    expect(feltColourCss(25)).toBe("color-mix(in oklab, var(--colour-felt-red), var(--colour-felt-orange) 50%)");
  });

  it("hold a value outside 1 to 100 at the ends", () => {
    expect(feltColour(0)).toEqual(feltColour(1));
    expect(feltColour(140)).toEqual(feltColour(100));
  });

  for (const [theme, stops] of Object.entries(THEMES)) {
    describe(`in the ${theme} theme`, () => {
      it("give each stop its own colour, so the ends are distinct", () => {
        expect(new Set(Object.values(stops)).size).toBe(STOPS.length);
      });

      it("darken steadily from red toward 1, nearly the colour of dried blood", () => {
        for (let v = 1; v < 15; v++) expect(shown(v, stops)[0]).toBeLessThan(shown(v + 1, stops)[0]);
        expect(shown(1, stops)[0]).toBeLessThan(shown(15, stops)[0] * 0.7);
        // Still a red, not a brown or a grey: its hue leans to red (a > 0) more than to yellow.
        const [, a, b] = shown(1, stops);
        expect(a).toBeGreaterThan(Math.abs(b));
      });

      it("deepen steadily from green toward 100, a rich emerald", () => {
        for (let v = 85; v < 100; v++) expect(shown(v + 1, stops)[0]).toBeLessThan(shown(v, stops)[0]);
        const [, a, b] = shown(100, stops);
        // Green, leaning a touch to blue (b nearer 0 than a's green).
        expect(a).toBeLessThan(0);
        expect(Math.abs(b)).toBeLessThan(Math.abs(a));
      });

      it("change at every bar from 1 to 15 and from 85 to 100, and nowhere jump", () => {
        const distance = (p: number[], q: number[]) => Math.hypot(...p.map((x, i) => x - q[i]!));
        for (const v of values.slice(0, -1)) expect(distance(shown(v, stops), shown(v + 1, stops))).toBeLessThan(0.05);
        expect(distance(shown(1, stops), shown(100, stops))).toBeGreaterThan(0.2);
      });
    });
  }
});
