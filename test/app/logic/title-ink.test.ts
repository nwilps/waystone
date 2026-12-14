import { describe, expect, it } from "vitest";
import { inkInsets, type LineInk } from "../../../app/src/logic/title-ink.ts";

/*
 * The ASCII title's box trimmed to its ink (ADR-0015, Noah 2026-12-13).
 * Invented metrics: a face with an ascent of 8 and a descent of 2 at a size
 * of 10, set at a leading of 1.2, so each line is 12 high with 1 above and 1
 * below the face, and its baseline 9 down the line.
 */
const face = { ascent: 8, descent: 2 };
const line = (inkAscent: number, inkDescent: number): LineInk => ({ ...face, inkAscent, inkDescent, blank: false });
const blank: LineInk = { ...face, inkAscent: 0, inkDescent: 0, blank: true };

describe("the title's ink", () => {
  it("starts low in the top line when that line is all underscores", () => {
    // Underscores: ink from 1 to 2 below the baseline.
    const ink = inkInsets([line(-1, 2), line(7, 1), line(-1, 2)], 10, 1.2)!;
    expect(ink.top).toBeCloseTo(1.0); // 9 + 1 = 10 down, over a size of 10
    // The last line's baseline is 24 + 9 = 33: its ink ends at 35, 1 short of the box's 36.
    expect(ink.bottom).toBeCloseTo(-0.1);
  });

  it("reaches past the box when the bottom line's ink goes below it", () => {
    const ink = inkInsets([line(7, 1), line(7, 4)], 10, 1.2)!;
    expect(ink.top).toBeCloseTo(0.2); // 9 - 7
    expect(ink.bottom).toBeCloseTo(0.1); // 12 + 9 + 4 = 25, past 24
  });

  it("takes the highest and lowest ink of any line, not only the first and last", () => {
    // The middle line's ink rises above the top line's underscores and falls below the last line.
    const ink = inkInsets([line(-1, 2), line(12, 16), line(7, 1)], 10, 1.2)!;
    expect(ink.top).toBeCloseTo(0.9); // 12 + 9 - 12 = 9
    expect(ink.bottom).toBeCloseTo(0.1); // 12 + 9 + 16 = 37, past 36
  });

  it("skips lines with no ink, and gives nothing when there is none", () => {
    expect(inkInsets([blank, line(7, 1)], 10, 1.2)!.top).toBeCloseTo(1.4); // 12 + 9 - 7
    expect(inkInsets([blank, blank], 10, 1.2)).toBeNull();
  });
});
