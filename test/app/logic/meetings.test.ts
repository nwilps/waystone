import { describe, expect, it } from "vitest";
import type { Meeting } from "../../../app/src/data/types.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import {
  meetingSlots,
  meetingStatus,
  meetingWords,
  meetingSteps,
  nextQuarter,
  planAhead,
  resumeMeeting,
  scoredUpTo,
  slotOf,
} from "../../../app/src/logic/meetings.ts";

const t = copyFrom("interface/meetings.txt");
const everyday = copyFrom("interface/everyday.txt");

const onboarding: Meeting = {
  id: "m0", kind: "yearly", periodStart: "2026-01-01", periodEnd: "2026-12-31",
  startedAt: "2026-12-30T09:00:00.000Z", finishedAt: "2026-12-31T11:00:00.000Z",
};
const held = (slot: { kind: Meeting["kind"]; periodStart: string }, finishedAt: string | null = "2027-03-24T10:00:00.000Z"): Meeting => ({
  id: `m-${slot.periodStart}`, kind: slot.kind, periodStart: slot.periodStart, periodEnd: "x", startedAt: "2027-03-24T09:00:00.000Z", finishedAt,
});

describe("meeting availability", () => {
  it("lists each year's meetings around Mar 24, Jun 23, Sep 23, Dec 24 and Dec 30–31", () => {
    const slots = meetingSlots(2027, 2027);
    expect(slots.map((s) => [s.label, s.date, s.opensOn, s.closesOn])).toEqual([
      ["Q1 2027", "2027-03-24", "2027-03-21", "2027-04-23"],
      ["Q2 2027", "2027-06-23", "2027-06-20", "2027-07-23"],
      ["Q3 2027", "2027-09-23", "2027-09-20", "2027-10-23"],
      // Closes the day before the yearly meeting opens.
      ["Q4 2027", "2027-12-24", "2027-12-21", "2027-12-26"],
      ["2027", "2027-12-30", "2027-12-27", "2028-01-29"],
    ]);
    const q1 = slots[0]!;
    expect([q1.periodStart, q1.periodEnd, q1.planQuarter, q1.planStart]).toEqual(["2027-01-04", "2027-03-28", "2027-Q2", "2027-03-29"]);
    expect(slots[4]!.reviewQuarters).toEqual(["2027-Q1", "2027-Q2", "2027-Q3", "2027-Q4"]);
    expect(nextQuarter("2027-Q4")).toBe("2028-Q1");
  });

  it("offers the meeting whose window holds today, and only once", () => {
    expect(meetingStatus("2027-03-20", [onboarding], false)).toMatchObject({ state: "upcoming", slot: { label: "Q1 2027" }, earlyAllowed: false });
    expect(meetingStatus("2027-03-21", [onboarding], false)).toMatchObject({ state: "due", slot: { label: "Q1 2027" } });
    expect(meetingStatus("2027-04-23", [onboarding], false)).toMatchObject({ state: "due", slot: { label: "Q1 2027" } });
    const q1 = meetingSlots(2027, 2027)[0]!;
    expect(meetingStatus("2027-04-24", [onboarding, held(q1)], true)).toMatchObject({ state: "upcoming", slot: { label: "Q2 2027" }, earlyAllowed: true });
    expect(meetingStatus("2027-03-25", [onboarding, held(q1)], false)).toMatchObject({ state: "upcoming", slot: { label: "Q2 2027" } });
    expect(meetingStatus("2027-03-25", [onboarding, held(q1, null)], false)).toMatchObject({ state: "resume", meeting: { id: "m-2027-01-04" } });
  });

  it("treats the onboarding as its year's yearly meeting and offers nothing from before it", () => {
    expect(meetingStatus("2026-12-31", [onboarding], false)).toMatchObject({ state: "upcoming", slot: { label: "Q1 2027" } });
    const quarters = meetingSlots(2027, 2027).slice(0, 4).map((q) => held(q));
    expect(meetingStatus("2027-12-30", [onboarding, ...quarters], false)).toMatchObject({ state: "due", slot: { label: "2027", kind: "yearly" } });
    // Onboarded in February: last year's yearly meeting is not offered afterwards.
    const february = { ...onboarding, periodStart: "2026-02-10", startedAt: "2027-02-10T09:00:00.000Z", finishedAt: "2027-02-11T09:00:00.000Z" };
    expect(meetingStatus("2027-02-12", [february], false)).toMatchObject({ state: "upcoming", slot: { label: "Q1 2027" } });
  });

  it("never offers a meeting for a quarter before the first meeting's plan (ADR-0039)", () => {
    // Held early in December: Q4 2026 opens afterwards, but the plan starts with Q1 2027.
    const december = { ...onboarding, startedAt: "2026-12-10T09:00:00.000Z", finishedAt: "2026-12-10T11:00:00.000Z" };
    for (const day of ["2026-12-10", "2026-12-24", "2026-12-28", "2027-01-02"]) {
      expect(meetingStatus(day, [december], false)).toMatchObject({ state: "upcoming", slot: { label: "Q1 2027" } });
    }
    // The clock since set back a year: the next one offered is still the plan's own.
    expect(meetingStatus("2025-12-12", [december], false)).toMatchObject({ state: "upcoming", slot: { label: "Q1 2027" } });
    // Held in September: Q3 has begun and is the plan's first quarter, so its meeting comes as before.
    const september = { ...onboarding, periodStart: "2026-09-10", periodEnd: "2027-09-09", startedAt: "2027-09-10T09:00:00.000Z", finishedAt: "2027-09-10T11:00:00.000Z" };
    expect(meetingStatus("2027-09-23", [september], false)).toMatchObject({ state: "due", slot: { label: "Q3 2027" } });
  });

  it("keeps offering a meeting whose days passed until it is held or skipped (ADR-0019)", () => {
    const [q1, q2, , q4] = meetingSlots(2027, 2027);
    // The day after Q1's window closes, it is still there, waiting.
    expect(meetingStatus("2027-04-24", [onboarding], false)).toMatchObject({ state: "missed", slot: { label: "Q1 2027" } });
    expect(meetingWords(meetingStatus("2027-04-24", [onboarding], false), "2027-04-24")).toBe(t("common.status-missed", { label: "Q1 2027" }));
    // Months later, and ahead of the meeting due now.
    expect(meetingStatus("2027-06-23", [onboarding], false)).toMatchObject({ state: "missed", slot: { label: "Q1 2027" } });
    // Skipped with a reason, the next one missed comes up; held, it goes too.
    const skip = { kind: "quarterly" as const, periodStart: q1!.periodStart };
    expect(meetingStatus("2027-08-01", [onboarding], false, [skip])).toMatchObject({ state: "missed", slot: { label: "Q2 2027" } });
    expect(meetingStatus("2027-08-01", [onboarding, held(q2!)], false, [skip])).toMatchObject({ state: "upcoming", slot: { label: "Q3 2027" } });
    // Q4 closes when the yearly meeting opens: missed, it is offered first.
    const q123 = meetingSlots(2027, 2027).slice(0, 3).map((q) => held(q));
    expect(meetingStatus("2027-12-28", [onboarding, ...q123], false)).toMatchObject({ state: "missed", slot: { label: "Q4 2027" } });
    expect(meetingStatus("2027-12-28", [onboarding, ...q123, held(q4!)], false)).toMatchObject({ state: "due", slot: { label: "2027" } });
    // More than a year away: still there.
    expect(meetingStatus("2029-01-15", [onboarding], false)).toMatchObject({ state: "missed", slot: { label: "Q1 2027" } });
  });

  it("finds a started meeting's slot, and scores only up to the meeting day", () => {
    const slot = slotOf({ kind: "quarterly", periodStart: "2027-03-29" })!;
    expect(slot.label).toBe("Q2 2027");
    expect(scoredUpTo(slot, "2027-06-23")).toEqual({ start: "2027-03-29", end: "2027-06-23" });
    expect(scoredUpTo(slot, "2027-07-20")).toEqual({ start: "2027-03-29", end: slot.scored.end });
    // Started early, before its quarter began: nothing to score yet.
    expect(scoredUpTo(slot, "2027-03-20")).toBeNull();
  });
});

