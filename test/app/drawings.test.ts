// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cairn, cairnScene } from "../../app/src/ui/cairn.ts";
import { markScene } from "../../app/src/ui/scenes.ts";
import { sketch } from "../../app/src/ui/sketch.ts";

// The hand-drawn pictures (third round): lines only, in the ink the stylesheet gives them.
describe("the hand-drawn pictures", () => {
  it("draw the same line from the same seed, and a different one from another", () => {
    const points = [[0, 0], [100, 0], [200, 10]] as const;
    expect(sketch(points, { seed: 3 })).toBe(sketch(points, { seed: 3 }));
    expect(sketch(points, { seed: 3 })).not.toBe(sketch(points, { seed: 4 }));
  });

  it("keep an open line's two ends where they were put", () => {
    const d = sketch([[10, 20], [90, 25], [170, 20]], { wobble: 3, seed: 2 });
    expect(d.startsWith("M10 20")).toBe(true);
    expect(d.endsWith("170 20")).toBe(true);
  });

  it("are lines with no colour or fill of their own, hidden from a screen reader", () => {
    for (const svg of [cairnScene(), markScene("vision"), markScene("ten-year"), markScene("five-year")]) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      const paths = [...svg.querySelectorAll("path")];
      expect(paths.length).toBeGreaterThan(2);
      for (const path of paths) {
        expect(path.getAttribute("d")).toMatch(/^M[\d.-]+ [\d.-]+( C[\d. -]+)+Z?$/);
        for (const attribute of ["fill", "stroke", "style"]) expect(path.hasAttribute(attribute)).toBe(false);
      }
    }
  });

  it("start their fields just above their lines: no dead space over the vision or the 5-year mark, the 10-year as before", () => {
    const ys = (svg: SVGElement) => [...svg.querySelectorAll("path")].flatMap((p) => [...p.getAttribute("d")!.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2])));
    for (const kind of ["vision", "five-year"] as const) {
      const svg = markScene(kind);
      const [, top = 0, , height = 0] = svg.getAttribute("viewBox")!.split(" ").map(Number);
      expect(top + height).toBe(240);
      const highest = Math.min(...ys(svg));
      // Clear of the heavy line's half width, and no more than a little air above it.
      expect(highest - top, kind).toBeGreaterThan(4);
      expect(highest - top, kind).toBeLessThan(24);
    }
    expect(markScene("ten-year").getAttribute("viewBox")).toBe("0 0 640 240");
  });

  it("stack the cairn's stones on a boulder: a closed boulder and four closed stones, a few faint facets", () => {
    const paths = [...cairnScene().querySelectorAll("path")];
    expect(paths.filter((p) => p.getAttribute("d")!.endsWith("Z"))).toHaveLength(5);
    expect(paths.filter((p) => p.classList.contains("cairn-facet")).length).toBeGreaterThan(0);
  });

  it("are one cairn wherever it appears: a meeting's is the same lines, its laid stones from the top in the accent", () => {
    const lines = (svg: SVGElement) => [...svg.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    expect(lines(cairn(1))).toEqual(lines(cairnScene()));
    const laidStones = (n: number) => [...cairn(n).querySelectorAll("path.cairn-laid:not(.cairn-facet)")].length;
    expect(laidStones(1)).toBe(1);
    expect(laidStones(3)).toBe(3);
    expect(cairnScene().querySelector(".cairn-laid")).toBeNull();
  });
});
