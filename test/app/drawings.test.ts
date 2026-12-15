// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cairnScene } from "../../app/src/ui/cairn.ts";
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

  it("stack the cairn's slabs on a boulder: a ground, a boulder and nine closed stones", () => {
    const paths = [...cairnScene().querySelectorAll("path")].map((p) => p.getAttribute("d")!);
    expect(paths).toHaveLength(11);
    expect(paths.filter((d) => d.endsWith("Z"))).toHaveLength(9);
  });
});
