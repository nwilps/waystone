/**
 * Reviewing tasks at a meeting (ADR-0011): each unfinished task is carried
 * forward into the next quarter or dropped, with a reason (ADR-0005). Pure:
 * builds the new versions; the screen saves them.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { NewTaskVersion, Task, TaskVersion } from "../data/types.ts";
import { currentTask } from "./check-in.ts";

export type TaskDecision = "carried" | "dropped";

export interface ReviewedTask {
  readonly task: Task;
  readonly version: TaskVersion;
  /** What this meeting decided, if it has. */
  readonly decision: TaskDecision | null;
}

/**
 * The tasks a meeting reviews: those still open in one of the reviewed
 * quarters (or left open from before them), and those it has already
 * carried or dropped, so the decision can be seen and changed.
 */
export function tasksToReview(tasks: readonly Task[], reviewQuarters: readonly string[], meetingId: string): ReviewedTask[] {
  const lastReviewed = [...reviewQuarters].sort().at(-1)!;
  return tasks.flatMap((task): ReviewedTask[] => {
    const version = currentTask(task);
    const decided = task.versions.some((v) => v.meetingId === meetingId);
    if (decided && version.meetingId === meetingId) {
      const decision = version.status === "dropped" ? "dropped" : version.status === "open" ? "carried" : null;
      return decision ? [{ task, version, decision }] : [];
    }
    return version.status === "open" && version.quarter <= lastReviewed ? [{ task, version, decision: null }] : [];
  });
}

const base = (task: Task, version: TaskVersion) => ({
  taskId: task.id,
  title: version.title,
  categoryId: version.categoryId,
  priority: version.priority,
});

/**
 * Carries a task into `quarter`. A due date already past is dropped, so the
 * deadline becomes the end of the new quarter.
 */
export function carryForward(task: Task, version: TaskVersion, quarter: string, planStart: Day, reason: string, meetingId: string): NewTaskVersion {
  return {
    ...base(task, version),
    quarter,
    dueOn: version.dueOn && version.dueOn >= planStart ? version.dueOn : null,
    status: "open",
    doneOn: null,
    reason: reason.trim(),
    meetingId,
  };
}

export function dropTask(task: Task, version: TaskVersion, reason: string, meetingId: string): NewTaskVersion {
  return { ...base(task, version), quarter: version.quarter, dueOn: version.dueOn, status: "dropped", doneOn: null, reason: reason.trim(), meetingId };
}

/** Every task decided: the meeting can move on. */
export const allDecided = (review: readonly ReviewedTask[]) => review.every((r) => r.decision !== null);
