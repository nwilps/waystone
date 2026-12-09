/**
 * What a meeting reviews: the areas and goals active in its period, and
 * their tracked scores from the scoring engine (ADR-0006), shaped for the
 * felt scores, the reveal and the report. Pure: the data is passed in.
 */
import type { Span } from "../../../src/scoring/days.ts";
import { weightingVersion } from "../../../src/scoring/history.ts";
import { scoreQuarter } from "../../../src/scoring/rollup.ts";
import type { Category, CheckIn, Goal, Task } from "../data/types.ts";
import { currentTask } from "./check-in.ts";

export interface ReviewedGoal {
  readonly id: string;
  readonly name: string;
  readonly elevated: boolean;
}

export interface ReviewedArea {
  readonly id: string;
  readonly name: string;
  readonly goals: readonly ReviewedGoal[];
}

/** The areas and their goals active at some point in the period, named as they were at its end. */
export function reviewedAreas(categories: readonly Category[], goals: readonly Goal[], span: Span): ReviewedArea[] {
  const goalsIn = goals.flatMap((g) => {
    const v = weightingVersion(g.versions, span);
    return v ? [{ id: g.id, name: v.name, elevated: v.elevated, categoryId: v.categoryId }] : [];
  });
  return categories.flatMap((c) => {
    const v = weightingVersion(c.versions, span);
    if (!v) return [];
    return [{ id: c.id, name: v.name, goals: goalsIn.filter((g) => g.categoryId === c.id).map(({ categoryId: _, ...g }) => g) }];
  });
}

export interface TrackedGoal extends ReviewedGoal {
  /** 0–100 for the rollups; null when nothing was logged. */
  readonly tracked: number | null;
  /** The real percentage, overflow kept (ADR-0007). */
  readonly actual: number | null;
}

export interface TrackedArea {
  readonly id: string;
  readonly name: string;
  readonly tracked: number | null;
  readonly goals: readonly TrackedGoal[];
  /** The pooled tasks line, if the area had tasks (ADR-0011). */
  readonly tasks: number | null;
}

export interface TrackedScores {
  readonly overall: number | null;
  readonly areas: readonly TrackedArea[];
}

/**
 * The tracked scores for a period. Tasks count if their quarter is one of
 * `quarters` and they weren't dropped.
 */
export function trackedScores(input: {
  readonly span: Span;
  readonly categories: readonly Category[];
  readonly goals: readonly Goal[];
  readonly tasks: readonly Task[];
  readonly checkIns: readonly CheckIn[];
  readonly quarters: readonly string[];
  readonly focusCategoryId?: string | null;
}): TrackedScores {
  const tasks = input.tasks
    .map(currentTask)
    .filter((v) => input.quarters.includes(v.quarter) && v.status !== "dropped")
    .map((v) => ({ id: v.id, categoryId: v.categoryId, priority: v.priority, dueOn: v.dueOn ?? undefined, doneOn: v.doneOn ?? undefined }));
  const result = scoreQuarter({
    period: input.span,
    categories: input.categories,
    goals: input.goals.map((g) => ({ id: g.id, versions: g.versions, checkIns: input.checkIns.filter((c) => c.goalId === g.id) })),
    tasks,
    focusCategoryId: input.focusCategoryId ?? null,
  });
  const areas = reviewedAreas(input.categories, input.goals, input.span).map((area) => {
    const scored = result.categories.get(area.id);
    return {
      id: area.id,
      name: area.name,
      tracked: scored?.score ?? null,
      tasks: scored?.tasks?.score ?? null,
      goals: area.goals.map((g) => {
        const s = result.goals.get(g.id);
        return { ...g, tracked: s?.score ?? null, actual: s?.actual ?? null };
      }),
    };
  });
  return { overall: result.overall, areas };
}

/** A period with nothing scored yet (a meeting held before its period began): the areas and goals, no scores. */
export function untracked(categories: readonly Category[], goals: readonly Goal[], span: Span): TrackedScores {
  return {
    overall: null,
    areas: reviewedAreas(categories, goals, span).map((a) => ({ ...a, tracked: null, tasks: null, goals: a.goals.map((g) => ({ ...g, tracked: null, actual: null })) })),
  };
}
