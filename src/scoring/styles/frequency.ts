import { ROLLUP_CAP } from "../constants.ts";
import type { FrequencyConfig } from "../types.ts";
import { field, mean, missing, periodsOf, winBack, type StretchContext, type StyleScore } from "./shared.ts";

/**
 * Frequency (ADR-0007): each period scores the share of its target hit, capped
 * at 100; consistency is their average. Volume is the stretch's total against
 * its total target, capped at 100, and wins back half the gap.
 *
 * Unknown days are left out by shrinking each period's target to its known
 * days: a week with 5 known days of 7 has a target of 4 × 5⁄7.
 */
export function scoreFrequency(config: FrequencyConfig, { days, values, quarter }: StretchContext): StyleScore {
  const count = (day: string) => field(values.get(day), "count");
  const missingDays = missing(days, (day) => count(day) !== undefined);

  const scores: number[] = [];
  const rawScores: number[] = [];
  let total = 0;
  let target = 0;
  for (const period of periodsOf(days, config.per, quarter)) {
    const known = period.days.filter((day) => count(day) !== undefined);
    if (known.length === 0) continue;
    const done = known.reduce((sum, day) => sum + count(day)!, 0);
    const periodTarget = (config.times * known.length) / period.length;
    const raw = periodTarget > 0 ? (100 * done) / periodTarget : ROLLUP_CAP;
    rawScores.push(raw);
    scores.push(Math.min(raw, ROLLUP_CAP));
    total += done;
    target += periodTarget;
  }

  const consistency = mean(scores);
  if (consistency === null) return { score: null, actual: null, missingDays };
  const rawVolume = target > 0 ? (100 * total) / target : ROLLUP_CAP;
  const volume = Math.min(rawVolume, ROLLUP_CAP);
  return {
    score: winBack(consistency, volume),
    actual: winBack(mean(rawScores)!, rawVolume),
    consistency,
    volume,
    missingDays,
  };
}
