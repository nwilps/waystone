/**
 * Calendar days and periods (ADR-0007).
 *
 * A day is a local calendar date, 'YYYY-MM-DD', with no time and no time zone.
 * Arithmetic is done on day numbers (days since 1970-01-01, computed in UTC so
 * no daylight-saving change can shift a day).
 *
 * Weeks run Monday to Sunday. **A week belongs to the month, quarter or year
 * that holds its Thursday**, so no week is ever split.
 */

export type Day = string;

/** An inclusive range of days. */
export interface Span {
  readonly start: Day;
  readonly end: Day;
}

const MS_PER_DAY = 86_400_000;

export function dayNumber(day: Day): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Not a day: ${day}`);
  const [, y, m, d] = match;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const back = new Date(ms);
  if (back.getUTCMonth() !== Number(m) - 1 || back.getUTCDate() !== Number(d)) throw new Error(`Not a day: ${day}`);
  return ms / MS_PER_DAY;
}

export function fromDayNumber(n: number): Day {
  return new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(day: Day, days: number): Day {
  return fromDayNumber(dayNumber(day) + days);
}

/** Days from `a` to `b`: positive when `b` is later. */
export function daysBetween(a: Day, b: Day): number {
  return dayNumber(b) - dayNumber(a);
}

/** 0 for Monday through 6 for Sunday. */
export function weekday(day: Day): number {
  return (new Date(dayNumber(day) * MS_PER_DAY).getUTCDay() + 6) % 7;
}

export function mondayOf(day: Day): Day {
  return addDays(day, -weekday(day));
}

/** The Thursday of the week holding `day`: it says which month, quarter and year the week belongs to. */
export function thursdayOf(day: Day): Day {
  return addDays(mondayOf(day), 3);
}

/** Every day of a span, in order. */
export function daysOf(span: Span): Day[] {
  const out: Day[] = [];
  for (let n = dayNumber(span.start); n <= dayNumber(span.end); n++) out.push(fromDayNumber(n));
  return out;
}

export function spanLength(span: Span): number {
  return daysBetween(span.start, span.end) + 1;
}

export function contains(span: Span, day: Day): boolean {
  return day >= span.start && day <= span.end;
}

/** The weeks whose Thursdays fall between `first` and `last` (calendar dates), as one span. */
function weeksWithThursdaysIn(first: Day, last: Day): Span {
  // The first Thursday on or after `first`, and the last on or before `last`.
  const firstThursday = addDays(first, (3 - weekday(first) + 7) % 7);
  const lastThursday = addDays(last, -((weekday(last) - 3 + 7) % 7));
  return { start: addDays(firstThursday, -3), end: addDays(lastThursday, 3) };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The days of a calendar quarter (1–4): the weeks whose Thursdays fall in it. */
export function quarterSpan(year: number, quarter: 1 | 2 | 3 | 4): Span {
  const firstMonth = (quarter - 1) * 3 + 1;
  const lastDay = fromDayNumber(dayNumber(`${year}-${pad(firstMonth + 2)}-01`) + 40);
  return weeksWithThursdaysIn(`${year}-${pad(firstMonth)}-01`, addDays(`${lastDay.slice(0, 8)}01`, -1));
}

/** The days of a calendar year: the weeks whose Thursdays fall in it. */
export function yearSpan(year: number): Span {
  return weeksWithThursdaysIn(`${year}-01-01`, `${year}-12-31`);
}

/** The year and quarter a day's week belongs to. */
export function quarterOf(day: Day): { year: number; quarter: 1 | 2 | 3 | 4 } {
  const thursday = thursdayOf(day);
  return {
    year: Number(thursday.slice(0, 4)),
    quarter: (Math.floor((Number(thursday.slice(5, 7)) - 1) / 3) + 1) as 1 | 2 | 3 | 4,
  };
}

/** The days of the month a day's week belongs to: 4 or 5 whole weeks. */
export function monthSpanOf(day: Day): Span {
  const thursday = thursdayOf(day);
  const first = `${thursday.slice(0, 8)}01`;
  const last = addDays(`${fromDayNumber(dayNumber(first) + 32).slice(0, 8)}01`, -1);
  return weeksWithThursdaysIn(first, last);
}

/** The week (Monday to Sunday) holding a day. */
export function weekSpanOf(day: Day): Span {
  const monday = mondayOf(day);
  return { start: monday, end: addDays(monday, 6) };
}
