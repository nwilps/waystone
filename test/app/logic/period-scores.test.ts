import { describe, expect, it } from "vitest";
import type { Category, Task, TaskVersion } from "../../../app/src/data/types.ts";
import { asOf, loggedBy, revealedAt, trackedScores } from "../../../app/src/logic/period-scores.ts";
import { quarterSpan } from "../../../src/scoring/days.ts";

// Invented example data only.
const area: Category = {
  id: "c1",
  createdAt: "2026-12-31T10:00:00.000Z",
  versions: [{ id: "cv1", effectiveOn: "2026-12-31", retired: false, recordedAt: "2026-12-31T10:00:00.000Z", name: "Home", level: "Core", tasksPriority: "Medium" }],
};
const version = (over: Partial<TaskVersion>): TaskVersion => ({
  id: "v", title: "Paint the hall", categoryId: "c1", priority: "Medium", quarter: "2027-Q1", dueOn: null,
  status: "open", doneOn: null, reason: null, meetingId: null, recordedAt: "2027-01-05T10:00:00.000Z", ...over,
});
const task = (id: string, versions: TaskVersion[]): Task => ({ id, addedOn: "2027-01-05", plannedAt: null, createdAt: versions[0]!.recordedAt, versions });

const REVEAL = "2027-03-24T10:30:00.000Z";
const AFTER = "2027-03-24T10:45:00.000Z";
const done = task("t1", [version({ id: "a1", title: "Fix the gate" }), version({ id: "a2", title: "Fix the gate", status: "done", doneOn: "2027-02-01", recordedAt: "2027-02-01T18:00:00.000Z" })]);
// Open at the reveal; later in the same meeting carried into Q2, or dropped.
const carried = task("t2", [version({ id: "b1" }), version({ id: "b2", quarter: "2027-Q2", reason: "Waiting on paint", meetingId: "m1", recordedAt: AFTER })]);
const dropped = task("t3", [version({ id: "c1" }), version({ id: "c2", status: "dropped", reason: "Not needed", meetingId: "m1", recordedAt: AFTER })]);

const score = (tasks: readonly Task[]) =>
  trackedScores({ span: { start: "2027-01-04", end: "2027-03-24" }, categories: [area], goals: [], tasks, checkIns: [], quarters: ["2027-Q1"] });

describe("a meeting's scores are taken once, at the reveal", () => {
  it("finds when the reveal was first shown", () => {
    expect(revealedAt([{ step: "felt-goals", reachedAt: "2027-03-24T10:20:00.000Z" }])).toBeNull();
    expect(revealedAt([
      { step: "reveal", reachedAt: REVEAL },
      { step: "memories", reachedAt: AFTER },
      { step: "reveal", reachedAt: "2027-03-24T11:00:00.000Z" },
    ])).toBe(REVEAL);
  });

  it("scores carried and dropped tasks in the report as they counted at the reveal", () => {
    expect(quarterSpan(2027, 1).start).toBe("2027-01-04");
    const atReveal = score([done, task("t2", [carried.versions[0]!]), task("t3", [dropped.versions[0]!])]);
    // One done, two still open (0 each): the area's tasks line is a third.
    expect(atReveal.areas[0]!.tasks).toBeCloseTo(100 / 3, 5);
    // Later, the newest versions would leave both out and show 100. Taken as
    // they stood at the reveal, the report agrees with the reveal.
    const naive = score([done, carried, dropped]);
    expect(naive.areas[0]!.tasks).toBe(100);
    const report = score(asOf([done, carried, dropped], REVEAL));
    expect(report.areas[0]!.tasks).toBe(atReveal.areas[0]!.tasks);
    expect(report.areas[0]!.tracked).toBe(atReveal.areas[0]!.tracked);
    expect(report.overall).toBe(atReveal.overall);
    expect(report.overall).not.toBe(naive.overall);
  });

  it("leaves out what was added after the moment, and check-ins logged after it", () => {
    const later = task("t4", [version({ id: "d1", recordedAt: AFTER })]);
    expect(asOf([done, later], REVEAL).map((t) => t.id)).toEqual(["t1"]);
    expect(asOf([done], "2027-01-10T00:00:00.000Z")[0]!.versions).toHaveLength(1);
    const checkIns = [
      { id: "k1", goalId: "g", day: "2027-03-24", value: { count: 1 }, loggedAt: "2027-03-24T08:00:00.000Z" },
      { id: "k2", goalId: "g", day: "2027-03-23", value: { count: 1 }, loggedAt: AFTER },
    ];
    expect(loggedBy(checkIns, REVEAL).map((c) => c.id)).toEqual(["k1"]);
  });
});
