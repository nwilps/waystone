/**
 * Every tunable number in the scoring engine, named once. The decisions call
 * these starting values, to be tuned by the authors after real use; changing
 * one changes no stored data (ADR-0006, ADR-0007, ADR-0008).
 */
import type { Level, Priority } from "./types.ts";

/** How much of the gap between consistency and a higher volume is won back (ADR-0007). */
export const VOLUME_WIN_BACK = 0.5;

/** The lowest a negative-frequency score can go (ADR-0007). */
export const NEGATIVE_FLOOR = -100;

/** Scores above this are overflow: shown, but never counted in rollups (ADR-0007). */
export const ROLLUP_CAP = 100;

/** Concrete qualitative goals: per-session consistency vs the pooled weekly total (ADR-0008). */
export const CONCRETE_CONSISTENCY_SHARE = 0.25;
export const CONCRETE_POOLED_SHARE = 0.75;

/** Vague qualitative goals: sessions done vs the average rating (ADR-0008). */
export const VAGUE_SESSIONS_SHARE = 0.75;
export const VAGUE_RATING_SHARE = 0.25;

/** The top of a 1–10 rating, for turning an average rating into a percentage. */
export const RATING_MAX = 10;

/** Weeks in a year, for turning a yearly or monthly concrete target into a weekly one (ADR-0008). */
export const WEEKS_PER_YEAR = 52;

/** A goal's weight among its category's goals (ADR-0006). */
export const PRIORITY_WEIGHT: Readonly<Record<Priority, number>> = { High: 3, Medium: 2, Low: 1 };

/** A category's weight in the overall score (ADR-0006). */
export const LEVEL_WEIGHT: Readonly<Record<Level, number>> = { Core: 3, Important: 2, Light: 1 };

/** An Elevated goal also counts directly in the overall score, as its own Core category (ADR-0006). */
export const ELEVATED_WEIGHT = LEVEL_WEIGHT.Core;

/** The quarter's focus category outweighs Core (ADR-0006). */
export const FOCUS_WEIGHT = 4;

/** The task late ladder (ADR-0011). */
export const TASK_ON_TIME = 100;
export const TASK_LATE_DAYS_SHORT = 3;
export const TASK_LATE_SHORT = 75;
export const TASK_LATE_DAYS_WEEK = 7;
export const TASK_LATE_WEEK = 50;
export const TASK_LATE_IN_QUARTER = 25;
export const TASK_NOT_DONE = 0;
