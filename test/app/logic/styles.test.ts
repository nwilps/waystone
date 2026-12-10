import { describe, expect, it } from "vitest";
import { amountFrom, feltScoreFrom, inputKind, quarterKey, sessionDone, stepCount, tasksFor } from "../../../app/src/logic/check-in.ts";
import { choiceOf, defaultConfig, describeConfig, STYLE_CHOICES } from "../../../app/src/logic/styles.ts";
import type { Task } from "../../../app/src/data/types.ts";

describe("tracking styles in plain words", () => {
  it("offer all five goal styles, tasks and Signals", () => {
    expect(STYLE_CHOICES.map((c) => c.key)).toEqual(["frequency", "negative-frequency", "concrete", "vague", "rating", "task", "signal"]);
  });

  it("describe each style's settings", () => {
    expect(describeConfig({ style: "frequency", per: "week", times: 4 })).toBe("4 times a week");
    expect(describeConfig({ style: "frequency", per: "day", times: 1 })).toBe("once a day");
    expect(describeConfig({ style: "negative-frequency", per: "month", limit: 2 })).toBe("at most 2 a month");
    expect(describeConfig({ style: "negative-frequency", per: "week", limit: 0 })).toBe("none a week");
    expect(
      describeConfig({ style: "qualitative", kind: "concrete", target: { amount: 100_000, per: "year" }, sessionsPerWeek: 4, unit: "words" }),
    ).toBe("100,000 words a year, 4 sessions a week");
    expect(describeConfig({ style: "qualitative", kind: "vague", sessionsPerWeek: 1 })).toBe("1 session a week, each rated");
    expect(describeConfig({ style: "rating", cadence: "weekly", target: 7 })).toBe("rated weekly, aiming for 7");
  });

  it("round-trip a choice through its default settings", () => {
    for (const key of ["frequency", "negative-frequency", "concrete", "vague", "rating"] as const) {
      expect(choiceOf(defaultConfig(key))).toBe(key);
    }
  });
});

describe("check-in values", () => {
  it("pick the input that fits the style", () => {
    expect(inputKind(defaultConfig("frequency"))).toBe("count");
    expect(inputKind(defaultConfig("negative-frequency"))).toBe("count");
    expect(inputKind(defaultConfig("concrete"))).toBe("amount");
    expect(inputKind(defaultConfig("vague"))).toBe("session");
    expect(inputKind(defaultConfig("rating"))).toBe("rating");
  });

  it("step counts without going below zero", () => {
    expect(stepCount(undefined, 1)).toEqual({ count: 1 });
    expect(stepCount({ count: 2 }, -1)).toEqual({ count: 1 });
    expect(stepCount({ count: 0 }, -1)).toEqual({ count: 0 });
  });

  it("read amounts, clearing on blank and refusing nonsense", () => {
    expect(amountFrom("1,200")).toEqual({ amount: 1200 });
    expect(amountFrom("  ")).toBeNull();
    expect(amountFrom("lots")).toBeUndefined();
    expect(amountFrom("-3")).toBeUndefined();
  });

  it("forget a session's rating when it's unticked", () => {
    expect(sessionDone(true, 8)).toEqual({ done: true, rating: 8 });
    expect(sessionDone(false, 8)).toEqual({ done: false });
  });

  it("take felt scores from 0 to 100 only", () => {
    expect(feltScoreFrom("72")).toBe(72);
    expect(feltScoreFrom("0")).toBe(0);
    expect(feltScoreFrom("101")).toBeUndefined();
    expect(feltScoreFrom("7.5")).toBeUndefined();
    expect(feltScoreFrom("")).toBeUndefined();
  });

  it("name quarters by the Thursday rule", () => {
    expect(quarterKey("2027-02-10")).toBe("2027-Q1");
    expect(quarterKey("2027-01-01")).toBe("2026-Q4");
  });

  it("show open tasks, and done ones only on the day they were done", () => {
    const T = "2027-01-01T00:00:00.000Z";
    const task = (id: string, status: "open" | "done" | "dropped", doneOn: string | null): Task => ({
      id, addedOn: "2027-01-04", plannedAt: null, createdAt: T,
      versions: [{ id: `${id}v`, title: id, categoryId: "c", priority: "Medium", quarter: "2027-Q1", dueOn: null, status, doneOn, reason: status === "dropped" ? "No longer needed" : null, meetingId: null, recordedAt: T }],
    });
    const tasks = [task("open", "open", null), task("done", "done", "2027-01-05"), task("dropped", "dropped", null)];
    expect(tasksFor(tasks, "2027-01-05").map((t) => t.task.id)).toEqual(["open", "done"]);
    expect(tasksFor(tasks, "2027-01-06").map((t) => t.task.id)).toEqual(["open"]);
    expect(tasksFor(tasks, "2027-01-03")).toEqual([]);
  });
});
