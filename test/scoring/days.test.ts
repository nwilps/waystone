import { describe, expect, it } from "vitest";
import {
  monthSpanOf,
  quarterOf,
  quarterSpan,
  spanLength,
  thursdayOf,
  weekday,
  yearSpan,
} from "../../src/scoring/days.ts";

describe("calendar weeks: a week belongs to the period holding its Thursday (ADR-0007)", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekday("2027-01-04")).toBe(0);
    expect(weekday("2027-01-10")).toBe(6);
    expect(thursdayOf("2027-01-01")).toBe("2026-12-31");
  });

  it("puts Jan 1–3, 2027 in the last quarter of 2026, whose Thursday is Dec 31", () => {
    expect(quarterOf("2027-01-01")).toEqual({ year: 2026, quarter: 4 });
    expect(quarterOf("2027-01-04")).toEqual({ year: 2027, quarter: 1 });
    expect(quarterSpan(2026, 4)).toEqual({ start: "2026-09-28", end: "2027-01-03" });
  });

  it("gives Q1 2027 twelve whole weeks and Q2 2027 thirteen", () => {
    const q1 = quarterSpan(2027, 1);
    expect(q1).toEqual({ start: "2027-01-04", end: "2027-03-28" });
    expect(spanLength(q1)).toBe(12 * 7);
    const q2 = quarterSpan(2027, 2);
    expect(q2).toEqual({ start: "2027-03-29", end: "2027-06-27" });
    expect(spanLength(q2)).toBe(13 * 7);
  });

  it("splits no week between years", () => {
    expect(yearSpan(2026)).toEqual({ start: "2025-12-29", end: "2027-01-03" });
    expect(yearSpan(2027)).toEqual({ start: "2027-01-04", end: "2028-01-02" });
  });

  it("makes a month 4 or 5 whole weeks", () => {
    expect(monthSpanOf("2027-04-01")).toEqual({ start: "2027-03-29", end: "2027-05-02" });
    expect(monthSpanOf("2027-03-31")).toEqual({ start: "2027-03-29", end: "2027-05-02" });
    expect(spanLength(monthSpanOf("2027-05-10"))).toBe(28);
  });
});
