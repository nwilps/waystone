import { describe, expect, it } from "vitest";
import { gaugeKey, isClearKey, isLit, valueAt, zoneOf } from "../../../app/src/logic/led-gauge.ts";

describe("the LED gauge's arithmetic", () => {
  it("takes the bar under the pointer, held at the ends", () => {
    // Ten bars across 100 units from 50: each bar is 10 wide.
    expect(valueAt(50, 50, 100, 10)).toBe(1);
    expect(valueAt(55, 50, 100, 10)).toBe(1);
    expect(valueAt(60, 50, 100, 10)).toBe(1);
    expect(valueAt(61, 50, 100, 10)).toBe(2);
    expect(valueAt(118, 50, 100, 10)).toBe(7);
    expect(valueAt(150, 50, 100, 10)).toBe(10);
    expect(valueAt(0, 50, 100, 10)).toBe(1);
    expect(valueAt(400, 50, 100, 10)).toBe(10);
    expect(valueAt(70, 50, 0, 10)).toBe(1);
  });

  it("moves by one on the arrows, to the ends on Home and End, and ignores other keys", () => {
    expect(gaugeKey(5, "ArrowRight", 10)).toBe(6);
    expect(gaugeKey(5, "ArrowUp", 10)).toBe(6);
    expect(gaugeKey(5, "ArrowLeft", 10)).toBe(4);
    expect(gaugeKey(5, "ArrowDown", 10)).toBe(4);
    expect(gaugeKey(10, "ArrowRight", 10)).toBe(10);
    expect(gaugeKey(1, "ArrowLeft", 10)).toBe(1);
    expect(gaugeKey(5, "Home", 10)).toBe(1);
    expect(gaugeKey(5, "End", 10)).toBe(10);
    expect(gaugeKey(5, "a", 10)).toBeNull();
    expect(gaugeKey(5, "Tab", 10)).toBeNull();
  });

  it("moves by a tenth of the bars on Page Up and Down: ten on a hundred, one on ten", () => {
    expect(gaugeKey(50, "PageUp", 100)).toBe(60);
    expect(gaugeKey(50, "PageDown", 100)).toBe(40);
    expect(gaugeKey(95, "PageUp", 100)).toBe(100);
    expect(gaugeKey(5, "PageDown", 100)).toBe(1);
    expect(gaugeKey(5, "PageUp", 10)).toBe(6);
    expect(gaugeKey(null, "PageUp", 100)).toBe(10);
    expect(gaugeKey(null, "PageDown", 100)).toBe(1);
  });

  it("starts at 1 from unset", () => {
    expect(gaugeKey(null, "ArrowRight", 10)).toBe(1);
    expect(gaugeKey(null, "ArrowLeft", 10)).toBe(1);
    expect(gaugeKey(null, "End", 10)).toBe(10);
  });

  it("colours ten bars red, yellow, green from the left: 1–3, 4–6, 7–10", () => {
    expect(Array.from({ length: 10 }, (_, i) => zoneOf(i + 1, 10))).toEqual(["red", "red", "red", "yellow", "yellow", "yellow", "green", "green", "green", "green"]);
  });

  it("lights the bars up to and including the value, and none while unset", () => {
    expect(Array.from({ length: 10 }, (_, i) => isLit(i + 1, 4))).toEqual([true, true, true, true, false, false, false, false, false, false]);
    expect(Array.from({ length: 10 }, (_, i) => isLit(i + 1, null)).some(Boolean)).toBe(false);
    expect(isLit(10, 10)).toBe(true);
  });
});

describe("clearing a gauge (ADR-0038)", () => {
  it("takes Delete and Backspace, so a Mac's Delete clears too, and nothing else", () => {
    expect(["Delete", "Backspace", "Escape", "Clear", "d"].map(isClearKey)).toEqual([true, true, false, false, false]);
  });
});
