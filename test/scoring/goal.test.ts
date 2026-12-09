import { describe, expect, it } from "vitest";
import { resolveCheckIns } from "../../src/scoring/check-ins.ts";
import { addDays } from "../../src/scoring/days.ts";
import { scoreGoal } from "../../src/scoring/goal.ts";
import { stretches, versionOn } from "../../src/scoring/history.ts";
import type { FrequencyConfig, RatingConfig } from "../../src/scoring/types.ts";
import { checkIns, counts, goal, Q2, version, week } from "./support.ts";

const fourAWeek: FrequencyConfig = { style: "frequency", per: "week", times: 4 };
const rated: RatingConfig = { style: "rating", cadence: "daily", target: 8 };

describe("check-ins: the newest for each day wins (ADR-0003)", () => {
  it("lets a correction replace the day's value, and keeps the other days", () => {
    const values = resolveCheckIns([
      { id: "a", day: "2027-04-01", value: { count: 0 }, loggedAt: "2027-04-01T20:00:00.000Z" },
      { id: "b", day: "2027-04-01", value: { count: 1 }, loggedAt: "2027-04-02T08:00:00.000Z" },
      { id: "c", day: "2027-04-02", value: { count: 1 }, loggedAt: "2027-04-02T20:00:00.000Z" },
    ]);
    expect(values.get("2027-04-01")).toEqual({ count: 1 });
    expect(values.get("2027-04-02")).toEqual({ count: 1 });
  });

  it("breaks a tie in logged time by ID, as the database view does", () => {
    const at = "2027-04-01T20:00:00.000Z";
    const values = resolveCheckIns([
      { id: "b", day: "2027-04-01", value: { count: 1 }, loggedAt: at },
      { id: "a", day: "2027-04-01", value: { count: 0 }, loggedAt: at },
    ]);
    expect(values.get("2027-04-01")).toEqual({ count: 1 });
  });

  it("treats a cleared day as unknown", () => {
    const values = resolveCheckIns([
      { id: "a", day: "2027-04-01", value: { count: 1 }, loggedAt: "2027-04-01T20:00:00.000Z" },
      { id: "b", day: "2027-04-01", value: null, loggedAt: "2027-04-02T08:00:00.000Z" },
    ]);
    expect(values.has("2027-04-01")).toBe(false);
  });
});

describe("history: scores use the version in effect each day (ADR-0005)", () => {
  it("finds the version in effect, later records winning on the same day", () => {
    const v1 = version(fourAWeek, { id: "v1", effectiveOn: "2027-04-01" });
    const v2 = version(fourAWeek, { id: "v2", effectiveOn: "2027-05-01", recordedAt: "2027-05-01T08:00:00.000Z" });
    const v3 = version(fourAWeek, { id: "v3", effectiveOn: "2027-05-01", recordedAt: "2027-05-01T09:00:00.000Z" });
    expect(versionOn([v1, v2, v3], "2027-03-31")).toBeUndefined();
    expect(versionOn([v1, v2, v3], "2027-04-30")?.id).toBe("v1");
    expect(versionOn([v3, v2, v1], "2027-05-01")?.id).toBe("v3");
  });

  it("scores a mid-quarter style switch in two stretches", () => {
    const switchDay = addDays(Q2.start, 7 * 6);
    const versions = [
      version(fourAWeek),
      version(rated, { effectiveOn: switchDay, reason: "Counting felt hollow" }),
    ];
    const parts = stretches(versions, Q2);
    expect(parts.map((p) => [p.days[0], p.days.length, p.version.config.style])).toEqual([
      [Q2.start, 42, "frequency"],
      [switchDay, 49, "rating"],
    ]);

    // 6 weeks of 2 workouts (50), then 7 weeks rated 6 against 8 (75).
    const logged = [
      ...checkIns(Q2.start, counts(...Array.from({ length: 6 }, () => week(2)).flat())),
      ...checkIns(switchDay, Array.from({ length: 49 }, () => ({ rating: 6 }))),
    ];
    const result = scoreGoal(goal("g", versions, logged), Q2);
    expect(result.stretches.map((s) => s.score)).toEqual([50, 75]);
    expect(result.score).toBeCloseTo((50 * 42 + 75 * 49) / 91, 10);
  });

  it("splits a stretch when the target changes, but not when only the priority does", () => {
    const versions = [
      version(fourAWeek),
      version(fourAWeek, { effectiveOn: addDays(Q2.start, 14), priority: "High" }),
      version({ ...fourAWeek, times: 3 }, { effectiveOn: addDays(Q2.start, 28), reason: "New job" }),
    ];
    expect(stretches(versions, Q2).map((p) => p.days.length)).toEqual([28, 63]);
  });

  it("scores a retired goal only for the days it was active", () => {
    const versions = [
      version(fourAWeek),
      version(fourAWeek, { effectiveOn: addDays(Q2.start, 7), retired: true, reason: "Injury" }),
    ];
    const result = scoreGoal(goal("g", versions, checkIns(Q2.start, counts(...week(4)))), Q2);
    expect(result.score).toBe(100);
    expect(result.missingDays).toEqual([]);
  });

  it("leaves missing days out of the score and flags them for backfilling", () => {
    const result = scoreGoal(goal("g", [version(fourAWeek)], checkIns(Q2.start, counts(...week(4)))), Q2);
    expect(result.score).toBe(100);
    expect(result.missingDays).toHaveLength(84);
  });

  it("has no score when nothing was logged", () => {
    expect(scoreGoal(goal("g", [version(fourAWeek)], []), Q2).score).toBeNull();
  });
});
