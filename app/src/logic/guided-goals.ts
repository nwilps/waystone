/**
 * The onboarding's guided goals (ADR-0018, ADR-0026): the areas one at a
 * time, each on two pages. First, picture it: one small field. Then pick one
 * goal, or none: an area can simply be watched for a quarter (ADR-0020). The
 * kind of goal is picked from cards, each with a short name and a real
 * example, not by its tracking style's name; priority is a plain question;
 * and before a goal is saved Waystone says what scoring 100 would take.
 * Pure: no DOM.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Day, Priority } from "../data/types.ts";
import { reportDay as longDay } from "./report.ts";
import type { StyleChoice } from "./styles.ts";

/** The free-write answers are kept under this bucket, so they go in the report with the rest. */
export const AREA_BUCKET = "area-goals";

/** The one small field that starts each area: picture it. */
export function areaPrompt(area: string, planYear: number | string): string {
  return `Picture the end of ${planYear}. What is one thing that would tell you ${area} went well?`;
}

/** "Area 2 of 5". */
export const areaProgress = (index: number, total: number) => `Area ${index + 1} of ${total}`;

/**
 * How many goals an area is nudged towards to start (ADR-0020): one. None is
 * fine too, and more can be added; this is a suggestion, never a rule.
 */
export const GOALS_PER_AREA = { suggested: 1 } as const;

/** The card that moves on from an area with no goal, and how such an area is shown. */
export const NO_GOAL_YET = "Just watch it for now";
export const WATCHING = "Watching this quarter";

/** The quiet line under an area's goals, by how many it has. */
export function goalCountWords(count: number): string {
  if (count === 0) return "One goal is plenty, if one stands out. Or none yet: this area can simply be watched for a quarter.";
  if (count === GOALS_PER_AREA.suggested) return "One is plenty to start. You can add more at any quarterly meeting.";
  return `That's ${count}. You can keep them all; starting with fewer tends to last, and more can come at each quarterly meeting.`;
}

/**
 * The kinds of goal, as cards: a short name, a real example, and the
 * tracking styles that fit, which the goal form then offers. "Judged by
 * feel" has two. One-off tasks aren't here: they are added from the
 * dashboard (ADR-0026). The icon is chosen by `key` on the screen.
 */
export const GOAL_KINDS: readonly { readonly key: string; readonly name: string; readonly example: string; readonly choices: readonly StyleChoice[] }[] = [
  { key: "regular", name: "Regular habit", example: "Run 3 times a week", choices: ["frequency"] },
  { key: "less", name: "Do less of", example: "No more than 2 takeout meals a week", choices: ["negative-frequency"] },
  { key: "finish", name: "Finish line", example: "Write 50,000 words", choices: ["concrete"] },
  { key: "feel", name: "Judged by feel", example: "Feel calmer at work, rated daily", choices: ["rating", "vague"] },
];

/** Priority, asked plainly (ADR-0026). */
export const priorityQuestion = (area: string) => `Within ${area}, how much does this one count?`;
export const PRIORITY_WORDS: readonly { readonly value: Priority; readonly text: string }[] = [
  { value: "Low", text: "A little" },
  { value: "Medium", text: "Some" },
  { value: "High", text: "A lot" },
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
