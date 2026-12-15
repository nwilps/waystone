import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fourth round: a slider looks the same at all times; focus shows on its lit bars or needle, never as a fill.
const css = readFileSync("app/src/style/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("a slider's keyboard focus", () => {
  it("takes no soft fill, ring or border", () => {
    const fill = css.match(/([^{}]+)\{\s*background-image: linear-gradient\(var\(--colour-hover-fill\)/)![1]!;
    expect(fill).toContain(':not([role="slider"])');
    for (const [, selector, body] of css.matchAll(/([^{}]*(?:led-gauge|felt-track)[^{}]*:focus-visible[^{}]*)\{([^}]*)\}/g)) {
      expect(body, selector).not.toMatch(/background|outline|border|box-shadow/);
    }
  });

  it("shows on the lit bars and the needle", () => {
    expect(css).toMatch(/\.led-gauge:focus-visible \.led\.lit\s*\{[^}]*transform/);
    expect(css).toMatch(/\.felt-track:focus-visible \.felt-thumb\s*\{[^}]*transform/);
  });
});
