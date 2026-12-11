/**
 * The onboarding's guided goals (ADR-0018, ADR-0026): the areas one at a
 * time, each on two pages. First, picture it: one small field. Then pick one
 * goal, or none: an area can simply be watched for a quarter (ADR-0020). The
 * kind of goal is picked from cards, each with a short name and a real
 * example, not by its tracking style's name; priority is a plain question;
 * and before a goal is saved Waystone says what scoring 100 would take.
 * The words are in `content/interface/onboarding.txt`. Pure: no DOM.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Day, Priority } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { reportDay as longDay } from "./report.ts";
import type { StyleChoice } from "./styles.ts";

const t = copyFrom("interface/onboarding.txt");

/** The free-write answers are kept under this bucket, so they go in the report with the rest. */
export const AREA_BUCKET = "area-goals";

/** The one small field that starts each area: picture it. */
export function areaPrompt(area: string, planYear: number | string): string {
  return `Picture the end of ${planYear}. What is one thing that would tell you ${area} went well?`;
}

/** "Area 2 of 5". */
export const areaProgress = (index: number, total: number) => t("common.area-progress", { number: index + 1, total });

/**
 * How many goals an area is nudged towards to start (ADR-0020): one. None is
 * fine too, and more can be added; this is a suggestion, never a rule.
 */
export const GOALS_PER_AREA = { suggested: 1 } as const;

/** The card that moves on from an area with no goal, and how such an area is shown. Read once; screens ask as they draw. */
export const NO_GOAL_YET = t("goals.no-goal-yet");
export const WATCHING = t("goals.watching");

/** The quiet line under an area's goals, by how many it has. */
export function goalCountWords(count: number): string {
  if (count === 0) return t("goals.count-none");
  if (count === GOALS_PER_AREA.suggested) return t("goals.count-one");
  return t("goals.count-many", { count });
}

/**
 * The kinds of goal, as cards: a short name, a real example, and the
 * tracking styles that fit, which the goal form then offers. "Judged by
 * feel" has two. One-off tasks aren't here: they are added from the
 * dashboard (ADR-0026). The icon is chosen by `key` on the screen. The
 * words are read when they are used.
 */
export const GOAL_KINDS: readonly { readonly key: string; readonly name: string; readonly example: string; readonly choices: readonly StyleChoice[] }[] = [
  { key: "regular", get name() { return t("goals.kind-regular"); }, get example() { return t("goals.kind-regular-example"); }, choices: ["frequency"] },
  { key: "less", get name() { return t("goals.kind-less"); }, get example() { return t("goals.kind-less-example"); }, choices: ["negative-frequency"] },
  { key: "finish", get name() { return t("goals.kind-finish"); }, get example() { return t("goals.kind-finish-example"); }, choices: ["concrete"] },
  { key: "feel", get name() { return t("goals.kind-feel"); }, get example() { return t("goals.kind-feel-example"); }, choices: ["rating", "vague"] },
];

/** Priority, asked plainly (ADR-0026). */
export const priorityQuestion = (area: string) => t("goals.priority-question", { area });
export const PRIORITY_WORDS: readonly { readonly value: Priority; readonly text: string }[] = [
  { value: "Low", get text() { return t("goals.priority-low"); } },
  { value: "Medium", get text() { return t("goals.priority-medium"); } },
  { value: "High", get text() { return t("goals.priority-high"); } },
];

/** A goal as the form or the plan has it: a scored style, or a one-off task. */
export type Scored = { readonly config: StyleConfig } | { readonly task: { readonly dueOn: Day | null } };

const times = (n: number) => (n === 1 ? t("goals.times-once") : n === 2 ? t("goals.times-twice") : t("goals.times-many", { count: number(n) }));
const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const every = (per: string) => (per === "quarter" ? t("goals.every-quarter") : t("goals.every-per", { per }));

/**
 * What scoring 100 means for a goal, in plain words:
 * "100 = Running 3 times a week, every week of the quarter."
 * Follows the scoring rules (ADR-0007, ADR-0008, ADR-0009, ADR-0011).
 */
export function whatHundredMeans(name: string, goal: Scored): string {
  const what = name.trim() || t("goals.hundred-it");
  if ("task" in goal) {
    const by = goal.task.dueOn ? longDay(goal.task.dueOn) : t("goals.hundred-quarter-end");
    return t("goals.hundred-task", { what, by });
  }
  const config = goal.config;
  switch (config.style) {
    case "frequency":
      return t("goals.hundred-frequency", { what, times: times(config.times), per: config.per, every: every(config.per) });
    case "negative-frequency":
      if (config.limit === 0) return t("goals.hundred-none-at-all", { what, every: every(config.per), per: config.per });
      return t("goals.hundred-no-more-than", { what, times: times(config.limit), per: config.per, every: every(config.per) });
    case "qualitative": {
      const count = number(config.sessionsPerWeek);
      const sessions = config.sessionsPerWeek === 1 ? t("goals.sessions-one", { count }) : t("goals.sessions-many", { count });
      if (config.kind === "vague") return t("goals.hundred-vague", { sessions, what });
      const unit = config.unit?.trim() ? ` ${config.unit.trim()}` : "";
      const target = t("goals.amount-a", { amount: `${number(config.target.amount)}${unit}`, per: config.target.per });
      const weekly = config.target.per === "week" ? "" : `, ${t("goals.about-weekly", { amount: `${number(Math.round(concreteTargets(config).weekly))}${unit}` })}`;
      return t("goals.hundred-concrete", { target, sessions, weekly });
    }
    case "rating":
      // The cadence as the unit it repeats in, like a frequency's `per`.
      return t("goals.hundred-rating", { what, target: config.target, cadence: config.cadence === "daily" ? "day" : "week" });
  }
}
