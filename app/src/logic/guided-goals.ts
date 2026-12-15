/**
 * The onboarding's guided goals (ADR-0018, ADR-0026, ADR-0028): the areas
 * one at a time, one screen each, with its goals. A goal is one of six
 * cards, one short row each in a single column; opening a card shows its
 * name and only that card's blanks as a fill-in sentence ("Gym [3] times a
 * [week]"). An area can have none and simply be watched (ADR-0020).
 * Priority and Elevate wait for their own screens, after the focus.
 * The words are in `content/interface/onboarding.txt`. Pure: no DOM.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { ConcretePeriod, ConcreteQualitativeConfig, RatingConfig, StyleConfig } from "../../../src/scoring/types.ts";
import type { Day } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { longDate as longDay } from "./dates-format.ts";
import { ratingConfig } from "./rating-goals.ts";
import type { StyleChoice } from "./styles.ts";

const t = copyFrom("interface/onboarding.txt");

/** "Area 2 of 5". */
export const areaProgress = (index: number, total: number) => t("common.area-progress", { number: index + 1, total });

/** How an area with no goal is shown. Read once; screens ask as they draw. */
export const WATCHING = t("goals.watching");

/**
 * The six goal cards (ADR-0028), always in this order, each with a plain
 * name and the tracking style it sets. No style's own name is shown. The
 * icon is chosen by `key` on the screen. The words are read when they are used.
 */
export type CardKey = "often" | "less" | "number" | "show-up" | "rate" | "done";

export interface GoalCard {
  readonly key: CardKey;
  readonly choice: StyleChoice;
  readonly name: string;
  /** A short example, dimmed under the name (restored in the fourth round). */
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
 * What a card's fill-in sentence holds: only the blanks its card needs,
 * each with a sensible default. `count` is the card's main number (times,
 * the limit, the amount, sessions) and `per` its period; the rest belong to
 * one card each.
 */
export interface CardValues {
  readonly count: number;
  readonly per: string;
  readonly unit: string;
  /** "Hit a number", per session: how many sessions, per what, and what a session is called. */
  readonly sessions: number;
  readonly sessionsPer: string;
  readonly sessionsLabel: string;
  readonly cadence: RatingConfig["cadence"];
  /** "Rate how I did": where the user puts themselves now, or null for a goal saved without one. */
  readonly start: number | null;
  /** "Just get it done": by when, or null for the quarter's end. */
  readonly dueOn: Day | null;
}

/** Where the slider starts for "Rate how I did" (ADR-0028, 2026-12-14). */
export const RATING_START = 6;

const BLANK: CardValues = { count: 3, per: "week", unit: "", sessions: 3, sessionsPer: "week", sessionsLabel: "", cadence: "weekly", start: RATING_START, dueOn: null };

/** The blanks a card starts with: "Gym [3] times a [week]". */
export function cardDefaults(key: CardKey): CardValues {
  switch (key) {
    case "often":
      return { ...BLANK, count: 3, per: "week" };
    case "less":
      return { ...BLANK, count: 2, per: "week" };
    case "number":
      return { ...BLANK, count: 500, per: "session", unit: "words", sessions: 4, sessionsPer: "week", sessionsLabel: t("area-goals.number-sessions-default") };
    case "show-up":
      return { ...BLANK, count: 3 };
    case "rate":
      return { ...BLANK, cadence: "weekly" };
    case "done":
      return BLANK;
  }
}

/** The periods a card's blank can hold, for the cards that have one. */
export const CARD_PERIODS: Readonly<Partial<Record<CardKey, readonly string[]>>> = {
  often: ["day", "week", "month", "quarter"],
  less: ["day", "week", "month", "quarter"],
  number: ["session", "day", "week", "month", "quarter"],
};

/** "Hit a number", per session: the periods its sessions are counted in. */
export const SESSION_PERIODS: readonly ConcretePeriod[] = ["day", "week", "month", "quarter"];

/**
 * The most sessions a period can hold: a check-in is one amount a day, so
 * one session a day at most (a month here is at least 4 whole weeks, a
 * quarter 13).
 */
export const MOST_SESSIONS: Readonly<Record<ConcretePeriod, number>> = { day: 1, week: 7, month: 28, quarter: 91 };

/** How often a rating goal is rated, in the dropdown's order. */
export const CADENCES: readonly RatingConfig["cadence"][] = ["daily", "weekly", "monthly"];

const whole = (n: number, min: number, max = Number.POSITIVE_INFINITY, fallback = min) => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback);
const periodOf = <P extends string>(options: readonly string[] | undefined, per: string, fallback = "week"): P => ((options ?? []).includes(per) ? per : fallback) as P;

/**
 * "Hit a number" (ADR-0028, 2026-12-14): an amount per session and so many
 * sessions a period ("500 words per session, 4 sessions a week"), or a total
 * for a period in any number of sessions ("100 pushups per day").
 */
