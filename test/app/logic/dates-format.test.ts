import { describe, expect, it } from "vitest";
import { dayMonth, dayMonthRange, longDate, longDateParts, monthName, nearDate, ordinal } from "../../../app/src/logic/dates-format.ts";

// The calendar's own names and endings, not the wording editor's (ADR-0027).
describe("ordinals", () => {
  it("end st, nd, rd and th, with 11th to 13th as teens", () => {
    const cases: [number, string][] = [
      [1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [10, "10th"],
      [11, "11th"], [12, "12th"], [13, "13th"], [14, "14th"],
      [21, "21st"], [22, "22nd"], [23, "23rd"], [24, "24th"], [30, "30th"], [31, "31st"],
      [111, "111th"], [101, "101st"],
    ];
    for (const [n, word] of cases) expect(ordinal(n), String(n)).toBe(word);
  });
});

describe("dates as the interface writes them", () => {
  it("in full: the weekday and a comma, the ordinal day, no comma before the year", () => {
    expect(longDate("2026-12-13")).toBe("Sunday, December 13th 2026");
    expect(longDate("2027-01-04")).toBe("Monday, January 4th 2027");
    expect(longDate("2027-03-21")).toBe("Sunday, March 21st 2027");
    expect(longDate("2028-02-29")).toBe("Tuesday, February 29th 2028");
  });

  it("in full, in two parts so the year can be drawn dimmer", () => {
    expect(longDateParts("2026-12-13")).toEqual({ lead: "Sunday, December 13th", year: "2026" });
  });

  it("without the year", () => {
    expect(dayMonth("2026-12-24")).toBe("December 24th");
    expect(dayMonth("2027-06-22")).toBe("June 22nd");
    expect(dayMonth("2027-09-12")).toBe("September 12th");
  });

  it("as a span of days", () => {
    expect(dayMonthRange("2026-12-24", "2026-12-24")).toBe("December 24th");
    expect(dayMonthRange("2026-12-30", "2026-12-31")).toBe("December 30th–31st");
    expect(dayMonthRange("2027-01-31", "2027-02-01")).toBe("January 31st–February 1st");
  });

  it("near today: the year only when it isn't this one", () => {
    expect(nearDate("2026-12-23", "2026-12-13")).toBe("December 23rd");
    expect(nearDate("2027-01-02", "2026-12-13")).toBe("January 2nd 2027");
  });

  it("names the months", () => {
    expect(monthName(1)).toBe("January");
    expect(monthName(12)).toBe("December");
  });
});
