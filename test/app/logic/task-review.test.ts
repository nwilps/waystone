import { describe, expect, it } from "vitest";
import type { Task, TaskVersion } from "../../../app/src/data/types.ts";
import { allDecided, carryForward, dropTask, tasksToReview } from "../../../app/src/logic/task-review.ts";

const version = (over: Partial<TaskVersion>): TaskVersion => ({
  id: "v", title: "Book the dentist", categoryId: "health", priority: "High", quarter: "2027-Q1", dueOn: null,
  status: "open", doneOn: null, reason: null, meetingId: null, recordedAt: "2027-01-05T09:00:00.000Z", ...over,
});
const task = (id: string, ...versions: Partial<TaskVersion>[]): Task => ({
  id, addedOn: "2027-01-05", plannedAt: null, createdAt: "2027-01-05T09:00:00.000Z", versions: versions.map((v, i) => version({ id: `${id}${i}`, ...v })),
});

describe("reviewing tasks at a meeting", () => {
  const tasks = [
    task("open", {}),
    task("old", { quarter: "2026-Q4" }),
    task("done", { status: "done", doneOn: "2027-02-01" }),
    task("later", { quarter: "2027-Q2" }),
    task("dropped", { status: "dropped", reason: "No longer needed" }),
  ];

  it("lists the open tasks of the reviewed quarters and earlier", () => {
    const review = tasksToReview(tasks, ["2027-Q1"], "m1");
    expect(review.map((r) => r.task.id)).toEqual(["open", "old"]);
    expect(allDecided(review)).toBe(false);
  });

  it("carries a task forward with a reason, letting a past due date go", () => {
    const t = task("t", { dueOn: "2027-03-01" });
    const carried = carryForward(t, t.versions[0]!, "2027-Q2", "2027-04-05", " Ran out of time ", "m1");
    expect(carried).toMatchObject({ taskId: "t", quarter: "2027-Q2", dueOn: null, status: "open", reason: "Ran out of time", meetingId: "m1" });
    const future = task("f", { dueOn: "2027-05-01" });
    expect(carryForward(future, future.versions[0]!, "2027-Q2", "2027-04-05", "Still on", "m1").dueOn).toBe("2027-05-01");
  });

  it("drops a task with a reason, and shows each decision made at the meeting", () => {
    const dropped = dropTask(tasks[0]!, tasks[0]!.versions[0]!, "Not worth it", "m1");
    expect(dropped).toMatchObject({ status: "dropped", reason: "Not worth it", quarter: "2027-Q1" });
    const after = [
      task("open", {}, { status: "dropped", reason: "Not worth it", meetingId: "m1", recordedAt: "2027-03-24T10:00:00.000Z" }),
      task("old", { quarter: "2026-Q4" }, { quarter: "2027-Q2", reason: "Next quarter", meetingId: "m1", recordedAt: "2027-03-24T10:01:00.000Z" }),
    ];
    const review = tasksToReview(after, ["2027-Q1"], "m1");
    expect(review.map((r) => [r.task.id, r.decision])).toEqual([["open", "dropped"], ["old", "carried"]]);
    expect(allDecided(review)).toBe(true);
    // Another meeting's decisions don't count for this one.
    expect(tasksToReview(after, ["2027-Q2"], "m2").map((r) => [r.task.id, r.decision])).toEqual([["old", null]]);
  });
});
