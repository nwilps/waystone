import { VOLUME_WIN_BACK } from "../constants.ts";
import { monthSpanOf, spanLength, weekSpanOf, type Day, type Span } from "../days.ts";
import type { CheckInValue } from "../types.ts";

/** What a style makes of one stretch of days (ADR-0005). */
export interface StyleScore {
  /** The score that counts in rollups: never above 100 (ADR-0007). Null when no day was known. */
  readonly score: number | null;
  /** The real percentage, overflow kept: the same calculation without the caps at 100. */
  readonly actual: number | null;
  readonly consistency?: number | null;
  readonly volume?: number | null;
  /** Days in the stretch with no check-in: left out of the score and flagged (ADR-0007). */
  readonly missingDays: readonly Day[];
}

/** What every style is given besides its own settings. */
export interface StretchContext {
  /** The days of the stretch, in order. */
  readonly days: readonly Day[];
  /** Each known day's value. */
  readonly values: ReadonlyMap<Day, NonNullable<CheckInValue>>;
  /** The quarter being scored. */
  readonly quarter: Span;
}

/**
 * A period's days inside the stretch, and the period's full length in days.
 * The two differ for a period cut by the stretch's edge.
 */
export interface Period {
  readonly days: Day[];
  readonly length: number;
}

/**
 * The stretch's days grouped into periods. Weeks and months follow the
 * Thursday rule (`days.ts`), so a month here is 4 or 5 whole weeks.
 */
export function periodsOf(days: readonly Day[], per: "day" | "week" | "month" | "quarter", quarter: Span): Period[] {
  const groups = new Map<string, Period>();
  for (const day of days) {
    let key: string;
    let length: number;
    if (per === "day") [key, length] = [day, 1];
    else if (per === "week") [key, length] = [weekSpanOf(day).start, 7];
    else if (per === "month") {
      const month = monthSpanOf(day);
      [key, length] = [month.start, spanLength(month)];
    } else [key, length] = [quarter.start, spanLength(quarter)];
    const group = groups.get(key);
    if (group) group.days.push(day);
    else groups.set(key, { days: [day], length });
  }
  return [...groups.values()];
}

/**
 * Volume wins back part of what consistency lost, only when it is higher
 * (ADR-0007): final = consistency + ½ × (volume − consistency).
 */
export function winBack(consistency: number, volume: number): number {
  return volume > consistency ? consistency + VOLUME_WIN_BACK * (volume - consistency) : consistency;
}

export function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** A numeric field of a check-in value, or undefined when the value has another shape. */
export function field(value: NonNullable<CheckInValue> | undefined, name: "count" | "amount" | "rating"): number | undefined {
  if (!value || !(name in value)) return undefined;
  const n = (value as Record<string, unknown>)[name];
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

export function missing(days: readonly Day[], known: (day: Day) => boolean): Day[] {
  return days.filter((day) => !known(day));
}
