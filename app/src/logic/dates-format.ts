/**
 * Dates as the interface writes them, everywhere: "Sunday, December 13th
 * 2026" in full, "December 24th" without the year. The names and the ordinal
 * endings are the calendar's, not the wording editor's (ADR-0027).
 */
import type { Day } from "../../../src/scoring/days.ts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export const monthName = (month: number): string => MONTHS[month - 1]!;

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 22nd, 23rd … 31st. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const end = teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}

const parts = (day: Day) => ({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)), date: Number(day.slice(8, 10)) });

/** Monday is 0. */
function weekday(day: Day): string {
  const { year, month, date } = parts(day);
  return WEEKDAYS[(new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7]!;
}

/** "December 24th". */
export function dayMonth(day: Day): string {
  const { month, date } = parts(day);
  return `${monthName(month)} ${ordinal(date)}`;
}

/** "Feb. 10th", "May 3rd": the month cut to three letters, with a full stop where it was cut. */
export function shortDayMonth(day: Day): string {
  const { month, date } = parts(day);
  const name = monthName(month);
  return `${name.length > 3 ? `${name.slice(0, 3)}.` : name} ${ordinal(date)}`;
}

/** "December 30th–31st", or "December 24th" for one day. Across a month's end, both months. */
export function dayMonthRange(start: Day, end: Day): string {
  if (start === end) return dayMonth(start);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${dayMonth(start)}–${ordinal(parts(end).date)}`;
  return `${dayMonth(start)}–${dayMonth(end)}`;
}

/** The long form in two parts, so the year can be drawn dimmer: "Sunday, December 13th" and "2026". */
export function longDateParts(day: Day): { lead: string; year: string } {
  return { lead: `${weekday(day)}, ${dayMonth(day)}`, year: String(parts(day).year) };
}

/** "Sunday, December 13th 2026". */
export function longDate(day: Day): string {
  const { lead, year } = longDateParts(day);
  return `${lead} ${year}`;
}

/** A date near `today`: "December 24th" in the same year, "January 4th 2027" in another. */
export function nearDate(day: Day, today: Day): string {
  return day.slice(0, 4) === today.slice(0, 4) ? dayMonth(day) : `${dayMonth(day)} ${day.slice(0, 4)}`;
}
