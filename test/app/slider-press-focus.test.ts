// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { feltGauge, feltSlider } from "../../app/src/ui/felt-slider.ts";
import { ledGauge } from "../../app/src/ui/led-gauge.ts";

// The focus cue hangs on :focus, so a press must focus the slider and keep it focused through the drag:
// the bulge (or the thicker needle) then shows by pointer just as by keyboard, and goes when focus leaves.
const pointer = (el: Element, type: string) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 0 }));

describe("a slider pressed by the pointer", () => {
  afterEach(() => document.body.replaceChildren());

  const sliders: [string, () => HTMLElement][] = [
    ["the LED gauge (an area slider)", () => ledGauge({ label: "Example", value: 4 }).element],
    ["the felt gauge", () => feltGauge({ label: "Example", value: 40 }).element],
    ["the meetings' felt slider", () => feltSlider({ label: "Example", value: 40 }).element.querySelector<HTMLElement>(".felt-track")!],
  ];

  for (const [name, make] of sliders) {
    it(`${name} takes focus on the press, keeps it through the drag, and loses it when focus moves on`, () => {
      const slider = make();
      const elsewhere = document.createElement("button");
      document.body.append(slider.closest(".felt-slider") ?? slider, elsewhere);
      pointer(slider, "pointerdown");
      expect(slider.matches(":focus")).toBe(true);
      pointer(slider, "pointermove");
      pointer(slider, "pointerup");
      expect(slider.matches(":focus")).toBe(true);
      elsewhere.focus();
      expect(slider.matches(":focus")).toBe(false);
    });
  }

  it("a fixed one is never focused by a press", () => {
    const gauge = ledGauge({ label: "Example", value: 4, fixed: true }).element;
    document.body.append(gauge);
    pointer(gauge, "pointerdown");
    expect(gauge.matches(":focus")).toBe(false);
    expect(gauge.getAttribute("aria-disabled")).toBe("true");
  });
});
