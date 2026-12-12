/**
 * The shapes the scoring engine reads. They mirror the database (ADR-0003,
 * ADR-0005) without depending on it: the engine is pure and knows nothing of
 * SQLite or the interface.
 */
import type { Day } from "./days.ts";

export type Priority = "High" | "Medium" | "Low";
export type Level = "Core" | "Important" | "Light";

/** Frequency (ADR-0007): X times per day, week or month. Logged as a count each day (yes = 1). */
export interface FrequencyConfig {
  readonly style: "frequency";
  readonly per: "day" | "week" | "month";
  readonly times: number;
}

/** Negative frequency (ADR-0007): a limit per day, week, month or quarter. Logged as a count each day. */
export interface NegativeFrequencyConfig {
  readonly style: "negative-frequency";
  readonly per: "day" | "week" | "month" | "quarter";
  readonly limit: number;
}

/**
 * Qualitative, concrete (ADR-0008): a hard number such as words or pages, set
 * in whatever unit the user thinks in, plus sessions a week. Logged as the
 * amount each day (0 = no session).
 */
export interface ConcreteQualitativeConfig {
  readonly style: "qualitative";
  readonly kind: "concrete";
  readonly target: { readonly amount: number; readonly per: "session" | "week" | "month" | "year" };
  readonly sessionsPerWeek: number;
  /** What is counted ("words", "pages"), for display only. */
  readonly unit?: string;
}

/** Qualitative, vague (ADR-0008): sessions a week, each rated 1–10. Logged as done, with a rating. */
export interface VagueQualitativeConfig {
  readonly style: "qualitative";
  readonly kind: "vague";
  readonly sessionsPerWeek: number;
}

/**
 * 1–10 goals (ADR-0009): rated daily or weekly against a target rating. The
 * rating the user gave themselves when the goal was set, if they did, is kept
 * for the growth line (ADR-0028); it never changes the score.
 */
export interface RatingConfig {
  readonly style: "rating";
  readonly cadence: "daily" | "weekly";
  readonly target: number;
  /** Where the user put themselves, 1–10, when the goal was set (ADR-0028). Display only. */
  readonly start?: number;
}

export type StyleConfig =
  | FrequencyConfig
  | NegativeFrequencyConfig
  | ConcreteQualitativeConfig
  | VagueQualitativeConfig
  | RatingConfig;

/** What a check-in holds, by style. `null` clears a day back to unknown. */
export type CheckInValue =
  | { readonly count: number }
  | { readonly amount: number }
  | { readonly done: boolean; readonly rating?: number }
  | { readonly rating: number }
  | null;

/** One check-in row: never edited; for each day the newest wins (ADR-0003). */
export interface CheckIn {
  readonly id: string;
  readonly day: Day;
  readonly value: CheckInValue;
  readonly loggedAt: string;
}

/** Common to every dated version (ADR-0005). */
export interface Versioned {
  readonly effectiveOn: Day;
  readonly recordedAt: string;
  readonly id: string;
  readonly retired?: boolean;
  /** Why it changed: required at a meeting and to retire, optional otherwise. Not used in scoring. */
  readonly reason?: string;
}

export interface CategoryVersion extends Versioned {
  readonly level: Level;
  /** The weight of the category's pooled tasks line; Medium by default (ADR-0011). */
  readonly tasksPriority?: Priority;
}

export interface GoalVersion extends Versioned {
  readonly categoryId: string;
  readonly priority: Priority;
  readonly elevated?: boolean;
  readonly config: StyleConfig;
}

export interface CategoryInput {
  readonly id: string;
  readonly versions: readonly CategoryVersion[];
}

export interface GoalInput {
  readonly id: string;
  readonly versions: readonly GoalVersion[];
  readonly checkIns: readonly CheckIn[];
}

/** A task as it stands for the quarter being scored (ADR-0011). */
export interface TaskInput {
  readonly id: string;
  readonly categoryId: string;
  readonly priority: Priority;
  /** With none, the deadline is the end of the quarter. */
  readonly dueOn?: Day;
  readonly doneOn?: Day;
}
