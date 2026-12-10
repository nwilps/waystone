import { describe, expect, it } from "vitest";
import { NEGATIVE_FLOOR } from "../../src/scoring/constants.ts";
import { limitScore, scoreNegativeFrequency } from "../../src/scoring/styles/negative-frequency.ts";
import type { NegativeFrequencyConfig } from "../../src/scoring/types.ts";
import { context, counts, Q2, week, WEEK } from "./support.ts";

const twoAWeek: NegativeFrequencyConfig = { style: "negative-frequency", per: "week", limit: 2 };
const noneAWeek: NegativeFrequencyConfig = { style: "negative-frequency", per: "week", limit: 0 };
const score = (config: NegativeFrequencyConfig, n: number) =>
  scoreNegativeFrequency(config, context(WEEK, counts(...week(n)))).score;

describe("negative frequency (ADR-0007)", () => {
  it("a 2-a-week limit: within = 100, 3 → 50, 4 → 0, 5 → −50, 6+ → −100", () => {
    expect([0, 1, 2].map((n) => score(twoAWeek, n))).toEqual([100, 100, 100]);
    expect(score(twoAWeek, 3)).toBe(50);
    expect(score(twoAWeek, 4)).toBe(0);
    expect(score(twoAWeek, 5)).toBe(-50);
    expect(score(twoAWeek, 6)).toBe(-100);
    expect(score(twoAWeek, 9)).toBe(-100);
    expect(NEGATIVE_FLOOR).toBe(-100);
  });

  it("a limit of 0 counts as 1: 1 slip → 0, 2+ → −100", () => {
    expect(score(noneAWeek, 0)).toBe(100);
    expect(score(noneAWeek, 1)).toBe(0);
    expect(score(noneAWeek, 2)).toBe(-100);
    expect(score(noneAWeek, 5)).toBe(-100);
  });

  it("scores the other example limits by the same rule", () => {
    // 5 beers a week, 1 ice cream a month.
    expect(limitScore(7, 5, 5)).toBe(60);
    expect(limitScore(2, 1, 1)).toBe(0);
  });

  it("starts each period fresh, and volume (total against allowance) wins back half the gap", () => {
    // One bad week of 6 (−100), twelve clean weeks.
    const weeks = Array.from({ length: 13 }, (_, i) => week(i === 0 ? 6 : 0)).flat();
    const result = scoreNegativeFrequency(twoAWeek, context(Q2, counts(...weeks)));
    const consistency = (12 * 100 - 100) / 13;
    expect(result.consistency).toBeCloseTo(consistency, 10);
    // 6 against an allowance of 26: within it.
    expect(result.volume).toBe(100);
    expect(result.score).toBeCloseTo(consistency + 0.5 * (100 - consistency), 10);
  });

  it("scores volume against the quarter's allowance the same way", () => {
    // 3 a week every week: 39 against 26 → 50.
    const weeks = Array.from({ length: 13 }, () => week(3)).flat();
    const result = scoreNegativeFrequency(twoAWeek, context(Q2, counts(...weeks)));
    expect(result.volume).toBeCloseTo(50, 10);
    expect(result.score).toBeCloseTo(50, 10);
  });

  it("supports a quarterly limit", () => {
    const quarterly: NegativeFrequencyConfig = { style: "negative-frequency", per: "quarter", limit: 4 };
    const days = Array.from({ length: 91 }, (_, i) => (i < 6 ? 1 : 0));
    expect(scoreNegativeFrequency(quarterly, context(Q2, counts(...days))).score).toBe(50);
  });

  it("leaves unknown days out, shrinking the limit to the known days, and flags them", () => {
    const result = scoreNegativeFrequency(twoAWeek, context(WEEK, counts(0, 0, 0, 0, 0, 0, undefined)));
    expect(result.score).toBe(100);
    expect(result.missingDays).toEqual(["2027-04-04"]);
  });
});
