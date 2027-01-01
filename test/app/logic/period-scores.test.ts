import { describe, expect, it } from "vitest";
import type { Category, CheckIn, Goal, Task, TaskVersion } from "../../../app/src/data/types.ts";
import { asOf, isWatched, loggedBy, revealedAt, reviewedAreas, trackedScores } from "../../../app/src/logic/period-scores.ts";
import { isTasksArea, ownAreas, TASKS_AREA_ID, withTasksAreaIfUsed } from "../../../app/src/logic/tasks-area.ts";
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

describe("the Tasks area at a meeting (ADR-0038)", () => {
  const tasksArea: Category = {
    id: TASKS_AREA_ID,
    createdAt: "1900-01-01T00:00:00.000Z",
    versions: [{ id: "tasks", effectiveOn: "1900-01-01", retired: false, recordedAt: "1900-01-01T00:00:00.000Z", name: "Tasks", level: "Light", tasksPriority: "Medium" }],
  };
  const span = { start: "2027-01-04", end: "2027-03-24" };
  const generic = (id: string, over: Partial<TaskVersion> = {}) => task(id, [version({ id: `${id}v`, categoryId: TASKS_AREA_ID, ...over })]);
  const scored = (tasks: readonly Task[]) => trackedScores({ span, categories: [area, tasksArea], goals: [], tasks, checkIns: [], quarters: ["2027-Q1"] });

  it("is never given a felt score: the areas reviewed leave it out", () => {
    expect(reviewedAreas([area, tasksArea], [], span).map((a) => a.id)).toEqual(["c1"]);
  });

  it("is left out entirely with no generic task in the period", () => {
    expect(scored([done]).areas.map((a) => a.id)).toEqual(["c1"]);
    expect(scored([done, generic("g1", { quarter: "2027-Q2" })]).areas.map((a) => a.id)).toEqual(["c1"]);
    expect(scored([done, generic("g1", { status: "dropped", reason: "Not needed" })]).areas.map((a) => a.id)).toEqual(["c1"]);
  });

  it("scores from its tasks alone, last, with no felt score, and counts Light in the overall", () => {
    // Home's tasks line is 100 (done on time); the generic one is open, 0.
    const result = scored([done, generic("g1")]);
    expect(result.areas.map((a) => [a.id, a.tracked, a.tasks, a.feltless ?? false])).toEqual([
      ["c1", 100, 100, false],
      [TASKS_AREA_ID, 0, 0, true],
    ]);
    expect(isWatched(result.areas[1]!)).toBe(false);
    // Core 3 and Light 1: (100 × 3 + 0 × 1) / 4.
    expect(result.overall).toBe(75);
  });
});

describe("your areas and the Tasks area (ADR-0038)", () => {
  const tasksArea = { id: TASKS_AREA_ID };
  it("lists your areas without it, and adds it last only when a task is in it", () => {
    expect(ownAreas([tasksArea, area]).map((c) => c.id)).toEqual(["c1"]);
    expect(withTasksAreaIfUsed([tasksArea, area], [done]).map((c) => c.id)).toEqual(["c1"]);
    expect(withTasksAreaIfUsed([tasksArea, area], [done, task("g", [version({ categoryId: TASKS_AREA_ID })])]).map((c) => c.id)).toEqual(["c1", TASKS_AREA_ID]);
    expect(isTasksArea(TASKS_AREA_ID)).toBe(true);
    expect(isTasksArea("c1")).toBe(false);
  });
});

describe("the first quarter's scores start with the first meeting's plan (ADR-0039)", () => {
  const span = quarterSpan(2027, 1);
  const goal: Goal = {
    id: "g1", createdAt: "2026-12-31T10:00:00.000Z",
    versions: [{ id: "gv1", effectiveOn: "2027-01-01", retired: false, recordedAt: "2026-12-31T10:00:00.000Z", categoryId: "c1", name: "Walk", priority: "Medium", elevated: false, style: "frequency", config: { style: "frequency", per: "week", times: 7 } }],
  };
  const walked = (day: string, count: number): CheckIn => ({ id: day, goalId: "g1", day, value: { count }, loggedAt: `${day}T20:00:00.000Z` });
  const scored = (checkIns: readonly CheckIn[], tasks: readonly Task[] = []) => trackedScores({ span, categories: [area], goals: [goal], tasks, checkIns, quarters: ["2027-Q1"] });

  it("leave out January 1st to 3rd, 2027, the end of a week of Q4 2026", () => {
    const week = ["2027-01-04", "2027-01-05", "2027-01-06"].map((day) => walked(day, 1));
    const before = ["2027-01-01", "2027-01-02", "2027-01-03"].map((day) => walked(day, 0));
    expect(scored([...before, ...week]).areas[0]!.goals[0]!.tracked).toBe(100);
    expect(scored([...before, ...week])).toEqual(scored(week));
    expect(scored(before).overall).toBeNull();
  });

  it("count the first meeting's task once it is in the first quarter, even done before the quarter's first Monday", () => {
    const filed = version({ id: "d1", quarter: "2026-Q4", status: "done", doneOn: "2027-01-02", recordedAt: "2027-01-02T10:00:00.000Z" });
    expect(scored([], [task("t4", [filed])]).areas[0]!.tasks).toBeNull();
    expect(scored([], [task("t4", [filed, { ...filed, id: "d2", quarter: "2027-Q1", recordedAt: "2027-01-02T12:00:00.000Z" }])]).areas[0]!.tasks).toBe(100);
  });
});
