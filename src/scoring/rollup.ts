import { ELEVATED_WEIGHT, FOCUS_WEIGHT, LEVEL_WEIGHT, PRIORITY_WEIGHT } from "./constants.ts";
import type { Span } from "./days.ts";
import { scoreGoal, type GoalScore } from "./goal.ts";
import { weightingVersion } from "./history.ts";
import { scoreTaskLine } from "./styles/tasks.ts";
import type { CategoryInput, GoalInput, TaskInput } from "./types.ts";

export interface QuarterInput {
  /** The days scored: a quarter by the Thursday rule (`quarterSpan`). */
  readonly period: Span;
  readonly categories: readonly CategoryInput[];
  readonly goals: readonly GoalInput[];
  /** The tasks scored in this quarter. */
  readonly tasks: readonly TaskInput[];
  /** The quarter's focus category, if one was chosen (ADR-0006). */
  readonly focusCategoryId?: string | null;
}


export interface CategoryScore {
  readonly score: number | null;
  /** Its weight in the overall score. */
  readonly weight: number;
  readonly goals: readonly { readonly goalId: string; readonly score: number | null; readonly weight: number }[];
  /** The pooled tasks line, counted as one goal (ADR-0011). */
  readonly tasks: { readonly score: number; readonly weight: number } | null;
}

export interface QuarterScore {
  readonly overall: number | null;
  readonly categories: ReadonlyMap<string, CategoryScore>;
  readonly goals: ReadonlyMap<string, GoalScore>;
  /** Elevated goals' direct parts in the overall score. */
  readonly elevated: readonly { readonly goalId: string; readonly score: number; readonly weight: number }[];
}

/** A weighted average, leaving out parts with no score. Null when nothing is left. */
export function weightedAverage(parts: readonly { score: number | null; weight: number }[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const part of parts) {
    if (part.score === null) continue;
    sum += part.score * part.weight;
    weight += part.weight;
  }
  return weight === 0 ? null : sum / weight;
}

/**
 * The tree of averages (ADR-0006). Goal scores (capped at 100) average into
 * their category, weighted High 3, Medium 2, Low 1, with the category's tasks
 * line as one more goal. Categories average into the overall score, weighted
 * Core 3, Important 2, Light 1, or 4 for the quarter's focus. An Elevated goal
 * also counts directly in the overall score, as its own Core category.
 *
 * Weights come from the versions in effect on the last day each thing was
 * active in the period. Signals are not an input: they are never scored
 * (ADR-0009).
 */
export function scoreQuarter(input: QuarterInput): QuarterScore {
  const { period } = input;
  const goals = new Map<string, GoalScore>();
  const byCategory = new Map<string, { goalId: string; score: number | null; weight: number }[]>();
  const elevated: { goalId: string; score: number; weight: number }[] = [];

  for (const goal of input.goals) {
    const version = weightingVersion(goal.versions, period);
    if (!version) continue;
    const result = scoreGoal(goal, period);
    goals.set(goal.id, result);
    const parts = byCategory.get(version.categoryId) ?? [];
    parts.push({ goalId: goal.id, score: result.score, weight: PRIORITY_WEIGHT[version.priority] });
    byCategory.set(version.categoryId, parts);
    if (version.elevated && result.score !== null) {
      elevated.push({ goalId: goal.id, score: result.score, weight: ELEVATED_WEIGHT });
    }
  }

  const categories = new Map<string, CategoryScore>();
  for (const category of input.categories) {
    const version = weightingVersion(category.versions, period);
    if (!version) continue;
    const goalParts = byCategory.get(category.id) ?? [];
    const taskScore = scoreTaskLine(
      input.tasks.filter((task) => task.categoryId === category.id),
      period,
    );
    const tasks = taskScore === null ? null : { score: taskScore, weight: PRIORITY_WEIGHT[version.tasksPriority ?? "Medium"] };
    categories.set(category.id, {
      score: weightedAverage(tasks ? [...goalParts, tasks] : goalParts),
      weight: input.focusCategoryId === category.id ? FOCUS_WEIGHT : LEVEL_WEIGHT[version.level],
      goals: goalParts,
      tasks,
    });
  }

  const overall = weightedAverage([...categories.values(), ...elevated]);
  return { overall, categories, goals, elevated };
}
