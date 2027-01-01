/**
 * What a check-in input shows and stores for each style (ADR-0003, ADR-0009).
 * Pure: turns what the user did into a check-in value and back.
 */
import { quarterOf, type Day } from "../../../src/scoring/days.ts";
import type { CheckInValue, StyleConfig } from "../../../src/scoring/types.ts";
import type { Task, TaskVersion } from "../data/types.ts";

export type InputKind = "count" | "amount" | "session" | "rating";

export function inputKind(config: StyleConfig): InputKind {
  switch (config.style) {
    case "frequency":
    case "negative-frequency":
      return "count";
    case "qualitative":
      return config.kind === "concrete" ? "amount" : "session";
    case "rating":
      return "rating";
  }
}

/** A count stepped up or down, never below zero. */
export function stepCount(value: CheckInValue | undefined, by: number): CheckInValue {
  const current = value && "count" in value ? value.count : 0;
  return { count: Math.max(0, current + by) };
}

/** An amount typed in: blank clears the day, anything else must be a number of zero or more. */
export function amountFrom(text: string): CheckInValue | undefined {
  const trimmed = text.trim().replace(/,/g, "");
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? { amount: n } : undefined;
}

/** A session ticked or unticked; unticking forgets the rating. */
export function sessionDone(done: boolean, rating?: number): CheckInValue {
  return done ? (rating === undefined ? { done: true } : { done: true, rating }) : { done: false };
}

/** A 0–100 felt score typed in; undefined when it isn't one. */
export function feltScoreFrom(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n <= 100 ? n : undefined;
}

/** 'YYYY-Qn' for a day, by the Thursday rule. */
export function quarterKey(day: Day): string {
  const { year, quarter } = quarterOf(day);
  return `${year}-Q${quarter}`;
}

/**
 * The quarter a new task is filed in: the one it is due in, or this one. Never
 * one before `first`, the first quarter of the first meeting's plan, where
 * Waystone's history starts (ADR-0039).
 */
export function taskQuarter(from: Day, dueOn: Day | null, first: string | null): string {
  const quarter = quarterKey(dueOn && dueOn > from ? dueOn : from);
  return first !== null && quarter < first ? first : quarter;
}

/** The task as it stands: its newest version (ADR-0011). */
export function currentTask(task: Task): TaskVersion {
  return task.versions.at(-1)!;
}

/** The tasks to show on a day: open ones, and those done that day. Dropped tasks are gone. */
export function tasksFor(tasks: readonly Task[], day: Day): { task: Task; version: TaskVersion }[] {
  return tasks
    .map((task) => ({ task, version: currentTask(task) }))
    .filter(({ task, version }) => task.addedOn <= day && (version.status === "open" || (version.status === "done" && version.doneOn === day)));
}
