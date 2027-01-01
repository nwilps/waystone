/**
 * The onboarding's steps, in order (ADR-0012, ADR-0026), and where to pick it
 * up again (ADR-0014). Two halves, looking back then looking forward, either
 * in one sitting or split at the halfway point. Pure: no DOM, no data access.
 */
import { addDays, type Day } from "../../../src/scoring/days.ts";
import type { Meeting, StepReached } from "../data/types.ts";
import { quarterKey } from "./check-in.ts";

/** Before the looking back: who you are, the faith question, the cairn, the opening (ADR-0026). */
export const BEFORE = ["profile", "faith", "cairn", "opening"] as const;
/**
 * The first half ends with the year's felt score and the halfway point, one
 * screen that both rests and begins the second half (ADR-0028): an
 * onboarding left there reopens there, so it is the welcome back too.
 */
export const FIRST_HALF_END = ["felt", "halfway"] as const;
/**
 * The second half: looking forward. Levels are explained on their own
 * screen (ADR-0028); the stepping stones run in time, now to five years
 * first, both after the 5-year mark they lead to; ordering the goals and
 * elevating one are optional screens after the focus.
 */
export const SECOND_HALF = [
  "areas-intro",
  "categories",
  "category-felt",
  "levels",
  "direction",
  "vision",
  "toward-ten",
  "ten-year",
  "toward-five",
  "five-year",
  "stones-intro",
  "stones-near",
  "stones-far",
  "goals-intro",
  "area-goals",
  "focus",
  "order",
  "elevate",
  "load",
  "review",
] as const;

/** One step per reflection, so the user comes back to the very one they left. */
export const reflectStep = (index: number) => `reflect:${index}`;

export function reflectIndex(step: string): number | null {
  const match = /^reflect:(\d+)$/.exec(step);
  return match ? Number(match[1]) : null;
}

/** A memory prompt after reflection (or question) `position` (ADR-0024). */
export const memoryStep = (position: number) => `memory:${position}`;

export function memoryIndex(step: string): number | null {
  const match = /^memory:(\d+)$/.exec(step);
  return match ? Number(match[1]) : null;
}

/**
 * A step that pages within itself, one area at a time (the felt scores, the
 * goals): each page shown is recorded as `step:N`, so it reopens on the very
 * page.
 */
export const pageStep = (step: string, page: number) => `${step}:${page}`;

export function pageIndex(step: string, name: string): number | null {
  const match = new RegExp(`^${name}:(\\d+)$`).exec(step);
  return match ? Number(match[1]) : null;
}

/**
 * Which page of `name` to show, out of `pages`: the one it was left on; the
 * first, coming forward from an earlier step; the last, coming back from a
 * later one.
 */
export function pageOf(steps: readonly string[], reached: readonly StepReached[], name: string, pages: number): number {
  const last = Math.max(0, pages - 1);
  const old = RENAMED_PAGES[name];
  for (let i = reached.length - 1; i >= 0; i--) {
    const step = reached[i]!.step;
    if (step === name) continue;
    const index = pageIndex(step, name);
    if (index !== null) return Math.min(index, last);
    const oldIndex = old ? pageIndex(step, old.from) : null;
    if (oldIndex !== null) return Math.min(old!.page(oldIndex), last);
    return steps.indexOf(step) > steps.indexOf(name) ? last : 0;
  }
  return 0;
}

/** Every step of the onboarding, for `promptCount` reflections with memory prompts after those in `spots`. */
export function onboardingSteps(promptCount: number, spots: readonly number[] = []): string[] {
  return [
    ...BEFORE,
    ...Array.from({ length: promptCount }, (_, i) => [reflectStep(i), ...(spots.includes(i) ? [memoryStep(i)] : [])]).flat(),
    ...FIRST_HALF_END,
    ...SECOND_HALF,
  ];
}

