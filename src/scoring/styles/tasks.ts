import {
  PRIORITY_WEIGHT,
  TASK_LATE_DAYS_SHORT,
  TASK_LATE_DAYS_WEEK,
  TASK_LATE_IN_QUARTER,
  TASK_LATE_SHORT,
  TASK_LATE_WEEK,
  TASK_NOT_DONE,
  TASK_ON_TIME,
} from "../constants.ts";
import { daysBetween, type Span } from "../days.ts";
import type { TaskInput } from "../types.ts";

/**
 * The late ladder (ADR-0011): on time = 100; up to 3 days late = 75; up to a
 * week late = 50; later in the quarter = 25; not done by the quarter's end = 0.
 * With no due date, the deadline is the quarter's last day.
 */
export function scoreTask(task: Pick<TaskInput, "dueOn" | "doneOn">, quarter: Span): number {
  if (!task.doneOn || task.doneOn > quarter.end) return TASK_NOT_DONE;
  const late = daysBetween(task.dueOn ?? quarter.end, task.doneOn);
  if (late <= 0) return TASK_ON_TIME;
  if (late <= TASK_LATE_DAYS_SHORT) return TASK_LATE_SHORT;
  if (late <= TASK_LATE_DAYS_WEEK) return TASK_LATE_WEEK;
  return TASK_LATE_IN_QUARTER;
}

/**
 * A category's tasks pooled into one line ("Finances tasks"): the
 * priority-weighted average of the task scores (ADR-0011). Null with no tasks.
 */
export function scoreTaskLine(tasks: readonly TaskInput[], quarter: Span): number | null {
  if (tasks.length === 0) return null;
  let sum = 0;
  let weight = 0;
  for (const task of tasks) {
    const w = PRIORITY_WEIGHT[task.priority];
    sum += w * scoreTask(task, quarter);
    weight += w;
  }
  return sum / weight;
}
