import { describe, expect, it } from "vitest";
import { placeTip, type Box } from "../../../app/src/logic/tip-place.ts";

// A 1000 by 600 window, a panel inset inside it, a reminder 200 by 60, 4 apart from its word.
const win: Box = { left: 0, top: 0, right: 1000, bottom: 600 };
const panel: Box = { left: 100, top: 50, right: 900, bottom: 550 };
const tip = { width: 200, height: 60 };
const gap = 4;
const word = (left: number, top: number, width = 50, height = 20): Box => ({ left, top, right: left + width, bottom: top + height });

/** The reminder's box, for checking it stays inside. */
const boxOf = (p: { left: number; top: number }) => ({ left: p.left, top: p.top, right: p.left + tip.width, bottom: p.top + tip.height });
const inside = (b: Box, room: Box) => b.left >= room.left && b.top >= room.top && b.right <= room.right && b.bottom <= room.bottom;

describe("where a Waystone word's reminder opens", () => {
  it("opens below the word, at its left, when there is room", () => {
    expect(placeTip(word(300, 200), tip, gap, panel, win)).toEqual({ left: 300, top: 224, side: "below" });
  });

  it("opens above a word near the panel's bottom, never past it", () => {
    const place = placeTip(word(300, 520), tip, gap, panel, win);
    expect(place).toEqual({ left: 300, top: 456, side: "above" });
    expect(inside(boxOf(place), panel)).toBe(true);
  });

  it("stays below a word near the panel's top", () => {
    const place = placeTip(word(300, 55), tip, gap, panel, win);
    expect(place.side).toBe("below");
    expect(inside(boxOf(place), panel)).toBe(true);
  });

  it("moves left from the panel's right edge, and right from its left edge", () => {
    const right = placeTip(word(860, 200, 30), tip, gap, panel, win);
    expect(right.left).toBe(700);
    expect(inside(boxOf(right), panel)).toBe(true);
    const left = placeTip(word(90, 200, 30), tip, gap, panel, win);
    expect(left.left).toBe(100);
  });

  it("keeps clear of all four corners", () => {
    const corners = [word(105, 55), word(860, 55, 30), word(105, 525), word(860, 525, 30)];
    for (const w of corners) {
      const place = placeTip(w, tip, gap, panel, win);
      expect(inside(boxOf(place), panel), JSON.stringify(w)).toBe(true);
      // Never over the word itself.
      const b = boxOf(place);
      expect(b.bottom <= w.top || b.top >= w.bottom, JSON.stringify(w)).toBe(true);
    }
  });

  it("uses the window when the panel is too short for the reminder either way", () => {
    const short: Box = { left: 100, top: 300, right: 900, bottom: 360 };
    const place = placeTip(word(300, 320), tip, gap, short, win);
    expect(place).toEqual({ left: 300, top: 344, side: "below" });
    expect(inside(boxOf(place), win)).toBe(true);
  });

  it("uses the window's sides when the panel is narrower than the reminder", () => {
    const narrow: Box = { left: 880, top: 50, right: 990, bottom: 550 };
    const place = placeTip(word(900, 200), tip, gap, narrow, win);
    expect(place.left).toBe(800);
    expect(inside(boxOf(place), win)).toBe(true);
  });

  it("never runs past the window, with no panel, at its bottom-right corner", () => {
    const place = placeTip(word(980, 590, 20, 10), tip, gap, null, win);
    expect(place.side).toBe("above");
    expect(inside(boxOf(place), win)).toBe(true);
  });

  it("covers the word rather than leave the window when there is no room either side", () => {
    const tiny: Box = { left: 0, top: 0, right: 1000, bottom: 80 };
    const place = placeTip(word(10, 30), tip, gap, null, tiny);
    expect(place.top).toBe(20);
    expect(inside(boxOf(place), tiny)).toBe(true);
  });
});
