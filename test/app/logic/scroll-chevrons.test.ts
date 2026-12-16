import { describe, expect, it } from "vitest";
import { chevronsFor, edgeTolerance, type ScrollState } from "../../../app/src/logic/scroll-chevrons.ts";

// A box 300 high on screen at 100 to 400, holding 1000 of content.
const box = (scrollTop: number, over: Partial<ScrollState> = {}): ScrollState => ({
  scrollable: true,
  scrollTop,
  scrollHeight: 1000,
  clientHeight: 300,
  viewTop: 100,
  viewBottom: 400,
  contentTop: 100 - scrollTop,
  contentBottom: 1100 - scrollTop,
  tolerance: 1,
  ...over,
});

describe("the scroll chevrons (ADR-0033)", () => {
  it("show only the down one at the top", () => {
    expect(chevronsFor(box(0))).toEqual({ up: false, down: true });
  });

  it("show both in the middle", () => {
    expect(chevronsFor(box(350))).toEqual({ up: true, down: true });
  });

  it("show only the up one at the end", () => {
    expect(chevronsFor(box(700))).toEqual({ up: true, down: false });
  });

  it("show neither when the content fits exactly, or the box doesn't scroll", () => {
    expect(chevronsFor(box(0, { scrollHeight: 300, contentBottom: 400 }))).toEqual({ up: false, down: false });
    expect(chevronsFor(box(0, { scrollable: false }))).toEqual({ up: false, down: false });
    expect(chevronsFor(box(0, { contentTop: null, contentBottom: null }))).toEqual({ up: false, down: false });
  });

  it("hide the down one at the end at a fractional scale, where the counters read a pixel short", () => {
    // At 1.1, scrolled as far as it goes: 699 + 300 of 1000, the last piece a fraction past the bottom.
    const end = box(699, { contentBottom: 400.4, contentTop: -598.6, tolerance: edgeTolerance(1.1) });
    expect(chevronsFor(end)).toEqual({ up: true, down: false });
  });

  it("hide a chevron when the box can't move that way, whatever the content says", () => {
    // The last piece still sits 30 past the bottom, but no scroll is left to bring it in.
    expect(chevronsFor(box(700, { contentBottom: 430 })).down).toBe(false);
    // Content above the top, but the box is already at its top.
    expect(chevronsFor(box(0, { contentTop: 60 })).up).toBe(false);
  });

  it("count less than a pixel, or a device pixel when that is more, as nothing", () => {
    expect(edgeTolerance(2)).toBe(1);
    expect(edgeTolerance(0.5)).toBe(2);
    expect(edgeTolerance(0)).toBe(1);
    expect(chevronsFor(box(0.6, { contentTop: 99.4 })).up).toBe(false);
  });
});
