import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * The dashboard's grid (ADR-0015, Noah 2026-12-13), read from tokens.css:
 * the three narrow columns are one width, the calendar's; Next meeting heads
 * the left column at every width, never beside the title; the pills are last.
 */
const tokens = readFileSync("app/src/style/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const root = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("}", tokens.indexOf(":root {")));
const prop = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();
const px = (name: string) => Number(prop(root, name)!.replace("px", ""));
const rows = (areas: string) => [...areas.matchAll(/"([^"]+)"/g)].map((m) => m[1]!.split(/\s+/));
const allAreas = [...tokens.matchAll(/--dashboard-areas:\s*([^;]+);/g)].map((m) => rows(m[1]!));

describe("the dashboard's grid", () => {
  it("makes its narrow columns one width, a tenth wider than a week of 28px days with the card's padding", () => {
    expect(px("--width-dashboard-side")).toBe(286);
    expect(Math.round(1.1 * (7 * 28 + 6 * px("--space-tight") + 2 * px("--space-card")))).toBe(286);
  });

  it("fills the calendar's width with its week, and its height with the quarter", () => {
    const css = readFileSync("app/src/style/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
    expect(rule("\n.calendar-grid")).toContain("grid-template-columns: repeat(7, minmax(0, 1fr))");
    expect(rule("\n.day")).toContain("aspect-ratio: 1");
    expect(rule(".calendar")).not.toContain("align-items");
    expect(rule(".calendar-months")).toContain("flex: 1 0 auto");
    expect(rule(".calendar-month")).toContain("flex-grow: var(--calendar-weeks)");
    expect(rule(".calendar-month::before")).toContain("flex-grow: 1");
    expect(rule(".calendar-month > .calendar-grid")).toContain("flex-grow: calc(var(--calendar-weeks) - 1)");
    expect(rule(".calendar-month > .calendar-grid")).toContain("align-content: space-between");
  });

  it("puts Next meeting, the memory and Signals down the left; then Today, Tasks and the quarter", () => {
    const wide = rows(prop(root, "--dashboard-areas")!);
    expect(prop(root, "--dashboard-columns")).toBe("var(--width-dashboard-side) minmax(0, 1fr) var(--width-dashboard-side) var(--width-dashboard-side)");
    expect(wide[0]).toEqual(["brand", "brand", "brand", "brand"]);
    expect(wide.slice(1, -1).map((r) => r[0])).toEqual(["meeting", "memory", "signals"]);
    for (const row of wide.slice(1, -1)) expect(row.slice(1)).toEqual(["today", "tasks", "calendar"]);
    // Signals takes the height left over.
    expect(prop(root, "--dashboard-rows")!.split(/\s+(?![^(]*\))/)[3]).toMatch(/1fr/);
  });

  it("ends the full-height cards above the pills' row, at the bottom of every layout", () => {
    const wide = rows(prop(root, "--dashboard-areas")!);
    expect(wide.at(-2)).toEqual(["signals", "today", "tasks", "calendar"]);
    expect(prop(root, "--dashboard-rows")!.split(/\s+(?![^(]*\))/)).toHaveLength(wide.length);
    for (const grid of allAreas) expect(grid.at(-1)!.every((cell) => cell === "pills")).toBe(true);
    const css = readFileSync("app/src/style/app.css", "utf8");
    const pills = css.slice(css.indexOf(".pills {"), css.indexOf("}", css.indexOf(".pills {")));
    expect(pills).toContain("grid-area: pills");
    expect(pills).toContain("justify-self: end");
  });

  it("leaves as much space under the title's ink as above it, the page margin and the gap under its lane included", () => {
    const css = readFileSync("app/src/style/app.css", "utf8");
    const brand = css.slice(css.indexOf(".brand {"), css.indexOf("}", css.indexOf(".brand {")));
    expect(brand).toContain("padding: calc(var(--space-title-art) - var(--space-panels)) var(--space-small);");
    expect(px("--space-title-art")).toBeGreaterThan(px("--space-panels"));
  });

  it("gives the narrow cards no scrollbar of their own, so none looks narrower than the calendar", () => {
    const css = readFileSync("app/src/style/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = css.match(/((?:\.[\w-]+,\s*)+\.[\w-]+)\s*\{\s*scrollbar-width: none;\s*\}/);
    expect(rule?.[1]!.split(/,\s*/).sort()).toEqual([".calendar", ".meeting-panel", ".memory-panel", ".signals-panel", ".tasks-panel"]);
  });

  it("never sets Next meeting beside the title, at any width", () => {
    for (const grid of allAreas) {
      expect(grid.find((r) => r.includes("brand"))!.every((cell) => cell === "brand")).toBe(true);
      const meeting = grid.findIndex((r) => r.includes("meeting"));
      const memory = grid.findIndex((r) => r.includes("memory"));
      expect(meeting).toBeLessThan(memory);
    }
  });
});