describe("the dashboard's meeting line", () => {
  it("counts down to the next meeting, or says one is ready or waiting", () => {
    expect(meetingWords(meetingStatus("2026-12-31", [onboarding], false), "2026-12-31")).toBe(
      everyday("countdown.days", { what: everyday("countdown.quarterly"), days: 83, when: "March 24th" }),
    );
    const quarters = meetingSlots(2027, 2027).slice(0, 4).map((q) => held(q));
    expect(meetingWords(meetingStatus("2027-12-29", [onboarding, ...quarters], false), "2027-12-29")).toBe(t("common.status-due", { label: "2027" }));
    expect(meetingWords(meetingStatus("2027-12-26", [onboarding, ...quarters], false), "2027-12-26")).toBe(
      everyday("countdown.days", { what: everyday("countdown.yearly"), days: 4, when: "December 30th–31st" }),
    );
    expect(meetingWords(meetingStatus("2027-03-25", [onboarding, held(meetingSlots(2027, 2027)[0]!, null)], false), "2027-03-25")).toBe(t("common.status-resume"));
  });
});

describe("meeting steps", () => {
  it("open with the questionnaire and its memory prompts, then felt scores, a calm commit, then the reveal (ADR-0023, ADR-0024)", () => {
    expect(meetingSteps("quarterly", 2, [1])).toEqual([
      "opening", "question:0", "question:1", "memory:1", "felt-overall", "felt-categories", "felt-goals", "commit", "reveal",
      "tasks", "targets", "changes", "focus", "close",
    ]);
    const yearly = meetingSteps("yearly", 1);
    expect(yearly.slice(0, 7)).toEqual(["opening", "question:0", "felt-overall", "felt-categories", "felt-goals", "commit", "reveal"]);
    expect(yearly.slice(7)).toEqual(["send-off", "day-two", "tasks", "changes", "vision", "ten-year", "five-year", "stones-near", "stones-far", "focus", "close"]);
  });

  it("ask whether rated goals' targets still fit at a quarterly meeting, only when there are some (ADR-0028)", () => {
    expect(meetingSteps("quarterly", 0, [], false)).toEqual(["opening", "felt-overall", "felt-categories", "felt-goals", "commit", "reveal", "tasks", "changes", "focus", "close"]);
    expect(meetingSteps("yearly", 0)).not.toContain("targets");
    const at = (step: string) => ({ step, reachedAt: "2027-03-24T09:00:00.000Z" });
    // Left on the targets step, and no goal is rated 1 to 10 now: the changes carry on.
    expect(resumeMeeting(meetingSteps("quarterly", 0, [], false), [at("targets")])).toBe("changes");
    expect(resumeMeeting(meetingSteps("quarterly", 0), [at("targets")])).toBe("targets");
  });

  it("resume at the exact step, or the last question that still exists", () => {
    const steps = meetingSteps("quarterly", 3, [0]);
    const at = (step: string) => ({ step, reachedAt: "2027-03-24T09:00:00.000Z" });
    expect(resumeMeeting(steps, [])).toBe("opening");
    expect(resumeMeeting(steps, [at("opening"), at("question:1")])).toBe("question:1");
    expect(resumeMeeting(steps, [at("memory:0")])).toBe("memory:0");
    expect(resumeMeeting(steps, [at("question:7")])).toBe("question:2");
    expect(resumeMeeting(steps, [at("memory:5")])).toBe("question:2");
    expect(resumeMeeting(steps, [at("felt-categories:2")])).toBe("felt-categories");
    expect(resumeMeeting(steps, [at("something-old")])).toBe("opening");
  });

  it("carry on from a step of before the redesign at its new place", () => {
    const at = (step: string) => ({ step, reachedAt: "2027-03-24T09:00:00.000Z" });
    // Memories came after the reveal; the step after the reveal carries on.
    expect(resumeMeeting(meetingSteps("quarterly", 2), [at("memories")])).toBe("tasks");
    expect(resumeMeeting(meetingSteps("yearly", 2), [at("memories")])).toBe("send-off");
    expect(resumeMeeting(meetingSteps("yearly", 2), [at("stepping-stones")])).toBe("stones-near");
  });
});

