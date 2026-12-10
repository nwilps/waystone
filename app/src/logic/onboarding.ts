/**
 * The onboarding's steps, in order (ADR-0012), and where to pick it up again
 * (ADR-0014). Pure: no DOM, no data access.
 */
import { addDays, quarterOf, type Day } from "../../../src/scoring/days.ts";
import type { StepReached } from "../data/types.ts";

export const DAY_ONE_START = ["profile", "opening"] as const;
export const DAY_ONE_END = ["memories", "felt", "send-off"] as const;
export const DAY_TWO = [
  "day-two",
  "categories",
  "category-felt",
  "levels",
  "vision",
  "ten-year",
  "five-year",
  "stepping-stones",
  "goals",
  "focus",
  "load",
  "review",
] as const;

/**
 * The goals step walks the areas one at a time (ADR-0018), then the Signals.
 * Each page shown is recorded as `goals:N`, so it reopens on the very area.
 */
export const goalsStep = (index: number) => `goals:${index}`;

export function goalsIndex(step: string): number | null {
  const match = /^goals:(\d+)$/.exec(step);
  return match ? Number(match[1]) : null;
}

/**
 * Which page of the goals step to show, out of `pages`: the one it was left
 * on; the first, coming forward from an earlier step; the last, coming back
 * from a later one.
 */
export function goalsPageOf(reached: readonly StepReached[], pages: number): number {
  const last = Math.max(0, pages - 1);
  for (let i = reached.length - 1; i >= 0; i--) {
    const step = reached[i]!.step;
    if (step === "goals") continue;
    const index = goalsIndex(step);
    if (index !== null) return Math.min(index, last);
    return (DAY_TWO as readonly string[]).indexOf(step) > DAY_TWO.indexOf("goals") ? last : 0;
  }
  return 0;
}

/** One step per reflection prompt, so the user comes back to the very prompt they left. */
export const reflectStep = (index: number) => `reflect:${index}`;

export function reflectIndex(step: string): number | null {
  const match = /^reflect:(\d+)$/.exec(step);
  return match ? Number(match[1]) : null;
}

/** Every step of both days, for a day one with `promptCount` prompts. */
export function onboardingSteps(promptCount: number): string[] {
  return [
    ...DAY_ONE_START,
    ...Array.from({ length: promptCount }, (_, i) => reflectStep(i)),
    ...DAY_ONE_END,
    ...DAY_TWO,
  ];
}

export function dayOf(step: string): 1 | 2 {
  return (DAY_TWO as readonly string[]).includes(step) || goalsIndex(step) !== null ? 2 : 1;
}

/**
 * Where an unfinished onboarding reopens: the last step reached. If that step
 * no longer exists (the prompt file lost a prompt in an update), the last
 * prompt that does; with nothing reached, the first step.
 */
export function resumeStep(steps: readonly string[], reached: readonly StepReached[]): string {
  const last = reached.at(-1)?.step;
  if (last === undefined) return steps[0]!;
  if (steps.includes(last)) return last;
  if (goalsIndex(last) !== null) return "goals";
  // The reveal was the last step before the review took its place (ADR-0018).
  if (last === "reveal") return "review";
  if (reflectIndex(last) !== null) {
    const prompts = steps.filter((s) => reflectIndex(s) !== null);
    if (prompts.length > 0) return prompts.at(-1)!;
    return DAY_ONE_END[0];
  }
  return steps[0]!;
}

export function nextStep(steps: readonly string[], step: string): string | null {
  const i = steps.indexOf(step);
  return i >= 0 && i + 1 < steps.length ? steps[i + 1]! : null;
}

export function previousStep(steps: readonly string[], step: string): string | null {
  const i = steps.indexOf(step);
  return i > 0 ? steps[i - 1]! : null;
}

/**
 * How long day one took, in whole minutes: from the first step reached to the
 * first time the send-off was reached. Wall-clock time, breaks included.
 */
export function dayOneMinutes(reached: readonly StepReached[]): number | null {
  const start = reached[0];
  const end = reached.find((r) => r.step === "send-off");
  if (!start || !end) return null;
  return Math.max(0, Math.round((Date.parse(end.reachedAt) - Date.parse(start.reachedAt)) / 60_000));
}

/** "48 minutes", "1 hour", "2 hours 5 minutes". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (hours === 0) return part(rest, "minute");
  return rest === 0 ? part(hours, "hour") : `${part(hours, "hour")} ${part(rest, "minute")}`;
}

export interface OnboardingYears {
  /** The year looked back on, for the words ("2026"), and its days. */
  readonly reviewLabel: string;
  readonly periodStart: Day;
  readonly periodEnd: Day;
  /** The year planned for. */
  readonly planYear: number;
  /** The day the new goals start. */
  readonly planStart: Day;
  /** The first quarter of the plan, 'YYYY-Qn'. */
  readonly firstQuarter: string;
}

/**
 * Which year the onboarding looks back on and plans for. In December (the
 * normal case, Dec 30–31) it reviews this calendar year and plans the next,
 * starting January 1. Begun any other time, it reviews the past twelve months
 * and plans the rest of this year, starting today.
 */
export function onboardingYears(today: Day): OnboardingYears {
  const year = Number(today.slice(0, 4));
  if (today.slice(5, 7) === "12") {
    return {
      reviewLabel: String(year),
      periodStart: `${year}-01-01`,
      periodEnd: `${year}-12-31`,
      planYear: year + 1,
      planStart: `${year + 1}-01-01`,
      firstQuarter: `${year + 1}-Q1`,
    };
  }
  const { year: qYear, quarter } = quarterOf(today);
  return {
    reviewLabel: "the past year",
    periodStart: addDays(today, -365),
    periodEnd: addDays(today, -1),
    planYear: year,
    planStart: today,
    firstQuarter: `${qYear}-Q${quarter}`,
  };
}
