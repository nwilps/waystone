import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * The dashboard's grid (ADR-0015, Noah 2026-12-13), read from tokens.css:
 * the three narrow columns are one width, the calendar's; Next meeting heads
 * the left column at every width, never beside the title.
 */
const tokens = readFileSync("app/src/style/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const root = tokens.slice(tokens.indexOf(":root {"), tokens.indexOf("}", tokens.indexOf(":root {")));
const prop = (block: string, name: string) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim();
const px = (name: string) => Number(prop(root, name)!.replace("px", ""));
const rows = (areas: string) => [...areas.matchAll(/"([^"]+)"/g)].map((m) => m[1]!.split(/\s+/));
const allAreas = [...tokens.matchAll(/--dashboard-areas:\s*([^;]+);/g)].map((m) => rows(m[1]!));

describe("the dashboard's grid", () => {
  it("makes its narrow columns a week of days wide, with the card's padding on either side", () => {
    expect(prop(root, "--width-dashboard-side")).toBe("calc(7 * var(--size-day) + 6 * var(--space-tight) + 2 * var(--space-card))");
    expect(7 * px("--size-day") + 6 * px("--space-tight") + 2 * px("--space-card")).toBe(260);
  });

  it("puts Next meeting, the memory and Signals down the left; then Today, Tasks and the quarter", () => {
    const wide = rows(prop(root, "--dashboard-areas")!);
    expect(prop(root, "--dashboard-columns")).toBe("var(--width-dashboard-side) minmax(0, 1fr) var(--width-dashboard-side) var(--width-dashboard-side)");
    expect(wide[0]).toEqual(["brand", "brand", "brand", "brand"]);
    expect(wide.slice(1).map((r) => r[0])).toEqual(["meeting", "memory", "signals"]);
    for (const row of wide.slice(1)) expect(row.slice(1)).toEqual(["today", "tasks", "calendar"]);
    // Signals takes the height left over.
    expect(prop(root, "--dashboard-rows")!.split(/\s+(?![^(]*\))/)[3]).toMatch(/1fr/);
  });

  it("lets the full-height cards reach the window's bottom margin, with nothing under them", () => {
    const wide = rows(prop(root, "--dashboard-areas")!);
    expect(wide.at(-1)).toEqual(["signals", "today", "tasks", "calendar"]);
    expect(prop(root, "--dashboard-rows")!.split(/\s+(?![^(]*\))/)).toHaveLength(wide.length);
  });

  it("puts the pills at the top right: in the title's lane where it is wide, on a row of their own above it where it isn't", () => {
    expect(prop(root, "--dashboard-pills-area")).toBe("brand");
    for (const grid of allAreas.slice(1)) expect(grid[0]!.every((cell) => cell === "pills")).toBe(true);
    const css = readFileSync("app/src/style/app.css", "utf8");
    const pills = css.slice(css.indexOf(".pills {"), css.indexOf("}", css.indexOf(".pills {")));
    expect(pills).toContain("grid-area: var(--dashboard-pills-area)");
    expect(pills).toContain("justify-self: end");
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
