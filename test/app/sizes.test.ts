// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { startWindowSize, watchSize } from "../../app/src/ui/sizes.ts";

/*
 * The sizes the stylesheet gets as plain pixels (ADR-0015, the text's size):
 * the window's for the unit, and a container's for the title and the
 * calendar, so no font-size ever holds vw, vh or cq units (layout-scale.test.ts).
 */
describe("the sizes handed to the stylesheet", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sets the window's width and height in pixels on the root, and again when it is resized", () => {
    vi.stubGlobal("innerWidth", 1650);
    vi.stubGlobal("innerHeight", 928);
    startWindowSize();
    const root = document.documentElement.style;
    expect([root.getPropertyValue("--window-width"), root.getPropertyValue("--window-height")]).toEqual(["1650px", "928px"]);
    vi.stubGlobal("innerWidth", 2640.5);
    vi.stubGlobal("innerHeight", 1485);
    window.dispatchEvent(new Event("resize"));
    expect([root.getPropertyValue("--window-width"), root.getPropertyValue("--window-height")]).toEqual(["2640.5px", "1485px"]);
  });

  it("sets a container's content box in pixels on it, under the name given, as it changes size", () => {
    let report: ResizeObserverCallback = () => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const box = document.createElement("div");
    watchSize(box, "calendar");
    const resize = (inlineSize: number, blockSize: number) =>
      report([{ contentBoxSize: [{ inlineSize, blockSize }], contentRect: { width: 0, height: 0 } } as unknown as ResizeObserverEntry], {} as ResizeObserver);
    resize(240, 512.25);
    expect([box.style.getPropertyValue("--calendar-width"), box.style.getPropertyValue("--calendar-height")]).toEqual(["240px", "512.25px"]);
    resize(180, 400);
    expect([box.style.getPropertyValue("--calendar-width"), box.style.getPropertyValue("--calendar-height")]).toEqual(["180px", "400px"]);
  });
});
