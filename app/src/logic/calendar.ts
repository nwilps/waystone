/**
 * The check-in calendar (ADR-0015): whether each day is fully logged, partly
 * logged or empty. Completeness only, never scores.
 *
 * A day expects an entry from every goal and Signal active on it. A goal
 * rated weekly expects one rating somewhere in the week, so a rated week
 * counts on each of its days; rated monthly (ADR-0028), the same for its month. Tasks aren't logged daily and don't count.
 */
import { addDays, mondayOf, monthSpanOf, weekSpanOf, type Day } from "../../../src/scoring/days.ts";
import type { CheckIn, Goal, Signal, SignalRating } from "../data/types.ts";
import { activeOn } from "./versions.ts";

export type DayState = "full" | "partial" | "empty" | "nothing-to-log" | "future";

/** Who logged what: the current, non-cleared entries. */
export interface Logged {
  /** `${goalId} ${day}` for each goal-day with a value. */
  readonly goalDays: ReadonlySet<string>;
  /** `${goalId} ${monday}` for each week with a rating, for weekly-rated goals. */
  readonly goalWeeks: ReadonlySet<string>;
  /** `${goalId} ${month start}` for each month with a rating, for monthly-rated goals. */
  readonly goalMonths: ReadonlySet<string>;
  /** `${signalId} ${day}` for each rated Signal-day. */
  readonly signalDays: ReadonlySet<string>;
}

export function logged(checkIns: readonly CheckIn[], ratings: readonly SignalRating[]): Logged {
  const goalDays = new Set<string>();
  const goalWeeks = new Set<string>();
  const goalMonths = new Set<string>();
  for (const c of checkIns) {
    if (c.value === null) continue;
    goalDays.add(`${c.goalId} ${c.day}`);
    goalWeeks.add(`${c.goalId} ${mondayOf(c.day)}`);
    goalMonths.add(`${c.goalId} ${monthSpanOf(c.day).start}`);
  }
  const signalDays = new Set(ratings.filter((r) => r.rating !== null).map((r) => `${r.signalId} ${r.day}`));
  return { goalDays, goalWeeks, goalMonths, signalDays };
}

/** How many entries a day expects, and how many it has. */
export function dayTally(day: Day, goals: readonly Goal[], signals: readonly Signal[], log: Logged): { expected: number; done: number } {
  let expected = 0;
  let done = 0;
  for (const goal of goals) {
    const version = activeOn(goal, day);
    if (!version) continue;
    expected++;
    const cadence = version.config.style === "rating" ? version.config.cadence : "daily";
    const found =
      cadence === "weekly" ? log.goalWeeks.has(`${goal.id} ${mondayOf(day)}`)
      : cadence === "monthly" ? log.goalMonths.has(`${goal.id} ${monthSpanOf(day).start}`)
      : log.goalDays.has(`${goal.id} ${day}`);
    if (found) done++;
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

/**
 * The three months of a quarter, as [year, month], top to bottom: the
 * dashboard's calendar shows the quarter holding `day`, moved by `by`
 * quarters, as a tall column (docs/design/visual-pass.md).
 */
export function quarterMonths(day: Day, by = 0): [number, number][] {
  const year = Number(day.slice(0, 4));
  const first = Math.floor((Number(day.slice(5, 7)) - 1) / 3) * 3 + 1;
  const [y, m] = shiftMonth(year, first, by * 3);
  return [0, 1, 2].map((i) => shiftMonth(y, m, i));
}

/** The quarter of a month, as "YYYY-Qn". */
export function quarterKey(year: number, month: number): string {
  return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
}

/** The span to load for several months' grids: the first one's first Monday to the last one's last Sunday. */
export function monthsSpan(months: readonly (readonly [number, number])[]): { start: Day; end: Day } {
  const [first, last] = [months[0]!, months.at(-1)!];
  return { start: gridSpan(first[0], first[1]).start, end: gridSpan(last[0], last[1]).end };
}
