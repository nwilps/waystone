import { ROLLUP_CAP } from "../constants.ts";
import { monthSpanOf, weekSpanOf } from "../days.ts";
import type { RatingConfig } from "../types.ts";
import { field, mean, type StretchContext, type StyleScore } from "./shared.ts";

/**
 * A 1–10 goal (ADR-0009): the average rating against the target. At or above
 * the target = 100; below scales down (6 against 7 ≈ 86); above shows as
 * overflow. No volume win-back.
 *
 * Rated daily, a day with no rating is missing. Rated weekly or monthly
 * (ADR-0028), a week or month with no rating is missing, and all its days
 * are flagged.
 */
export function scoreRating(config: RatingConfig, { days, values }: StretchContext): StyleScore {
  const rating = (day: string) => field(values.get(day), "rating");
  const ratings = days.map(rating).filter((r): r is number => r !== undefined);

  let missingDays: string[];
  if (config.cadence === "daily") {
    missingDays = days.filter((day) => rating(day) === undefined);
  } else {
    const spanOf = config.cadence === "weekly" ? weekSpanOf : monthSpanOf;
    const rated = new Set(days.filter((day) => rating(day) !== undefined).map((day) => spanOf(day).start));
    missingDays = days.filter((day) => !rated.has(spanOf(day).start));
  }

  const average = mean(ratings);
  if (average === null) return { score: null, actual: null, missingDays };
  const actual = (100 * average) / config.target;
  return { score: Math.min(actual, ROLLUP_CAP), actual, missingDays };
}
