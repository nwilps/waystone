/**
 * Ages, for the trajectory's marks (ADR-0012) and later the reports (ADR-0013,
 * ADR-0016: ages at milestones, never the birth date).
 */
import type { Day } from "../../../src/scoring/days.ts";

/** Whole years old on `day`. Someone born on February 29 turns a year older on March 1 in other years. */
export function ageOn(birthday: Day, day: Day): number {
  const years = Number(day.slice(0, 4)) - Number(birthday.slice(0, 4));
  return day.slice(5) >= birthday.slice(5) ? years : years - 1;
}

export interface Mark {
  readonly years: number;
  readonly year: number;
  readonly age: number;
}

/** The user's age at the end of the year `years` from the plan's year ("by the end of 2031 you'll be 41"). */
export function markAge(birthday: Day, planYear: number, years: number): Mark {
  const year = planYear + years - 1;
  return { years, year, age: ageOn(birthday, `${year}-12-31`) };
}

export const MARKS = { "five-year": 5, "ten-year": 10, vision: 30 } as const;
