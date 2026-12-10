import { NEGATIVE_FLOOR } from "../constants.ts";
import type { NegativeFrequencyConfig } from "../types.ts";
import { field, mean, missing, periodsOf, winBack, type StretchContext, type StyleScore } from "./shared.ts";

/**
 * One period of a limit (ADR-0007): within the limit = 100, double the limit
 * = 0, and beyond that evenly negative down to the floor. A limit of 0 counts
 * as 1 for the slope, so 1 slip = 0 and 2 or more = the floor.
 *
 * `unit` is the size of one step from 100 to 0: the limit, or 1 for a limit of 0.
 */
export function limitScore(count: number, limit: number, unit: number): number {
  const over = Math.max(0, count - limit);
  return Math.max(NEGATIVE_FLOOR, 100 - (100 * over) / unit);
}

/**
 * Negative frequency (ADR-0007): each period starts fresh and is scored by
 * `limitScore`; consistency is their average. Volume is the stretch's total
 * against its total allowance, scored the same way, and wins back half the gap.
 *
 * Unknown days are left out by shrinking each period's limit (and its step) to
 * its known days, as for frequency.
 */
export function scoreNegativeFrequency(config: NegativeFrequencyConfig, { days, values, quarter }: StretchContext): StyleScore {
  const count = (day: string) => field(values.get(day), "count");
  const missingDays = missing(days, (day) => count(day) !== undefined);
  const unit = Math.max(config.limit, 1);

  const scores: number[] = [];
  let total = 0;
  let allowance = 0;
  let allowanceUnit = 0;
  for (const period of periodsOf(days, config.per, quarter)) {
    const known = period.days.filter((day) => count(day) !== undefined);
    if (known.length === 0) continue;
    const share = known.length / period.length;
    const slips = known.reduce((sum, day) => sum + count(day)!, 0);
    scores.push(limitScore(slips, config.limit * share, unit * share));
    total += slips;
    allowance += config.limit * share;
    allowanceUnit += unit * share;
  }

  const consistency = mean(scores);
  if (consistency === null) return { score: null, actual: null, missingDays };
  const volume = limitScore(total, allowance, allowanceUnit);
  const score = winBack(consistency, volume);
  return { score, actual: score, consistency, volume, missingDays };
}
