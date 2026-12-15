import { describe, expect, it } from "vitest";
import { scoreRating } from "../../src/scoring/styles/rating.ts";
import type { RatingConfig } from "../../src/scoring/types.ts";
import { context, Q2 } from "./support.ts";

const daily: RatingConfig = { style: "rating", cadence: "daily", target: 7 };
const ratings = (...ns: (number | undefined)[]) => ns.map((n) => (n === undefined ? undefined : { rating: n }));
const week = { start: Q2.start, end: "2027-04-04" };

describe("1–10 goals (ADR-0009)", () => {
  it("an average of 6 against a target of 7 ≈ 86", () => {
    const result = scoreRating(daily, context(week, ratings(6, 6, 6, 6, 6, 6, 6)));
    expect(result.score).toBeCloseTo(85.71, 2);
    expect(Math.round(result.score!)).toBe(86);
  });

  it("at or above the target = 100, with the overflow kept", () => {
    expect(scoreRating(daily, context(week, ratings(7, 7, 7, 7, 7, 7, 7))).score).toBe(100);
    const above = scoreRating(daily, context(week, ratings(8, 8, 8, 8, 8, 8, 8)));
    expect(above.score).toBe(100);
    expect(above.actual).toBeCloseTo(800 / 7, 10);
  });

  it("has no volume win-back", () => {
    const result = scoreRating(daily, context(week, ratings(3, 3, 3, 3, 3, 3, 3)));
    expect(result.volume).toBeUndefined();
    expect(result.score).toBeCloseTo(300 / 7, 10);
  });

  it("rated weekly, flags a week with no rating", () => {
    const weekly: RatingConfig = { style: "rating", cadence: "weekly", target: 7 };
    const twoWeeks = { start: Q2.start, end: "2027-04-11" };
    const result = scoreRating(weekly, context(twoWeeks, ratings(undefined, undefined, undefined, undefined, undefined, undefined, 7)));
    expect(result.score).toBe(100);
    expect(result.missingDays).toHaveLength(7);
    expect(result.missingDays[0]).toBe("2027-04-05");
  });

  it("rated monthly (ADR-0028), flags a month with no rating, and scores the months rated", () => {
    const monthly: RatingConfig = { style: "rating", cadence: "monthly", target: 8 };
    // April by the Thursday rule is the five weeks to Sun May 2; May begins Mon May 3.
    const sixWeeks = { start: Q2.start, end: "2027-05-09" };
    const result = scoreRating(monthly, context(sixWeeks, ratings(undefined, undefined, 6)));
    expect(result.score).toBe(75);
    expect(result.missingDays).toHaveLength(7);
    expect(result.missingDays[0]).toBe("2027-05-03");
  });

  it("scores against the target, never on improvement from the starting rating (ADR-0028)", () => {
    // The same ratings against the same target score the same, wherever the user started.
    const same = ratings(6, 6, 6, 6, 6, 6, 6);
    const fromFour = scoreRating({ ...daily, start: 4 }, context(week, same));
    const fromSix = scoreRating({ ...daily, start: 6 }, context(week, same));
    const none = scoreRating(daily, context(week, same));
    expect(fromFour).toEqual(none);
    expect(fromSix).toEqual(none);
    // Six, from a start of four, against the target four plus two: all of it.
    expect(scoreRating({ style: "rating", cadence: "daily", target: 6, start: 4 }, context(week, same)).score).toBe(100);
  });
});
