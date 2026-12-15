import { describe, expect, it } from "vitest";
import type { CheckIn, Goal, GoalVersion, Signal, SignalRating } from "../../../app/src/data/types.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import { dayState, gridSpan, logged, monthGrid, monthsSpan, quarterKey, quarterMonths, shiftMonth } from "../../../app/src/logic/calendar.ts";

/** Invented example data. */
const T = "2027-01-01T00:00:00.000Z";
const version = (config: StyleConfig, effectiveOn: string, extra: Partial<GoalVersion> = {}): GoalVersion => ({
  id: `v-${effectiveOn}-${config.style}`, effectiveOn, retired: false, recordedAt: T,
  categoryId: "health", name: "A goal", priority: "Medium", elevated: false, style: config.style, config, ...extra,
});
const workouts: Goal = { id: "workouts", createdAt: T, versions: [version({ style: "frequency", per: "week", times: 4 }, "2027-01-01")] };
const mood: Goal = { id: "mood", createdAt: T, versions: [version({ style: "rating", cadence: "weekly", target: 7 }, "2027-01-01")] };
const energy: Signal = { id: "energy", createdAt: T, versions: [{ id: "s", effectiveOn: "2027-01-01", retired: false, recordedAt: T, name: "Energy" }] };
const check = (goalId: string, day: string, value: CheckIn["value"]): CheckIn => ({ id: `${goalId}${day}`, goalId, day, value, loggedAt: T });
const rate = (day: string, rating: number | null): SignalRating => ({ id: day, signalId: "energy", day, rating, loggedAt: T });

describe("the check-in calendar's days (ADR-0015)", () => {
  const today = "2027-01-08";

  it("are full when every goal and Signal has an entry, partial with some, empty with none", () => {
    const log = logged([check("workouts", "2027-01-05", { count: 0 }), check("workouts", "2027-01-06", { count: 1 })], [rate("2027-01-06", 6)]);
    expect(dayState("2027-01-06", today, [workouts], [energy], log)).toBe("full");
    expect(dayState("2027-01-05", today, [workouts], [energy], log)).toBe("partial");
    expect(dayState("2027-01-07", today, [workouts], [energy], log)).toBe("empty");
  });

  it("count a cleared entry as not logged", () => {
    const log = logged([check("workouts", "2027-01-05", null)], [rate("2027-01-05", null)]);
    expect(dayState("2027-01-05", today, [workouts], [energy], log)).toBe("empty");
  });

  it("count a weekly rating on every day of its week", () => {
    const log = logged([check("mood", "2027-01-05", { rating: 6 })], []);
    expect(dayState("2027-01-08", today, [mood], [], log)).toBe("full");
    expect(dayState("2027-01-03", today, [mood], [], log)).toBe("empty");
  });

  it("count a monthly rating on every day of its month (ADR-0028)", () => {
    // January 2027 by the Thursday rule: Mon Jan 4 to Sun Jan 31.
    const monthly: Goal = { id: "mood", createdAt: T, versions: [version({ style: "rating", cadence: "monthly", target: 7 }, "2027-01-01")] };
    const log = logged([check("mood", "2027-01-05", { rating: 6 })], []);
    expect(dayState("2027-01-29", "2027-01-30", [monthly], [], log)).toBe("full");
    expect(dayState("2027-01-03", "2027-01-30", [monthly], [], log)).toBe("empty");
  });

  it("have nothing to log before the goals start or after they retire, and are future after today", () => {
    const retired: Goal = {
      ...workouts,
      versions: [...workouts.versions, version({ style: "frequency", per: "week", times: 4 }, "2027-01-07", { id: "r", retired: true, reason: "Swapped" })],
    };
    const log = logged([], []);
    expect(dayState("2026-12-31", today, [workouts], [], log)).toBe("nothing-to-log");
    expect(dayState("2027-01-07", today, [retired], [], log)).toBe("nothing-to-log");
    expect(dayState("2027-01-09", today, [workouts], [], log)).toBe("future");
  });
});

describe("the calendar's month grid", () => {
  it("runs Monday to Sunday, blank outside the month", () => {
    const grid = monthGrid(2027, 2);
    expect(grid[0]).toEqual(["2027-02-01", "2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-06", "2027-02-07"]);
    expect(grid).toHaveLength(4);
    const march = monthGrid(2027, 3);
    expect(march.at(-1)).toEqual(["2027-03-29", "2027-03-30", "2027-03-31", null, null, null, null]);
    expect(gridSpan(2027, 3)).toEqual({ start: "2027-03-01", end: "2027-04-04" });
  });

  it("steps across years", () => {
    expect(shiftMonth(2027, 1, -1)).toEqual([2026, 12]);
    expect(shiftMonth(2026, 12, 1)).toEqual([2027, 1]);
  });
});

describe("the dashboard's quarter of months", () => {
  it("is the three months of the quarter holding the day, top to bottom", () => {
    expect(quarterMonths("2026-12-30")).toEqual([[2026, 10], [2026, 11], [2026, 12]]);
    expect(quarterMonths("2027-01-01")).toEqual([[2027, 1], [2027, 2], [2027, 3]]);
    expect(quarterMonths("2027-06-30")).toEqual([[2027, 4], [2027, 5], [2027, 6]]);
  });

  it("moves a quarter at a time, across years", () => {
    expect(quarterMonths("2026-12-30", 1)).toEqual([[2027, 1], [2027, 2], [2027, 3]]);
    expect(quarterMonths("2027-02-10", -1)).toEqual([[2026, 10], [2026, 11], [2026, 12]]);
    expect(quarterMonths("2027-02-10", -5)).toEqual([[2025, 10], [2025, 11], [2025, 12]]);
  });

  it("names its quarter, and loads from the first month's first Monday to the last month's last Sunday", () => {
    expect(quarterKey(2026, 10)).toBe("2026-Q4");
    expect(quarterKey(2027, 3)).toBe("2027-Q1");
    const months = quarterMonths("2026-11-15");
    expect(monthsSpan(months)).toEqual({ start: gridSpan(2026, 10).start, end: gridSpan(2026, 12).end });
    expect(monthsSpan(months)).toEqual({ start: "2026-09-28", end: "2027-01-03" });
  });
});
