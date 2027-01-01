import { describe, expect, it } from "vitest";
import { amountFrom, feltScoreFrom, inputKind, quarterKey, sessionDone, stepCount, taskQuarter, tasksFor } from "../../../app/src/logic/check-in.ts";
import { choiceOf, defaultConfig, describeConfig, STYLE_CHOICES } from "../../../app/src/logic/styles.ts";
import type { Task } from "../../../app/src/data/types.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";

const t = copyFrom("interface/shared.txt");

describe("tracking styles in plain words", () => {
  it("offer all five goal styles, tasks and Signals", () => {
    expect(STYLE_CHOICES.map((c) => c.key)).toEqual(["frequency", "negative-frequency", "concrete", "vague", "rating", "task", "signal"]);
  });

  it("describe each style's settings", () => {
    expect(describeConfig({ style: "frequency", per: "week", times: 4 })).toBe(t("styles.frequency", { times: t("styles.times", { count: 4 }), per: "week" }));
    expect(describeConfig({ style: "frequency", per: "day", times: 1 })).toBe(t("styles.frequency", { times: t("styles.once"), per: "day" }));
    expect(describeConfig({ style: "frequency", per: "day", times: 2 })).toBe(t("styles.frequency", { times: t("styles.twice"), per: "day" }));
    expect(describeConfig({ style: "negative-frequency", per: "month", limit: 2 })).toBe(t("styles.at-most", { limit: 2, per: "month" }));
    expect(describeConfig({ style: "negative-frequency", per: "week", limit: 0 })).toBe(t("styles.none", { per: "week" }));
    expect(
      describeConfig({ style: "qualitative", kind: "concrete", target: { amount: 100_000, per: "year" }, sessionsPerWeek: 4, unit: "words" }),
    ).toBe(t("styles.concrete", { amount: "100,000 words", per: "year", sessions: t("styles.sessions-many", { sessions: 4 }) }));
    expect(describeConfig({ style: "qualitative", kind: "vague", sessionsPerWeek: 1 })).toBe(t("styles.vague", { sessions: t("styles.sessions-one", { sessions: 1 }) }));
    expect(describeConfig({ style: "rating", cadence: "weekly", target: 7 })).toBe(t("styles.rating", { cadence: "weekly", target: 7 }));
  });

  it("describe a number goal set as sessions a period, or as a total (ADR-0028)", () => {
    expect(describeConfig({ style: "qualitative", kind: "concrete", target: { amount: 5, per: "session" }, sessions: { count: 6, per: "month", label: "runs" }, unit: "miles" })).toBe(
      t("styles.concrete-sessions", { amount: "5 miles", count: "6", sessions: "runs", per: "month" }),
    );
    expect(describeConfig({ style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 4, per: "week" } })).toBe(
      t("styles.concrete-sessions", { amount: "500", count: "4", sessions: t("styles.sessions-label"), per: "week" }),
    );
    expect(describeConfig({ style: "qualitative", kind: "concrete", target: { amount: 100, per: "day" }, unit: "pushups" })).toBe(t("styles.concrete-total", { amount: "100 pushups", per: "day" }));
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

  it("file a task in the quarter it is due in, never before the first meeting's plan (ADR-0039)", () => {
    // January 1st, 2027 is a Friday, in the last week of Q4 2026.
    expect(taskQuarter("2027-01-01", null, "2027-Q1")).toBe("2027-Q1");
    expect(taskQuarter("2027-01-01", "2027-01-02", "2027-Q1")).toBe("2027-Q1");
    expect(taskQuarter("2027-01-01", "2027-02-15", "2027-Q1")).toBe("2027-Q1");
    expect(taskQuarter("2027-01-01", "2027-05-15", "2027-Q1")).toBe("2027-Q2");
    // Added from the dashboard between the first meeting and its plan.
    expect(taskQuarter("2026-12-31", null, "2027-Q1")).toBe("2027-Q1");
    expect(taskQuarter("2026-12-31", "2026-12-31", "2027-Q1")).toBe("2027-Q1");
    // A year whose January 1st is a Thursday, and any later day: the Thursday rule as it was.
    expect(taskQuarter("2026-01-01", null, "2026-Q1")).toBe("2026-Q1");
    expect(taskQuarter("2028-01-01", null, "2027-Q1")).toBe("2027-Q4");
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