function numberGoal(values: CardValues): ConcreteQualitativeConfig {
  const unit = values.unit.trim();
  const amount = whole(values.count, 1);
  const per = periodOf<"session" | ConcretePeriod>(CARD_PERIODS.number, values.per, "session");
  const base = { style: "qualitative", kind: "concrete", ...(unit ? { unit } : {}) } as const;
  if (per !== "session") return { ...base, target: { amount, per } };
  const sessionsPer = periodOf<ConcretePeriod>(SESSION_PERIODS, values.sessionsPer);
  const label = values.sessionsLabel.trim();
  const sessions = { count: whole(values.sessions, 1, MOST_SESSIONS[sessionsPer], Math.min(3, MOST_SESSIONS[sessionsPer])), per: sessionsPer, ...(label ? { label } : {}) };
  return { ...base, target: { amount, per: "session" }, sessions };
}

/**
 * The goal a filled-in card makes. Anything out of range is corrected
 * quietly: rounded to whole numbers, sessions kept to what their period can
 * hold, a rating to 1–10 (ADR-0028).
 */
export function cardGoal(key: CardKey, values: CardValues): Scored {
  switch (key) {
    case "often":
      return { config: { style: "frequency", times: whole(values.count, 1), per: periodOf(CARD_PERIODS.often, values.per) } };
    case "less":
      return { config: { style: "negative-frequency", limit: whole(values.count, 0), per: periodOf(CARD_PERIODS.less, values.per) } };
    case "number":
      return { config: numberGoal(values) };
    case "show-up":
      return { config: { style: "qualitative", kind: "vague", sessionsPerWeek: whole(values.count, 1, 7, 3) } };
    case "rate":
      return { config: ratingConfig(periodOf(CADENCES, values.cadence, "weekly"), values.start) };
    case "done":
      return { task: { dueOn: values.dueOn } };
  }
}

/** A goal as the form or the plan has it: a scored style, or a one-off task. */
export type Scored = { readonly config: StyleConfig } | { readonly task: { readonly dueOn: Day | null } };

const times = (n: number) => (n === 1 ? t("goals.times-once") : n === 2 ? t("goals.times-twice") : t("goals.times-many", { count: number(n) }));
const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const RATED_EVERY: Readonly<Record<RatingConfig["cadence"], string>> = { daily: "day", weekly: "week", monthly: "month" };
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
      if (config.kind === "concrete" && config.sessionsPerWeek === undefined) {
        const unit = config.unit?.trim() ? ` ${config.unit.trim()}` : "";
        const target = t("goals.amount-a", { amount: `${number(config.target.amount)}${unit}`, per: config.target.per });
        if (!config.sessions) return t("goals.hundred-concrete-total", { target, every: every(config.target.per) });
        const sessions = t("goals.sessions-per", { count: number(config.sessions.count), sessions: config.sessions.label?.trim() || t("goals.sessions-label"), per: config.sessions.per });
        return t("goals.hundred-concrete-sessions", { target, sessions, every: every(config.sessions.per) });
      }
      const count = number(config.sessionsPerWeek!);
      const sessions = config.sessionsPerWeek === 1 ? t("goals.sessions-one", { count }) : t("goals.sessions-many", { count });
      if (config.kind === "vague") return t("goals.hundred-vague", { sessions, what });
      const unit = config.unit?.trim() ? ` ${config.unit.trim()}` : "";
      const target = t("goals.amount-a", { amount: `${number(config.target.amount)}${unit}`, per: config.target.per });
      const weekly = config.target.per === "week" ? "" : `, ${t("goals.about-weekly", { amount: `${number(Math.round(concreteTargets(config).weekly))}${unit}` })}`;
      return t("goals.hundred-concrete", { target, sessions, weekly });
    }
    case "rating":
      // The cadence as the unit it repeats in, like a frequency's `per`.
      return t("goals.hundred-rating", { what, target: config.target, cadence: RATED_EVERY[config.cadence] });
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
      return c.kind === "vague" ? { key: "show-up", values: { ...cardDefaults("show-up"), count: c.sessionsPerWeek } } : { key: "number", values: numberValues(c) };
    case "rating":
      return { key: "rate", values: { ...cardDefaults("rate"), cadence: c.cadence, start: c.start ?? null } };
  }
}

/** A "Hit a number" goal back into its blanks; one saved as sessions a week (before 2026-12-14) as near as the card can say it. */
function numberValues(c: ConcreteQualitativeConfig): CardValues {
  const values = { ...cardDefaults("number"), count: c.target.amount, unit: c.unit ?? "" };
  if (c.sessionsPerWeek !== undefined) {
    return c.target.per === "session" ? { ...values, per: "session", sessions: c.sessionsPerWeek, sessionsPer: "week" } : { ...values, per: periodOf(CARD_PERIODS.number, c.target.per) };
  }
  if (!c.sessions) return { ...values, per: c.target.per };
  return { ...values, per: "session", sessions: c.sessions.count, sessionsPer: c.sessions.per, sessionsLabel: c.sessions.label ?? "" };
}
