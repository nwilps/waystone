/**
 * The check-in calendar (ADR-0015): whether each day is fully logged, partly
 * logged or empty. Completeness only, never scores.
 *
 * A day expects an entry from every goal and Signal active on it. A goal
 * rated weekly expects one rating somewhere in the week, so a rated week
 * counts on each of its days. Tasks aren't logged daily and don't count.
 */
import { addDays, mondayOf, weekSpanOf, type Day } from "../../../src/scoring/days.ts";
import type { CheckIn, Goal, Signal, SignalRating } from "../data/types.ts";
import { activeOn } from "./versions.ts";

export type DayState = "full" | "partial" | "empty" | "nothing-to-log" | "future";

/** Who logged what: the current, non-cleared entries. */
export interface Logged {
  /** `${goalId} ${day}` for each goal-day with a value. */
  readonly goalDays: ReadonlySet<string>;
  /** `${goalId} ${monday}` for each week with a rating, for weekly-rated goals. */
  readonly goalWeeks: ReadonlySet<string>;
  /** `${signalId} ${day}` for each rated Signal-day. */
  readonly signalDays: ReadonlySet<string>;
}

export function logged(checkIns: readonly CheckIn[], ratings: readonly SignalRating[]): Logged {
  const goalDays = new Set<string>();
  const goalWeeks = new Set<string>();
  for (const c of checkIns) {
    if (c.value === null) continue;
    goalDays.add(`${c.goalId} ${c.day}`);
    goalWeeks.add(`${c.goalId} ${mondayOf(c.day)}`);
  }
  const signalDays = new Set(ratings.filter((r) => r.rating !== null).map((r) => `${r.signalId} ${r.day}`));
  return { goalDays, goalWeeks, signalDays };
}

/** How many entries a day expects, and how many it has. */
export function dayTally(day: Day, goals: readonly Goal[], signals: readonly Signal[], log: Logged): { expected: number; done: number } {
  let expected = 0;
  let done = 0;
  for (const goal of goals) {
    const version = activeOn(goal, day);
    if (!version) continue;
    expected++;
    const weekly = version.config.style === "rating" && version.config.cadence === "weekly";
    if (weekly ? log.goalWeeks.has(`${goal.id} ${mondayOf(day)}`) : log.goalDays.has(`${goal.id} ${day}`)) done++;
  }
  for (const signal of signals) {
    if (!activeOn(signal, day)) continue;
    expected++;
    if (log.signalDays.has(`${signal.id} ${day}`)) done++;
  }
  return { expected, done };
}

export function dayState(day: Day, today: Day, goals: readonly Goal[], signals: readonly Signal[], log: Logged): DayState {
  if (day > today) return "future";
  const { expected, done } = dayTally(day, goals, signals, log);
  if (expected === 0) return "nothing-to-log";
  if (done === 0) return "empty";
  return done >= expected ? "full" : "partial";
}

/**
 * A month as weeks, Monday to Sunday, each day either in the month or null.
 * `month` is 1–12.
 */
export function monthGrid(year: number, month: number): (Day | null)[][] {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const weeks: (Day | null)[][] = [];
  for (let monday = mondayOf(first); ; monday = addDays(monday, 7)) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    if (!week.some((d) => d.slice(0, 7) === first.slice(0, 7))) break;
    weeks.push(week.map((d) => (d.slice(0, 7) === first.slice(0, 7) ? d : null)));
  }
  return weeks;
}

/** The span to load for a month's grid: its first Monday to its last Sunday. */
export function gridSpan(year: number, month: number): { start: Day; end: Day } {
  const weeks = monthGrid(year, month);
  const start = weekSpanOf(weeks[0]!.find((d) => d !== null)!).start;
  const end = weekSpanOf(weeks.at(-1)!.findLast((d) => d !== null)!).end;
  return { start, end };
}

/** The month before or after, as [year, month]. */
export function shiftMonth(year: number, month: number, by: number): [number, number] {
  const index = year * 12 + (month - 1) + by;
  return [Math.floor(index / 12), (index % 12) + 1];
}
