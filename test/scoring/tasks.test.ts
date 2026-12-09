import { describe, expect, it } from "vitest";
import { scoreTask, scoreTaskLine } from "../../src/scoring/styles/tasks.ts";
import type { TaskInput } from "../../src/scoring/types.ts";
import { Q2 } from "./support.ts";

const due = "2027-04-15";
const done = (doneOn?: string) => scoreTask({ dueOn: due, doneOn }, Q2);

describe("tasks: the late ladder (ADR-0011)", () => {
  it("done on time = 100", () => {
    expect(done("2027-04-15")).toBe(100);
    expect(done("2027-04-02")).toBe(100);
  });

  it("up to 3 days late = 75", () => {
    expect(done("2027-04-16")).toBe(75);
    expect(done("2027-04-18")).toBe(75);
  });

  it("up to a week late = 50", () => {
    expect(done("2027-04-19")).toBe(50);
    expect(done("2027-04-22")).toBe(50);
  });

  it("later in the quarter = 25", () => {
    expect(done("2027-04-23")).toBe(25);
    expect(done(Q2.end)).toBe(25);
  });

  it("not done = 0, and done after the quarter is not done in it", () => {
    expect(done(undefined)).toBe(0);
    expect(done("2027-06-28")).toBe(0);
  });

  it("with no due date, the deadline is the end of the quarter", () => {
    expect(scoreTask({ doneOn: Q2.end }, Q2)).toBe(100);
    expect(scoreTask({}, Q2)).toBe(0);
  });
});

describe("tasks: one pooled line per category (ADR-0011)", () => {
  const task = (id: string, priority: TaskInput["priority"], doneOn?: string): TaskInput => ({
    id,
    categoryId: "home",
    priority,
    dueOn: due,
    doneOn,
  });

  it("is the priority-weighted average of the task scores", () => {
    // High on time (3 × 100), Low not done (1 × 0), Medium a week late (2 × 50).
    const line = scoreTaskLine([task("a", "High", due), task("b", "Low"), task("c", "Medium", "2027-04-22")], Q2);
    expect(line).toBeCloseTo((300 + 0 + 100) / 6, 10);
  });

  it("has no score with no tasks", () => {
    expect(scoreTaskLine([], Q2)).toBeNull();
  });
});