describe("a plan made at a meeting, before it begins", () => {
  it("is the first plan between the first meeting and January 1st, and nothing once it has begun", () => {
    expect(planAhead([onboarding], "2026-12-31")).toEqual({ start: "2027-01-01", first: true });
    expect(planAhead([onboarding], "2027-01-01")).toBeNull();
    // Not yet finished: no plan to wait for.
    expect(planAhead([{ ...onboarding, finishedAt: null }], "2026-12-31")).toBeNull();
  });

  it("waits behind the plan still running when the quarter's meeting is held early", () => {
    // Quarters run in whole weeks (ADR-0007): Q2 2027 begins on Monday, March 29th.
    const q1 = held({ kind: "quarterly", periodStart: "2027-01-04" }, "2027-03-22T10:00:00.000Z");
    expect(planAhead([onboarding, q1], "2027-03-22")).toEqual({ start: "2027-03-29", first: false });
    expect(planAhead([onboarding, q1], "2027-03-29")).toBeNull();
  });

  it("counts a first meeting held outside December as begun the day it was held", () => {
    const february = { ...onboarding, periodStart: "2026-02-10", finishedAt: "2027-02-11T09:00:00.000Z" };
    expect(planAhead([february], "2027-02-11")).toBeNull();
    const q1 = held({ kind: "quarterly", periodStart: "2027-01-04" }, "2027-03-22T10:00:00.000Z");
    expect(planAhead([february, q1], "2027-03-22")).toEqual({ start: "2027-03-29", first: false });
  });
});