/** Which half a step is in: 0 before the looking back begins, 1 looking back, 2 looking forward. */
export function halfOf(step: string): 0 | 1 | 2 {
  const name = step.split(":")[0]!;
  if ((SECOND_HALF as readonly string[]).includes(name)) return 2;
  return (BEFORE as readonly string[]).slice(0, 3).includes(name) ? 0 : 1;
}

/** Steps of the onboarding before a redesign, and where each one now carries on. */
const RENAMED: Readonly<Record<string, string>> = {
  "send-off": "halfway",
  // The second half's own first screen joined the halfway point (ADR-0028).
  "day-two": "halfway",
  "second-half": "halfway",
  // Levels, explained, joined the levels (ADR-0028).
  "levels-intro": "levels",
  memories: "felt",
  // The stones now begin with now to five years (ADR-0028).
  "stepping-stones": "stones-near",
  // The goals were two pages an area; now one screen an area (ADR-0028).
  goals: "area-goals",
  // The reveal was the last step before the review took its place (ADR-0018).
  reveal: "review",
};

/** Paged steps renamed since, and how an old page number maps to the new one. */
const RENAMED_PAGES: Readonly<Record<string, { readonly from: string; readonly page: (old: number) => number }>> = {
  // Two pages an area (picture it, then the goal) became one.
  "area-goals": { from: "goals", page: (old) => Math.floor(old / 2) },
};

/**
 * Where an unfinished onboarding reopens: the last step reached. A page of a
 * paged step reopens that step; a step renamed since carries on at its new
 * name; a reflection or memory prompt that no longer exists (the faith
 * preference changed) falls back to the last reflection there is; with
 * nothing reached, the first step.
 */
export function resumeStep(steps: readonly string[], reached: readonly StepReached[]): string {
  const last = reached.at(-1)?.step;
  if (last === undefined) return steps[0]!;
  if (steps.includes(last)) return last;
  const name = last.split(":")[0]!;
  if (name !== last && steps.includes(name)) return name;
  const renamed = RENAMED[last] ?? RENAMED[name];
  if (renamed && steps.includes(renamed)) return renamed;
  if (reflectIndex(last) !== null || memoryIndex(last) !== null) {
    const index = reflectIndex(last) ?? memoryIndex(last)!;
    const prompts = steps.filter((s) => reflectIndex(s) !== null);
    if (prompts.length > 0) return prompts[Math.min(index, prompts.length - 1)]!;
    return FIRST_HALF_END[0];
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
 * The first quarter of a plan beginning on `planStart` (ADR-0039): the one its
 * week belongs to by the Thursday rule or the calendar's, whichever is later.
 * They differ only when a quarter's first days are a Friday, Saturday or
 * Sunday: that week closes the quarter before, and a plan that has just begun
 * has no quarter before it. January 1st, 2027, a Friday, gives 2027-Q1.
 */
export function firstQuarterFrom(planStart: Day): string {
  const byWeek = quarterKey(planStart);
  const byCalendar = `${planStart.slice(0, 4)}-Q${Math.floor((Number(planStart.slice(5, 7)) - 1) / 3) + 1}`;
  return byWeek > byCalendar ? byWeek : byCalendar;
}

/**
 * The quarter Waystone's history starts with: the first of the plan made at
 * the first meeting (ADR-0039). No task is filed, and no meeting offered, for
 * a quarter before it. The plan begins the day after the period that meeting
 * looked back on. Null before the first meeting.
 */
export function firstQuarter(meetings: readonly Pick<Meeting, "kind" | "periodEnd" | "startedAt">[]): string | null {
  const first = meetings.filter((m) => m.kind === "yearly").sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1))[0];
  return first ? firstQuarterFrom(addDays(first.periodEnd, 1)) : null;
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
      firstQuarter: firstQuarterFrom(`${year + 1}-01-01`),
    };
  }
  return {
    reviewLabel: "the past year",
    periodStart: addDays(today, -365),
    periodEnd: addDays(today, -1),
    planYear: year,
    planStart: today,
    firstQuarter: firstQuarterFrom(today),
  };
}
