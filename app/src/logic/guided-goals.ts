/**
 * The onboarding's guided goals (ADR-0018, ADR-0026, ADR-0028): the areas
 * one at a time, one screen each. At the top, one small optional field,
 * picturing it; below, the goals. A goal is one typed sentence, then one of
 * six cards, then only that card's blanks as a fill-in sentence ("Gym [3]
 * times a [week]"). An area can have none and simply be watched (ADR-0020).
 * Priority and Elevate wait for their own screens, after the focus. Before
 * a goal is saved Waystone says what scoring 100 would take.
 * The words are in `content/interface/onboarding.txt`. Pure: no DOM.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import type { Day } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { RATING_TARGET, cleanRating, ratingConfig, ratingTarget } from "./rating-goals.ts";
import { reportDay as longDay } from "./report.ts";
import type { StyleChoice } from "./styles.ts";

const t = copyFrom("interface/onboarding.txt");

/** The free-write answers are kept under this bucket, so they go in the report with the rest. */
export const AREA_BUCKET = "area-goals";

/** The one small, optional field at the top of each area's screen: picture it. */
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

/** How an area with no goal is shown. Read once; screens ask as they draw. */
export const WATCHING = t("goals.watching");

/** The quiet line under an area's goals, by how many it has. */
export function goalCountWords(count: number): string {
  if (count === 0) return t("goals.count-none");
  if (count === GOALS_PER_AREA.suggested) return t("goals.count-one");
  return t("goals.count-many", { count });
}

/**
 * The six goal cards (ADR-0028), always in this order, each with a plain
 * name and one example, and the tracking style it sets. No style's own name
 * is shown. The icon is chosen by `key` on the screen. The words are read
 * when they are used.
 */
export type CardKey = "often" | "less" | "number" | "show-up" | "rate" | "done";

export interface GoalCard {
  readonly key: CardKey;
  readonly choice: StyleChoice;
  readonly name: string;
  readonly example: string;
}

const card = (key: CardKey, choice: StyleChoice, name: () => string, example: () => string): GoalCard => ({
  key,
  choice,
  get name() {
    return name();
  },
  get example() {
    return example();
  },
});

export const GOAL_CARDS: readonly GoalCard[] = [
  card("often", "frequency", () => t("area-goals.card-often"), () => t("area-goals.card-often-example")),
  card("less", "negative-frequency", () => t("area-goals.card-less"), () => t("area-goals.card-less-example")),
  card("number", "concrete", () => t("area-goals.card-number"), () => t("area-goals.card-number-example")),
  card("show-up", "vague", () => t("area-goals.card-show-up"), () => t("area-goals.card-show-up-example")),
  card("rate", "rating", () => t("area-goals.card-rate"), () => t("area-goals.card-rate-example")),
  card("done", "task", () => t("area-goals.card-done"), () => t("area-goals.card-done-example")),
];

/**
 * What a card's fill-in sentence holds: only the one or two blanks its card
 * needs, each with a sensible default. `count` is the card's main number
 * (times, the limit, the amount, sessions); the rest belong to one card each.
 */
export interface CardValues {
  readonly count: number;
  readonly per: string;
  readonly unit: string;
  readonly sessions: number;
  readonly cadence: "daily" | "weekly";
  /** "Rate how I did": where the user puts themselves now, or null if skipped. */
  readonly start: number | null;
  /** "Just get it done": by when, or null for the quarter's end. */
  readonly dueOn: Day | null;
}

const BLANK: CardValues = { count: 3, per: "week", unit: "", sessions: 3, cadence: "weekly", start: null, dueOn: null };

/** The blanks a card starts with: "Gym [3] times a [week]". */
export function cardDefaults(key: CardKey): CardValues {
  switch (key) {
    case "often":
      return { ...BLANK, count: 3, per: "week" };
    case "less":
      return { ...BLANK, count: 2, per: "week" };
    case "number":
      return { ...BLANK, count: 500, unit: "words", sessions: 4 };
    case "show-up":
      return { ...BLANK, count: 3 };
    case "rate":
      return { ...BLANK, cadence: "weekly" };
    case "done":
      return BLANK;
  }
}

/** The periods a card's blank can hold, for the two cards that have one. */
export const CARD_PERIODS: Readonly<Partial<Record<CardKey, readonly string[]>>> = {
  often: ["day", "week", "month"],
  less: ["day", "week", "month", "quarter"],
};

const whole = (n: number, min: number, max = Number.POSITIVE_INFINITY, fallback = min) => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback);
const periodOf = <P extends string>(key: CardKey, per: string): P => ((CARD_PERIODS[key] ?? []).includes(per) ? per : "week") as P;

/**
 * The goal a filled-in card makes. Anything out of range is corrected
 * quietly: rounded to whole numbers, sessions kept to 1–7 a week, a rating
 * to 1–10 (ADR-0028).
 */
export function cardGoal(key: CardKey, values: CardValues): Scored {
  switch (key) {
    case "often":
      return { config: { style: "frequency", times: whole(values.count, 1), per: periodOf(key, values.per) } };
    case "less":
      return { config: { style: "negative-frequency", limit: whole(values.count, 0), per: periodOf(key, values.per) } };
    case "number": {
      const unit = values.unit.trim();
      return { config: { style: "qualitative", kind: "concrete", target: { amount: whole(values.count, 1), per: "session" }, sessionsPerWeek: whole(values.sessions, 1, 7, 3), ...(unit ? { unit } : {}) } };
    }
    case "show-up":
      return { config: { style: "qualitative", kind: "vague", sessionsPerWeek: whole(values.count, 1, 7, 3) } };
    case "rate":
      return { config: ratingConfig(values.cadence, values.start) };
    case "done":
      return { task: { dueOn: values.dueOn } };
  }
}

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

/** The card a goal was made with, and its blanks as they stand, for changing it in place. */
export function cardOf(goal: Scored): { readonly key: CardKey; readonly values: CardValues } {
  if ("task" in goal) return { key: "done", values: { ...cardDefaults("done"), dueOn: goal.task.dueOn } };
  const c = goal.config;
  switch (c.style) {
    case "frequency":
      return { key: "often", values: { ...cardDefaults("often"), count: c.times, per: c.per } };
    case "negative-frequency":
      return { key: "less", values: { ...cardDefaults("less"), count: c.limit, per: c.per } };
    case "qualitative":
      return c.kind === "vague"
        ? { key: "show-up", values: { ...cardDefaults("show-up"), count: c.sessionsPerWeek } }
        : { key: "number", values: { ...cardDefaults("number"), count: c.target.amount, unit: c.unit ?? "", sessions: c.sessionsPerWeek } };
    case "rating":
      return { key: "rate", values: { ...cardDefaults("rate"), cadence: c.cadence, start: c.start ?? null } };
  }
}

/** Under "Where would you put yourself right now?": the target it makes, said plainly. */
export function targetWords(start: number | null): string {
  const target = ratingTarget(start);
  if (cleanRating(start) === null) return t("area-goals.rate-target-default", { target });
  return target === RATING_TARGET.max && cleanRating(start)! + RATING_TARGET.step > RATING_TARGET.max ? t("area-goals.rate-target-top") : t("area-goals.rate-target", { target });
}
