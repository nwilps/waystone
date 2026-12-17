import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * The layout's scale (ADR-0015, Noah 2026-12-13, layout scaling): one unit,
 * a pixel at the reference, 1650x928 CSS pixels (Noah's 1200x675 window
 * under WebKitGTK's 0.727 text-scaling zoom), larger in a larger window by its width
 * or its height, whichever fits tighter, between two clamps. Every length
 * token is written in it, and the breakpoints sit where the dashboard at the
 * smallest scale stops fitting.
 */
const tokens = readFileSync("app/src/style/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const root = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("\n}", tokens.indexOf(":root {")));
const prop = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.replace(/\s+/g, " ").trim();
const number = (name: string) => Number(prop(root, name));
const units = (name: string) => Number(prop(root, name)!.match(/calc\((-?[\d.]+) \* var\(--unit\)\)/)?.[1]);

const width = number("--reference-width");
const height = number("--reference-height");
const min = number("--scale-min");
const max = number("--scale-max");
/** What `--unit` comes to, in pixels, for a window of this many CSS pixels. */
const scale = (vw: number, vh: number) => Math.min(max, Math.max(min, Math.min(vw / width, vh / height)));
/** The width of each breakpoint's `max-width`/`max-height`, in the window's pixels. */
const queries = [...tokens.matchAll(/@media ([^{]+)\{/g)].map((m) => m[1]!.trim());

describe("the layout's scale", () => {
  it("is one unit, from the window's width and height against the reference size, between two clamps", () => {
    expect(prop(root, "--unit")).toBe(
      "clamp( var(--scale-min) * 1px, min(var(--window-width) / var(--reference-width), var(--window-height) / var(--reference-height)), var(--scale-max) * 1px )",
    );
    // The window's size in CSS pixels, set by ui/sizes.ts; the reference until it is.
    expect(prop(root, "--window-width")).toBe("calc(var(--reference-width) * 1px)");
    expect(prop(root, "--window-height")).toBe("calc(var(--reference-height) * 1px)");
    expect([width, height]).toEqual([1650, 928]);
    expect(min).toBeLessThan(1);
    expect(max).toBeGreaterThan(1);
  });

  it("is exactly one pixel at the reference, 1650x928, what Noah's 1200x675 window holds in CSS pixels", () => {
    expect(scale(1650, 928)).toBe(1);
    // A window the reference's shape is the reference, larger or smaller.
    expect(scale(2640, 1485)).toBe(1.6);
    // The same window with no text-scaling zoom, 1200x675 CSS pixels: a smaller copy, above the floor.
    expect(scale(1200, 675)).toBeCloseTo(1200 / 1650, 6);
    expect(scale(1200, 675)).toBeGreaterThan(min);
    expect(scale(960, 540)).toBe(min);
  });

  it("follows the tighter of width and height, leaving the rest to the cards that grow", () => {
    // Wider than the reference: the height sets the scale, and Today takes the extra width.
    expect(scale(2560, 1080)).toBe(1080 / height);
    // Taller: the width sets it, and the cards take the extra height.
    expect(scale(1920, 1200)).toBe(1920 / width);
    expect(scale(100000, 100000)).toBe(max);
    expect(scale(100, 100)).toBe(min);
  });

  it("keeps the body's words at 10.5px or more at the smallest scale, and the calendar's never under 10px", () => {
    // Noah's 1200x675 window with no text-scaling zoom shows 15px body words at 0.727: about 10.9px.
    expect(units("--size-body") * min).toBeGreaterThanOrEqual(10.5);
    expect(prop(root, "--size-calendar-text-min")).toBe("max(10px, calc(10 * var(--unit)))");
  });

  it("reaches every font-size as pixels: no registered length, and no viewport or container unit behind a font-size", () => {
    // Every WebKitGTK zooms a font-size holding vw, vh or cq units by its page zoom a second time, and
    // WebKitGTK 2.52 does the same to a length registered with @property (WebKit bug 314485): under
    // Noah's 0.727, words or everything came out 0.727 the size. ui/sizes.ts hands those sizes in as pixels.
    const sheets = ["app/src/style", "app/src/dev"].flatMap((dir) =>
      readdirSync(dir)
        .filter((n) => n.endsWith(".css"))
        .map((n) => [n, readFileSync(`${dir}/${n}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")] as const),
    );
    const viewportOrContainer = /\d(vw|vh|vmin|vmax|svw|svh|lvw|lvh|dvw|dvh|cqw|cqh|cqi|cqb|cqmin|cqmax)\b/;
    // Every custom property, wherever declared, and what it holds.
    const declared = new Map<string, string[]>();
    for (const [, css] of sheets) {
      for (const m of css.matchAll(/(--[\w-]+):\s*([^;{}]+);/g)) declared.set(m[1]!, [...(declared.get(m[1]!) ?? []), m[2]!]);
    }
    // Whether a value, once its custom properties are put in, holds one of those units.
    const holds = (value: string, seen: Set<string> = new Set()): boolean =>
      viewportOrContainer.test(value) ||
      [...value.matchAll(/var\((--[\w-]+)/g)].some(([, name]) => {
        if (seen.has(name!)) return false;
        seen.add(name!);
        return (declared.get(name!) ?? []).some((v) => holds(v, seen));
      });
    for (const [name, css] of sheets) {
      expect(css, name).not.toMatch(/@property\s+--[\w-]+\s*\{[^}]*syntax:\s*"[^"]*<length/);
      for (const m of css.matchAll(/(?<![\w-])font(?:-size)?:\s*([^;{}]+);/g)) expect(holds(m[1]!), `${name}: ${m[0]}`).toBe(false);
    }
    // The ones that were: the unit, the title's size and the calendar's words, all from measured pixels.
    for (const size of ["--unit", "--title-art-size", "--calendar-text"]) expect(declared.has(size), size).toBe(true);
  });

  it("writes every length in units: the unit's own pixel, the window's, the round pill and the calendar's floor aside", () => {
    const declarations = [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!] as const);
    const raw = declarations.filter(([, value]) => /(?<![\w.])\d+(\.\d+)?px\b/.test(value)).map(([name]) => name);
    expect(raw.sort()).toEqual(["--radius-pill", "--size-calendar-text-min", "--unit", "--window-height", "--window-width"]);
    for (const block of tokens.split("@media").slice(1)) expect(block.slice(block.indexOf("{")), block.slice(0, 60)).not.toMatch(/:\s*[^;]*(?<![\w.])[1-9]\d*(\.\d+)?px\b/);
  });

  it("breaks where the dashboard at the smallest scale stops fitting: short, medium, narrow in order", () => {
    const short = Math.round(height * min) - 1;
    const medium = Math.round(width * min) - 1;
    const narrow = Math.round(760 * min) - 1;
    expect(queries).toContain(`(max-width: ${medium}px), (max-height: ${short}px)`);
    expect(queries).toContain(`(max-width: ${medium}px)`);
    expect(queries).toContain(`(max-width: ${narrow}px)`);
    expect(narrow).toBeLessThan(medium);
    // Today narrows unless the dashboard is over 1400 units wide. The reference is, so every four-column
    // window is too, and Today narrows with the medium breakpoint alone. A reference under 1400 wide
    // would need a max-aspect-ratio of 1399 over its height as well.
    expect(width).toBeGreaterThan(1400);
  });

  it("writes no breakpoint that isn't the reference times the scale floor, so a re-anchor can't leave one behind", () => {
    const short = Math.round(height * min) - 1;
    const medium = Math.round(width * min) - 1;
    const narrow = Math.round(760 * min) - 1;
    const sizes = queries.flatMap((q) => [...q.matchAll(/\((?:max|min)-(width|height):\s*([\d.]+)px\)/g)].map((m) => `${m[1]} ${m[2]}`));
    expect(new Set(sizes)).toEqual(new Set([`width ${medium}`, `height ${short}`, `width ${narrow}`]));
    const ratios = queries.flatMap((q) => [...q.matchAll(/aspect-ratio:\s*([\d.]+)\s*\/\s*([\d.]+)/g)].map((m) => `${m[1]}/${m[2]}`));
    expect(ratios).toEqual(width > 1400 ? [] : [`1399/${height}`]);
    // Every query is one of these, or about motion; none hides elsewhere in another stylesheet.
    for (const q of queries) expect(q, q).toMatch(/^\((max-(width|height|aspect-ratio)|prefers-reduced-motion)/);
    for (const dir of ["app/src/style", "app/src/dev"]) {
      for (const name of readdirSync(dir).filter((n) => n.endsWith(".css") && n !== "tokens.css")) {
        expect(readFileSync(`${dir}/${name}`, "utf8"), name).not.toMatch(/@media[^{]*(width|height|aspect-ratio)/);
      }
    }
  });

  it("fits the four columns, Today as wide as at the reference, at the medium breakpoint's edge", () => {
    // The smallest window with four columns holds the reference exactly, in units.
    const edge = Math.round(width * min);
    expect(edge / scale(edge, Math.round(height * min))).toBe(width);
    // Today at the reference: the window less the page's padding, three narrow columns and the gaps between the four.
    const today = width - 2 * units("--space-panels") - 3 * units("--width-dashboard-side") - 3 * units("--space-panels");
    expect(today).toBeGreaterThan(units("--width-dashboard-side") * 0.9);
  });
});
