/**
 * Rating goals' targets and growth (ADR-0028). When a "Rate how I did" goal
 * is set, the user may say where they would put themselves right now, 1 to
 * 10. The target is that plus two, never past 10; with no answer, a quiet 8.
 * The starting rating is kept on the goal, so a review can say how far it
 * has come ("You started at 4; lately you've been around 6"), but the score
 * is always against the target, never on improvement (ADR-0009). At each
 * quarterly meeting Waystone asks gently whether the target still fits:
 * keep it, raise it or lower it, by one. Pure: no DOM.
 */
import type { RatingConfig, StyleConfig } from "../../../src/scoring/types.ts";
import { addDays, type Day } from "../../../src/scoring/days.ts";
import type { CheckIn, Goal, GoalVersion } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { activeOn } from "./versions.ts";

const t = copyFrom("interface/shared.txt");

/** The tunable numbers: how far above the start the target sits, the target with no start, and how far back "lately" looks. */
export const RATING_TARGET = { step: 2, fallback: 8, max: 10, min: 1, latelyDays: 28 } as const;

/** A rating as typed: kept to a whole number from 1 to 10, quietly; anything else is no rating. */
export function cleanRating(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.min(RATING_TARGET.max, Math.max(RATING_TARGET.min, Math.round(value)));
}

/** The target for a starting rating: two above it, at most 10; with none, 8. */
export function ratingTarget(start: number | null | undefined): number {
  const clean = cleanRating(start);
  return clean === null ? RATING_TARGET.fallback : Math.min(RATING_TARGET.max, clean + RATING_TARGET.step);
}

/** A rating goal's settings from its cadence and the starting rating, if one was given. */
export function ratingConfig(cadence: RatingConfig["cadence"], start: number | null | undefined): RatingConfig {
  const clean = cleanRating(start);
  return clean === null ? { style: "rating", cadence, target: ratingTarget(null) } : { style: "rating", cadence, target: ratingTarget(clean), start: clean };
}

/** The three answers to "does this target still fit?": keep it, or one up or down where there is room. */
export function targetChoices(target: number): { readonly keep: number; readonly raise: number | null; readonly lower: number | null } {
  return { keep: target, raise: target < RATING_TARGET.max ? target + 1 : null, lower: target > RATING_TARGET.min ? target - 1 : null };
}

/** The same goal with a new target; the starting rating stays as it was. */
export function retarget(config: RatingConfig, target: number): RatingConfig {
  return { ...config, target: cleanRating(target) ?? config.target };
}

/** The ratings a goal was given in the `days` days up to and including `today`, oldest first. */
export function recentRatings(checkIns: readonly CheckIn[], goalId: string, today: Day, days: number = RATING_TARGET.latelyDays): number[] {
  const from = addDays(today, -(days - 1));
  return checkIns
    .filter((c) => c.goalId === goalId && c.day >= from && c.day <= today && c.value !== null && "rating" in c.value && typeof c.value.rating === "number")
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((c) => (c.value as { rating: number }).rating);
}

/** Where a rating goal has been lately: the average of its recent ratings, to the nearest whole number; null with none. */
export function latelyAround(ratings: readonly number[]): number | null {
  if (ratings.length === 0) return null;
  return Math.round(ratings.reduce((sum, r) => sum + r, 0) / ratings.length);
}

/**
 * The growth line, where a goal is reviewed: "You started at 4; lately
 * you've been around 6." With no recent ratings, only where it started. A
 * goal set before the starting rating was asked, or skipped, has none.
 */
export function growthWords(config: StyleConfig, ratings: readonly number[]): string | null {
  if (config.style !== "rating" || config.start === undefined) return null;
  const lately = latelyAround(ratings);
  return lately === null ? t("rating.started", { start: config.start }) : t("rating.growth", { start: config.start, lately });
}

/** What became of a target at the meeting, against what it was before the meeting began. */
export function targetChange(before: number, now: number): "kept" | "raised" | "lowered" {
  return now > before ? "raised" : now < before ? "lowered" : "kept";
}

/**
 * The goals rated 1 to 10 that the next period carries, each with its
 * settings as they stand and its target before this meeting changed it, so
 * choosing again at the same meeting is always one step from where it began.
 */
export function ratedGoalsAt(goals: readonly Goal[], day: Day, meetingId: string): { readonly goal: Goal; readonly version: GoalVersion; readonly config: RatingConfig; readonly before: number }[] {
  return goals.flatMap((goal) => {
    const version = activeOn(goal, day);
    if (!version || version.config.style !== "rating") return [];
    const earlier = activeOn({ versions: goal.versions.filter((v) => v.meetingId !== meetingId) }, day);
    const before = earlier && earlier.config.style === "rating" ? earlier.config.target : version.config.target;
    return [{ goal, version, config: version.config, before }];
  });
}
