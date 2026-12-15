import { describe, expect, it } from "vitest";
import { VOLUME_WIN_BACK } from "../../src/scoring/constants.ts";
import { daysOf } from "../../src/scoring/days.ts";
import { scoreFrequency } from "../../src/scoring/styles/frequency.ts";
import { winBack } from "../../src/scoring/styles/shared.ts";
import type { FrequencyConfig } from "../../src/scoring/types.ts";
import { context, counts, Q2, week, WEEK } from "./support.ts";

const fourAWeek: FrequencyConfig = { style: "frequency", per: "week", times: 4 };

describe("volume win-back (ADR-0007)", () => {
  it("wins back half the gap: consistency 69, volume 94 → 81.5 (the decision rounds it to 81)", () => {
    expect(VOLUME_WIN_BACK).toBe(0.5);
    expect(winBack(69, 94)).toBe(81.5);
  });

  it("only when volume is higher", () => {
    expect(winBack(80, 60)).toBe(80);
  });
});

describe("frequency (ADR-0007)", () => {
  it("scores a period by the share of its target hit: 3 of 4 = 75", () => {
    const result = scoreFrequency(fourAWeek, context(WEEK, counts(1, 1, 1, 0, 0, 0, 0)));
    expect(result.consistency).toBe(75);
    expect(result.volume).toBe(75);
    expect(result.score).toBe(75);
  });

  it("sets the quarter's target from the period target: 4 a week over 13 weeks = 52", () => {
    expect(daysOf(Q2)).toHaveLength(91);
    const halfway = Array.from({ length: 13 }, (_, i) => week(i % 2 === 0 ? 4 : 0)).flat();
    // 7 weeks of 4 = 28 of 52.
    const result = scoreFrequency(fourAWeek, context(Q2, counts(...halfway)));
    expect(result.volume).toBeCloseTo((100 * 28) / 52, 10);
  });

  it("caps each period at 100 for consistency, and lets volume win back half the gap", () => {
    // 6 weeks of 6 (each capped at 100), 7 weeks of 2 (50 each).
    const weeks = Array.from({ length: 13 }, (_, i) => week(i < 6 ? 6 : 2)).flat();
    const result = scoreFrequency(fourAWeek, context(Q2, counts(...weeks)));
    const consistency = (6 * 100 + 7 * 50) / 13;
    const volume = (100 * (36 + 14)) / 52;
    expect(result.consistency).toBeCloseTo(consistency, 10);
    expect(result.volume).toBeCloseTo(volume, 10);
    expect(result.score).toBeCloseTo(consistency + 0.5 * (volume - consistency), 10);
  });

  it("keeps the real percentage above 100 as overflow, and caps the score at 100", () => {
    const result = scoreFrequency(fourAWeek, context(WEEK, counts(1, 1, 1, 1, 1, 1, 0)));
    expect(result.score).toBe(100);
    expect(result.actual).toBe(150);
  });

  it("scores daily and monthly targets by their own periods", () => {
    const daily = scoreFrequency({ style: "frequency", per: "day", times: 2 }, context(WEEK, counts(2, 2, 1, 2, 2, 2, 0)));
    expect(daily.consistency).toBeCloseTo((5 * 100 + 50 + 0) / 7, 10);
    // Q2's April is Mar 29 to May 2 (5 weeks): 6 of a monthly 12, with every day known.
    const april = Array.from({ length: 35 }, (_, i) => ({ count: i < 6 ? 1 : 0 }));
    const monthly = scoreFrequency(
      { style: "frequency", per: "month", times: 12 },
      { ...context({ start: Q2.start, end: "2027-05-02" }, april) },
    );
    expect(monthly.consistency).toBe(50);
  });

  it("leaves unknown days out, shrinking the period's target, and flags them", () => {
    // 3 done, 2 not, 2 unknown: the target is 4 × 5/7.
    const result = scoreFrequency(fourAWeek, context(WEEK, counts(1, 1, 1, 0, 0, undefined, undefined)));
    expect(result.missingDays).toEqual(["2027-04-03", "2027-04-04"]);
    expect(result.consistency).toBe(100);
    expect(result.actual).toBeCloseTo(105, 10);
  });

  it("has no score when no day is known", () => {
    const result = scoreFrequency(fourAWeek, context(WEEK, []));
    expect(result.score).toBeNull();
    expect(result.missingDays).toHaveLength(7);
  });
});

describe("frequency over a quarter (ADR-0028)", () => {
  const tenAQuarter: FrequencyConfig = { style: "frequency", per: "quarter", times: 10 };

  it("scores the whole quarter as one period: 5 of 10 is 50", () => {
    const days = daysOf(Q2).map((_, i) => (i % 10 === 0 && i < 50 ? 1 : 0));
    expect(scoreFrequency(tenAQuarter, context(Q2, counts(...days))).score).toBeCloseTo(50, 10);
  });

  it("shrinks the target to the days known", () => {
    // One week of the 91-day quarter known: a target of 10 × 7⁄91.
    const result = scoreFrequency(tenAQuarter, context(WEEK, counts(1, 0, 0, 0, 0, 0, 0)));
    expect(result.actual).toBeCloseTo(100 / ((10 * 7) / 91), 10);
    expect(result.score).toBe(100);
  });
});
