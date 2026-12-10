import { describe, expect, it } from "vitest";
import type { Day } from "../../../src/scoring/days.ts";
import type { CheckInValue, StyleConfig } from "../../../src/scoring/types.ts";
import { formatWeekCount, weekCount } from "../../../app/src/logic/week-counts.ts";

/** Invented example data. A week from Monday 2027-01-04. */
const WEEK = { start: "2027-01-04", end: "2027-01-10" };
const days = (...values: (NonNullable<CheckInValue> | undefined)[]) => {
  const map = new Map<Day, NonNullable<CheckInValue>>();
  values.forEach((v, i) => v && map.set(`2027-01-${String(4 + i).padStart(2, "0")}`, v));
  return map;
};
const text = (config: StyleConfig, values: Map<Day, NonNullable<CheckInValue>>) => formatWeekCount(weekCount(config, values, WEEK));

describe("this week's plain counts (ADR-0010)", () => {
  it("count a habit against its weekly target: 3 of 4", () => {
    const config: StyleConfig = { style: "frequency", per: "week", times: 4 };
    expect(text(config, days({ count: 1 }, { count: 0 }, { count: 1 }, undefined, { count: 1 }))).toBe("3 of 4");
    expect(text({ ...config, per: "day", times: 2 }, days({ count: 2 }, { count: 1 }))).toBe("3 of 14");
    expect(text({ ...config, per: "month", times: 12 }, days({ count: 2 }))).toBe("2 this week");
  });

  it("count an amount in its unit: 1,200 of 2,000 words", () => {
    const config: StyleConfig = {
      style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 4, unit: "words",
    };
    expect(text(config, days({ amount: 700 }, { amount: 0 }, { amount: 500 }))).toBe("1,200 of 2,000 words");
  });

  it("count rated sessions done, whatever their rating", () => {
    const config: StyleConfig = { style: "qualitative", kind: "vague", sessionsPerWeek: 3 };
    expect(text(config, days({ done: true, rating: 4 }, { done: false }, { done: true }))).toBe("2 of 3 sessions");
  });

  it("show a limit as slips so far, and the limit", () => {
    const config: StyleConfig = { style: "negative-frequency", per: "week", limit: 2 };
    expect(text(config, days({ count: 1 }, { count: 0 }))).toBe("1, limit 2");
    expect(text({ ...config, per: "quarter" }, days({ count: 1 }))).toBe("1 this week");
  });

  it("show only whether a 1–10 goal was rated, never the ratings", () => {
    expect(text({ style: "rating", cadence: "daily", target: 7 }, days({ rating: 9 }, { rating: 3 }))).toBe("rated 2 of 7 days");
    expect(text({ style: "rating", cadence: "weekly", target: 7 }, days())).toBe("not rated yet this week");
    expect(text({ style: "rating", cadence: "weekly", target: 7 }, days(undefined, { rating: 6 }))).toBe("rated this week");
  });

  it("never print a percentage", () => {
    const config: StyleConfig = { style: "frequency", per: "week", times: 4 };
    expect(text(config, days({ count: 2 }))).not.toMatch(/%/);
  });
});
