import { describe, expect, it } from "vitest";
import { describeCountdown, nextMeeting } from "../../../app/src/logic/countdown.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";

const t = copyFrom("interface/everyday.txt");

describe("the countdown to the next meeting (ADR-0015)", () => {
  it("counts down to the next quarterly", () => {
    expect(nextMeeting("2027-01-04")).toEqual({ kind: "quarterly", start: "2027-03-24", end: "2027-03-24", daysUntil: 79 });
    expect(nextMeeting("2027-03-25").start).toBe("2027-06-23");
    expect(nextMeeting("2027-09-24").start).toBe("2027-12-24");
  });

  it("covers both days of the yearly, then rolls into next year", () => {
    expect(nextMeeting("2027-12-25")).toMatchObject({ kind: "yearly", start: "2027-12-30", daysUntil: 5 });
    expect(nextMeeting("2027-12-31")).toMatchObject({ kind: "yearly", daysUntil: 0 });
    expect(nextMeeting("2028-01-01")).toMatchObject({ kind: "quarterly", start: "2028-03-24" });
  });

  it("reads as a sentence", () => {
    const quarterly = t("countdown.quarterly");
    expect(describeCountdown(nextMeeting("2027-03-24"))).toBe(t("countdown.today", { what: quarterly }));
    expect(describeCountdown(nextMeeting("2027-03-23"))).toBe(t("countdown.tomorrow", { what: quarterly, when: t("countdown.one-day", { day: 24, month: t("countdown.march") }) }));
    expect(describeCountdown(nextMeeting("2027-06-13"))).toBe(t("countdown.days", { what: quarterly, days: 10, when: t("countdown.one-day", { day: 23, month: t("countdown.june") }) }));
    expect(describeCountdown(nextMeeting("2027-12-28"))).toBe(t("countdown.days", { what: t("countdown.yearly"), days: 2, when: t("countdown.day-range", { first: 30, last: 31, month: t("countdown.december") }) }));
  });
});
