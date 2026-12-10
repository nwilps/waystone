import {
  CONCRETE_CONSISTENCY_SHARE,
  CONCRETE_POOLED_SHARE,
  RATING_MAX,
  ROLLUP_CAP,
  VAGUE_RATING_SHARE,
  VAGUE_SESSIONS_SHARE,
  WEEKS_PER_YEAR,
} from "../constants.ts";
import type { ConcreteQualitativeConfig, VagueQualitativeConfig } from "../types.ts";
import { field, mean, missing, periodsOf, winBack, type StretchContext, type StyleScore } from "./shared.ts";

/**
 * The weekly and per-session targets a concrete goal implies (ADR-0008):
 * 100,000 words a year at 4 sessions a week is about 1,923 a week and 481 a
 * session.
 */
export function concreteTargets(config: ConcreteQualitativeConfig): { weekly: number; perSession: number } {
  const { amount, per } = config.target;
  const sessions = config.sessionsPerWeek;
  const weekly =
    per === "session" ? amount * sessions
    : per === "week" ? amount
    : per === "month" ? (amount * 12) / WEEKS_PER_YEAR
    : amount / WEEKS_PER_YEAR;
  return { weekly, perSession: weekly / sessions };
}

/** One week of a concrete goal, given each known day's amount (0 = no session) and the share of the week known. */
export function concreteWeek(
  amounts: readonly number[],
  config: ConcreteQualitativeConfig,
  share = 1,
): { score: number; actual: number; sessions: number; pooled: number } {
  const { weekly, perSession } = concreteTargets(config);
  // Each session earns up to one session's credit: 300 of 500 is 0.6.
  const credit = amounts.filter((a) => a > 0).reduce((sum, a) => sum + Math.min(a / perSession, 1), 0);
  const sessions = Math.min((100 * credit) / (config.sessionsPerWeek * share), ROLLUP_CAP);
  const rawPooled = (100 * amounts.reduce((a, b) => a + b, 0)) / (weekly * share);
  const pooled = Math.min(rawPooled, ROLLUP_CAP);
  return {
    score: CONCRETE_CONSISTENCY_SHARE * sessions + CONCRETE_POOLED_SHARE * pooled,
    actual: CONCRETE_CONSISTENCY_SHARE * sessions + CONCRETE_POOLED_SHARE * rawPooled,
    sessions,
    pooled,
  };
}

/**
 * Qualitative, concrete (ADR-0008): each week is 25% per-session consistency
 * and 75% the pooled weekly total, capped at 100; nothing carries past the
 * week. Consistency is the weeks' average; volume is the stretch's total
 * against its target, and wins back half the gap.
 */
export function scoreConcrete(config: ConcreteQualitativeConfig, { days, values, quarter }: StretchContext): StyleScore {
  const amount = (day: string) => field(values.get(day), "amount");
  const missingDays = missing(days, (day) => amount(day) !== undefined);
  const { weekly } = concreteTargets(config);

  const scores: number[] = [];
  const actuals: number[] = [];
  let total = 0;
  let target = 0;
  for (const week of periodsOf(days, "week", quarter)) {
    const known = week.days.map(amount).filter((a): a is number => a !== undefined);
    if (known.length === 0) continue;
    const share = known.length / week.length;
    const result = concreteWeek(known, config, share);
    scores.push(result.score);
    actuals.push(result.actual);
    total += known.reduce((a, b) => a + b, 0);
    target += weekly * share;
  }

  const consistency = mean(scores);
  if (consistency === null) return { score: null, actual: null, missingDays };
  const rawVolume = (100 * total) / target;
  const volume = Math.min(rawVolume, ROLLUP_CAP);
  return {
    score: winBack(consistency, volume),
    actual: winBack(mean(actuals)!, rawVolume),
    consistency,
    volume,
    missingDays,
  };
}

/** One week of a vague goal: 75% sessions done (like frequency), 25% their average rating. */
export function vagueWeek(
  sessions: readonly { rating?: number }[],
  config: VagueQualitativeConfig,
  share = 1,
): { score: number; actual: number } {
  const rawDone = (100 * sessions.length) / (config.sessionsPerWeek * share);
  const ratings = sessions.map((s) => s.rating).filter((r): r is number => r !== undefined);
  // A week with sessions but no ratings is scored on the sessions alone.
  if (sessions.length > 0 && ratings.length === 0) {
    return { score: Math.min(rawDone, ROLLUP_CAP), actual: rawDone };
  }
  const rating = ratings.length === 0 ? 0 : (100 * mean(ratings)!) / RATING_MAX;
  return {
    score: VAGUE_SESSIONS_SHARE * Math.min(rawDone, ROLLUP_CAP) + VAGUE_RATING_SHARE * rating,
    actual: VAGUE_SESSIONS_SHARE * rawDone + VAGUE_RATING_SHARE * rating,
  };
}

/**
 * Qualitative, vague (ADR-0008): each week by `vagueWeek`; consistency is the
 * weeks' average. Volume is the stretch's sessions against its target
 * sessions, and wins back half the gap.
 */
export function scoreVague(config: VagueQualitativeConfig, { days, values, quarter }: StretchContext): StyleScore {
  const entry = (day: string) => {
    const value = values.get(day);
    return value && "done" in value && typeof value.done === "boolean" ? value : undefined;
  };
  const missingDays = missing(days, (day) => entry(day) !== undefined);

  const scores: number[] = [];
  const actuals: number[] = [];
  let done = 0;
  let target = 0;
  for (const week of periodsOf(days, "week", quarter)) {
    const known = week.days.map(entry).filter((e) => e !== undefined);
    if (known.length === 0) continue;
    const share = known.length / week.length;
    const sessions = known.filter((e) => e.done).map((e) => ({ rating: field(e, "rating") }));
    const result = vagueWeek(sessions, config, share);
    scores.push(result.score);
    actuals.push(result.actual);
    done += sessions.length;
    target += config.sessionsPerWeek * share;
  }

  const consistency = mean(scores);
  if (consistency === null) return { score: null, actual: null, missingDays };
  const rawVolume = (100 * done) / target;
  const volume = Math.min(rawVolume, ROLLUP_CAP);
  return {
    score: winBack(consistency, volume),
    actual: winBack(mean(actuals)!, rawVolume),
    consistency,
    volume,
    missingDays,
  };
}
