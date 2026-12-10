/**
 * The onboarding's guided goals (ADR-0018): the areas one at a time, each
 * with a short free-write, then one to three goals pulled out of it. The
 * style is picked by a plain question, not by its name, and before a goal
 * is saved Waystone says what scoring 100 would take. Pure: no DOM.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Day } from "../data/types.ts";
import { reportDay as longDay } from "./report.ts";
import type { StyleChoice } from "./styles.ts";

/** The free-write answers are kept under this bucket, so they go in the report with the rest. */
export const AREA_BUCKET = "area-goals";

/** The free-write that starts each area. */
export function areaPrompt(area: string, planYear: number | string): string {
  return `What would make ${planYear} a great year for ${area}?`;
}

/** "Area 2 of 5". */
export const areaProgress = (index: number, total: number) => `Area ${index + 1} of ${total}`;

/** How many goals an area is nudged towards. More can be added; this is a suggestion. */
export const GOALS_PER_AREA = { fewest: 1, most: 3 } as const;

/** The quiet line under an area's goals, by how many it has. */
export function goalCountWords(count: number): string {
  if (count === 0) return "Pull one to three goals out of what you wrote. One is plenty.";
  if (count < GOALS_PER_AREA.most) return "Another, if something else stands out. Small is good.";
  if (count === GOALS_PER_AREA.most) return "That's three. You can add more, but a short list is easier to keep.";
  return `That's ${count}. You can keep them all, but fewer tend to get done.`;
}

/**
 * The plain question that picks a goal's style: each answer opens the goal
 * form with the styles that fit it. "Judged by feel" has two.
 */
export const GOAL_QUESTIONS: readonly { readonly question: string; readonly choices: readonly StyleChoice[] }[] = [
  { question: "Something you do regularly?", choices: ["frequency"] },
  { question: "Something to do less of?", choices: ["negative-frequency"] },
  { question: "A finish line you can measure?", choices: ["concrete"] },
  { question: "Hard to measure, judged by feel?", choices: ["vague", "rating"] },
  { question: "A one-off job?", choices: ["task"] },
];

/** A goal as the form or the plan has it: a scored style, or a one-off task. */
export type Scored = { readonly config: StyleConfig } | { readonly task: { readonly dueOn: Day | null } };

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${number(n)} times`);
const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const every = (per: string) => (per === "quarter" ? "across the quarter" : `every ${per} of the quarter`);

/**
 * What scoring 100 means for a goal, in plain words:
 * "100 = Running 3 times a week, every week of the quarter."
 * Follows the scoring rules (ADR-0007, ADR-0008, ADR-0009, ADR-0011).
 */
export function whatHundredMeans(name: string, goal: Scored): string {
  const what = name.trim() || "it";
  if ("task" in goal) {
    const by = goal.task.dueOn ? longDay(goal.task.dueOn) : "the end of the quarter";
    return `100 = ${what} done by ${by}. A few days late still earns 75.`;
  }
  const config = goal.config;
  switch (config.style) {
    case "frequency":
      return `100 = ${what} ${times(config.times)} a ${config.per}, ${every(config.per)}.`;
    case "negative-frequency":
      if (config.limit === 0) return `100 = no ${what} at all, ${every(config.per)}. One slip in a ${config.per} scores 0 for it.`;
      return `100 = ${what} no more than ${times(config.limit)} a ${config.per}, ${every(config.per)}. Twice the limit scores 0.`;
    case "qualitative": {
      const sessions = `${number(config.sessionsPerWeek)} session${config.sessionsPerWeek === 1 ? "" : "s"} a week`;
      if (config.kind === "vague") return `100 = ${sessions} of ${what}, every week of the quarter, each one rated 10 out of 10.`;
      const unit = config.unit?.trim() ? ` ${config.unit.trim()}` : "";
      const target = `${number(config.target.amount)}${unit} a ${config.target.per}`;
      const weekly = config.target.per === "week" ? "" : `, about ${number(Math.round(concreteTargets(config).weekly))}${unit} a week`;
      return `100 = ${target} over ${sessions}${weekly}, every week of the quarter.`;
    }
    case "rating":
      return `100 = ${what} rated ${config.target} or more on average, rated every ${config.cadence === "daily" ? "day" : "week"} of the quarter.`;
  }
}
