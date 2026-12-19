// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyFrom } from "../../app/src/logic/copy.ts";
import { ledGauge } from "../../app/src/ui/led-gauge.ts";

const shared = copyFrom("interface/shared.txt");
const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));

// An invented label: the component's structure and behaviour, not any shipped words.
describe("the LED gauge", () => {
  afterEach(() => vi.useRealTimers());

  it("is a labelled slider from 1 to its bar count, coloured red to green", () => {
    const { element } = ledGauge({ label: "Example", value: 4 });
    expect(element.getAttribute("role")).toBe("slider");
    expect(element.tabIndex).toBe(0);
    expect(element.getAttribute("aria-label")).toBe("Example");
    expect(element.getAttribute("aria-valuemin")).toBe("1");
    expect(element.getAttribute("aria-valuemax")).toBe("10");
    expect(element.getAttribute("aria-valuenow")).toBe("4");
    expect(element.getAttribute("aria-valuetext")).toBe(shared("led-gauge.reading", { value: 4, max: 10 }));
    const bars = [...element.querySelectorAll(".led")];
    expect(bars.map((b) => b.className.replace(" lit", ""))).toEqual([...Array(3).fill("led led-red"), ...Array(3).fill("led led-yellow"), ...Array(4).fill("led led-green")]);
    expect(bars.map((b) => b.classList.contains("lit"))).toEqual([true, true, true, true, false, false, false, false, false, false]);
    expect(element.querySelector(".led-number")!.textContent).toBe("4");
  });

  it("takes any number of bars", () => {
    const { element } = ledGauge({ label: "Example", value: null, bars: 5 });
    expect(element.querySelectorAll(".led")).toHaveLength(5);
    expect(element.getAttribute("aria-valuemax")).toBe("5");
  });

  it("not logged yet: every bar dim, a dash for the number, no value", () => {
    const { element, value } = ledGauge({ label: "Example", value: null });
    expect(value()).toBeNull();
    expect(element.querySelectorAll(".led.lit")).toHaveLength(0);
    expect(element.classList.contains("led-unset")).toBe(true);
    expect(element.querySelector(".led-number")!.textContent).toBe("–");
    expect(element.hasAttribute("aria-valuenow")).toBe(false);
    expect(element.getAttribute("aria-valuetext")).toBe(shared("led-gauge.not-set"));
  });

  it("keys in a run show at once and save once, when they pause or the gauge is left", () => {
    vi.useFakeTimers();
    const saved: number[] = [];
    const { element, value } = ledGauge({ label: "Example", value: 5, onChange: (v) => saved.push(v) });
    key(element, "ArrowRight");
    key(element, "ArrowRight");
    expect(element.getAttribute("aria-valuenow")).toBe("7");
    expect(saved).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(saved).toEqual([7]);
    expect(value()).toBe(7);
    key(element, "Home");
    element.dispatchEvent(new FocusEvent("blur"));
    expect(saved).toEqual([7, 1]);
    key(element, "End");
    key(element, "a");
    vi.advanceTimersByTime(1000);
    expect(saved).toEqual([7, 1, 10]);
  });

  it("clears with Delete or Backspace, a run still waiting included, and saves nothing more (ADR-0038)", () => {
    vi.useFakeTimers();
    const saved: number[] = [];
    let cleared = 0;
    const { element, value } = ledGauge({ label: "Example", value: 5, onChange: (v) => saved.push(v), onClear: () => cleared++ });
    key(element, "ArrowRight");
    key(element, "Delete");
    vi.advanceTimersByTime(1000);
    expect([saved, cleared, value()]).toEqual([[], 1, null]);
    expect(element.querySelectorAll(".led.lit")).toHaveLength(0);
    expect(element.querySelector(".led-number")!.textContent).toBe("–");
    expect(element.hasAttribute("aria-valuenow")).toBe(false);
    // Already clear: nothing to clear again.
    key(element, "Backspace");
    expect(cleared).toBe(1);
    // Set again, then Backspace, as a Mac's Delete key sends.
    key(element, "End");
    element.dispatchEvent(new FocusEvent("blur"));
    key(element, "Backspace");
    expect([saved, cleared, value()]).toEqual([[10], 2, null]);
  });

  it("leaves Delete and Backspace alone where it can't be cleared", () => {
    const { element, value } = ledGauge({ label: "Example", value: 5 });
    const event = new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    expect([event.defaultPrevented, value()]).toEqual([false, 5]);
  });

  it("saves nothing when a key leaves it where it was", () => {
    vi.useFakeTimers();
    const saved: number[] = [];
    const { element } = ledGauge({ label: "Example", value: 10, onChange: (v) => saved.push(v) });
    key(element, "ArrowRight");
    vi.advanceTimersByTime(1000);
    expect(saved).toEqual([]);
  });
});
