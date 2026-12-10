import { addDays, daysOf, quarterSpan, type Day, type Span } from "../../src/scoring/days.ts";
import type { CheckIn, CheckInValue, GoalInput, GoalVersion, StyleConfig } from "../../src/scoring/types.ts";
import type { StretchContext } from "../../src/scoring/styles/shared.ts";

/** Invented example data only. */

/** Q2 2027 by the Thursday rule: Mon Mar 29 to Sun Jun 27, 13 whole weeks. */
export const Q2: Span = quarterSpan(2027, 2);

/** One week of Q2, Monday to Sunday. */
export const WEEK: Span = { start: Q2.start, end: addDays(Q2.start, 6) };

let next = 0;

/** Check-ins for consecutive days from `start`; `undefined` leaves a day unlogged. */
export function checkIns(start: Day, values: readonly (CheckInValue | undefined)[], loggedAt = "2027-01-01T00:00:00.000Z"): CheckIn[] {
  return values.flatMap((value, i) =>
    value === undefined ? [] : [{ id: `c${String(next++).padStart(6, "0")}`, day: addDays(start, i), value, loggedAt }],
  );
}

/** A count logged on each day, for frequency styles. */
export const counts = (...ns: (number | undefined)[]) => ns.map((n) => (n === undefined ? undefined : { count: n }));

/** A week's counts that total `n`, one a day from Monday, padded with zeros. */
export function week(n: number): number[] {
  const days = Array.from({ length: 7 }, (_, i): number => (i < n ? 1 : 0));
  if (n > 7) days[0] = n - 6;
  return days;
}

/** The context a style is scored in, from consecutive values starting on `span.start`. */
export function context(span: Span, values: readonly (CheckInValue | undefined)[]): StretchContext {
  const map = new Map<Day, NonNullable<CheckInValue>>();
  values.forEach((value, i) => {
    if (value !== undefined && value !== null) map.set(addDays(span.start, i), value);
  });
  return { days: daysOf(span), values: map, quarter: Q2 };
}

export function version(config: StyleConfig, over: Partial<GoalVersion> = {}): GoalVersion {
  return {
    id: `v${next++}`,
    effectiveOn: Q2.start,
    recordedAt: "2027-01-01T00:00:00.000Z",
    categoryId: "health",
    priority: "Medium",
    config,
    ...over,
  };
}

export function goal(id: string, versions: GoalVersion[], logged: CheckIn[]): GoalInput {
  return { id, versions, checkIns: logged };
}
