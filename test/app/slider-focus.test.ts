import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Fourth round: a slider looks the same at all times; focus shows on its lit bars, never as a fill.
// Its follow-up: the same cue by pointer as by keyboard, so it hangs on :focus (a press focuses the slider and
// holds it through the drag), not :focus-visible alone.
const css = readFileSync("app/src/style/app.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const ledSource = readFileSync("app/src/ui/led-gauge.ts", "utf8");

describe("a slider's focus", () => {
  it("takes no soft fill, ring or border", () => {
    const fill = css.match(/([^{}]+)\{\s*background-image: linear-gradient\(var\(--colour-hover-fill\)/)![1]!;
    expect(fill).toContain(':not([role="slider"])');
    for (const [, selector, body] of css.matchAll(/([^{}]*led-gauge[^{}]*:focus[^{}]*)\{([^}]*)\}/g)) {
      expect(body, selector).not.toMatch(/background|outline|border|box-shadow/);
    }
    expect(css).toMatch(/\[role="slider"\]:focus\s*\{\s*outline: none;\s*\}/);
  });

  it("shows on the lit bars, by pointer as by keyboard, never on a fixed one", () => {
    expect(css).toMatch(/\.led-gauge:not\(\[aria-disabled="true"\]\):focus \.led\.lit\s*\{[^}]*transform/);
    expect(css).not.toMatch(/led-gauge[^{}]*:focus-visible/);
  });

  it("comes with a press: the slider takes focus when the pointer goes down", () => {
    expect(ledSource).toMatch(/"pointerdown"[\s\S]{0,200}element\.focus\(\)/);
  });
});
