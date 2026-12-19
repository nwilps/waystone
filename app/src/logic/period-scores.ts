/**
 * What a meeting reviews: the areas and goals active in its period, and
 * their tracked scores from the scoring engine (ADR-0006), shaped for the
 * felt scores, the reveal and the report. Pure: the data is passed in.
 */
import type { Span } from "../../../src/scoring/days.ts";
import { weightingVersion } from "../../../src/scoring/history.ts";
import { scoreQuarter } from "../../../src/scoring/rollup.ts";
import type { Category, CheckIn, Goal, StepReached, Task } from "../data/types.ts";
import { currentTask } from "./check-in.ts";
import { isTasksArea } from "./tasks-area.ts";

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

/**
 * The areas and their goals active at some point in the period, named as
 * they were at its end: the ones given felt scores. Never the Tasks area,
 * which has none (ADR-0038).
 */
export function reviewedAreas(categories: readonly Category[], goals: readonly Goal[], span: Span): ReviewedArea[] {
  const goalsIn = goals.flatMap((g) => {
    const v = weightingVersion(g.versions, span);
    return v ? [{ id: g.id, name: v.name, elevated: v.elevated, categoryId: v.categoryId }] : [];
  });
  return categories.flatMap((c) => {
    const v = weightingVersion(c.versions, span);
    if (!v || isTasksArea(c.id)) return [];
    return [{ id: c.id, name: v.name, goals: goalsIn.filter((g) => g.categoryId === c.id).map(({ categoryId: _, ...g }) => g) }];
  });
}

export interface TrackedGoal extends ReviewedGoal {
  /** 0–100 for the rollups; null when nothing was logged. */
  readonly tracked: number | null;
  /** The real percentage, overflow kept (ADR-0007). */
  readonly actual: number | null;
  /** Consistency and volume over the period, weighted by known days, for the styles that have them (ADR-0007, ADR-0008). */
  readonly consistency?: number | null;
  readonly volume?: number | null;
  /** Days the goal was active in the period, and those with nothing logged. */
  readonly activeDays?: number;
  readonly missingDays?: number;
}

export interface TrackedArea {
  readonly id: string;
  readonly name: string;
  readonly tracked: number | null;
  readonly goals: readonly TrackedGoal[];
  /** The pooled tasks line, if the area had tasks (ADR-0011). */
  readonly tasks: number | null;
  /** The Tasks area (ADR-0038): scored from its tasks, never given a felt score. */
  readonly feltless?: boolean;
}

/**
 * An area with no goals and no tasks in the period: watched, not tracked
 * (ADR-0020). It has no tracked score, and that is not a bad score; the
 * rollups leave it out (ADR-0006).
 */
export const isWatched = (area: Pick<TrackedArea, "goals" | "tasks">) => area.goals.length === 0 && area.tasks === null;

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
        const mix = (key: "consistency" | "volume") => {
          const parts = (s?.stretches ?? []).filter((x) => x[key] !== null && x[key] !== undefined && x.knownDays > 0);
          const known = parts.reduce((sum, x) => sum + x.knownDays, 0);
          return known === 0 ? null : parts.reduce((sum, x) => sum + x[key]! * x.knownDays, 0) / known;
        };
        return {
          ...g,
          tracked: s?.score ?? null,
          actual: s?.actual ?? null,
          consistency: mix("consistency"),
          volume: mix("volume"),
          activeDays: (s?.stretches ?? []).reduce((sum, x) => sum + x.days.length, 0),
          missingDays: s?.missingDays.length ?? 0,
        };
      }),
    };
  });
  // The Tasks area, last, only when it had tasks in the period (ADR-0038).
  const tasksArea = input.categories.find((c) => isTasksArea(c.id));
  const generic = tasksArea ? result.categories.get(tasksArea.id) : undefined;
  const tasksLine =
    tasksArea && generic?.tasks
      ? [{ id: tasksArea.id, name: weightingVersion(tasksArea.versions, input.span)!.name, tracked: generic.score, tasks: generic.tasks.score, goals: [], feltless: true }]
      : [];
  return { overall: result.overall, areas: [...areas, ...tasksLine] };
}

/** A period with nothing scored yet (a meeting held before its period began): the areas and goals, no scores. */
export function untracked(categories: readonly Category[], goals: readonly Goal[], span: Span): TrackedScores {
  return {
    overall: null,
    areas: reviewedAreas(categories, goals, span).map((a) => ({ ...a, tracked: null, tasks: null, goals: a.goals.map((g) => ({ ...g, tracked: null, actual: null })) })),
  };
}

/**
 * The moment a meeting's scores are taken: when its reveal was first shown
 * (ADR-0010). The reveal, a return to it, and the report all score the data
 * as it stood then, so a task carried forward or dropped later in the
 * meeting counts in the report exactly as it did at the reveal. Null before
 * the reveal.
 */
export function revealedAt(steps: readonly StepReached[]): string | null {
  return steps.find((s) => s.step === "reveal")?.reachedAt ?? null;
}

/** Items as they stood at `at`: only the versions recorded by then, and only items that had one. */
export function asOf<T extends { readonly versions: readonly { readonly recordedAt: string }[] }>(items: readonly T[], at: string): T[] {
  return items.flatMap((item) => {
    const versions = item.versions.filter((v) => v.recordedAt <= at);
    return versions.length === 0 ? [] : [{ ...item, versions } as T];
  });
}

/** Check-ins logged by `at`. */
export const loggedBy = (checkIns: readonly CheckIn[], at: string) => checkIns.filter((c) => c.loggedAt <= at);
