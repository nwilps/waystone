import { describe, expect, it } from "vitest";
import { describeCountdown, nextMeeting } from "../../../app/src/logic/countdown.ts";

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
    expect(describeCountdown(nextMeeting("2027-03-24"))).toBe("Quarterly meeting today.");
    expect(describeCountdown(nextMeeting("2027-03-23"))).toBe("Quarterly meeting tomorrow, 24 March.");
    expect(describeCountdown(nextMeeting("2027-06-13"))).toBe("Quarterly meeting in 10 days, on 23 June.");
    expect(describeCountdown(nextMeeting("2027-12-28"))).toBe("Yearly meeting in 2 days, on 30–31 December.");
  });
});
