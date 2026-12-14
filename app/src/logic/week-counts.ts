/**
 * This week's plain counts for each goal (ADR-0010, ADR-0015): "3 of 4",
 * "1,200 of 2,000 words". Never a percentage, a score or a quarter total.
 */
import { daysOf, type Day, type Span } from "../../../src/scoring/days.ts";
import { field } from "../../../src/scoring/styles/shared.ts";
import { concretePlan } from "../../../src/scoring/styles/qualitative.ts";
import type { CheckInValue, ConcreteQualitativeConfig, StyleConfig } from "../../../src/scoring/types.ts";
import { copyFrom } from "./copy.ts";
import { weeklyAmount } from "./styles.ts";

const t = copyFrom("interface/everyday.txt");

export interface WeekCount {
  readonly done: number;
  /** This week's target or limit, when the goal has one per week. */
  readonly target: number | null;
  /** 'of' a target to reach, or 'limit' for one not to pass. */
  readonly kind: "of" | "limit" | "rated";
  readonly unit: string;
}

/** A goal's count for one week, from each day's current value. */
export function weekCount(
  config: StyleConfig,
  values: ReadonlyMap<Day, NonNullable<CheckInValue>>,
  week: Span,
): WeekCount {
  const days = daysOf(week);
  const sum = (name: "count" | "amount") => days.reduce((total, day) => total + (field(values.get(day), name) ?? 0), 0);
  switch (config.style) {
    case "frequency": {
      const target = config.per === "day" ? config.times * 7 : config.per === "week" ? config.times : null;
      return { done: sum("count"), target, kind: "of", unit: "" };
    }
    case "negative-frequency": {
      const target = config.per === "day" ? config.limit * 7 : config.per === "week" ? config.limit : null;
      return { done: sum("count"), target, kind: "limit", unit: "" };
    }
    case "qualitative":
      if (config.kind === "concrete") {
        return { done: sum("amount"), target: weeklyTarget(config), kind: "of", unit: config.unit?.trim() ?? "" };
      } else {
        const sessions = days.filter((day) => {
          const value = values.get(day);
          return value !== undefined && "done" in value && value.done;
        }).length;
        return { done: sessions, target: config.sessionsPerWeek, kind: "of", unit: t("week-counts.sessions") };
      }
    case "rating": {
      const rated = days.filter((day) => field(values.get(day), "rating") !== undefined).length;
      // Rated monthly, the values given are the month's (`check-in.ts`).
      return config.cadence === "daily"
        ? { done: rated, target: 7, kind: "rated", unit: "days" }
        : { done: Math.min(rated, 1), target: 1, kind: "rated", unit: config.cadence === "weekly" ? "week" : "month" };
    }
  }
}

/**
 * A number goal's target for the week: as before for one set as sessions a
 * week; for one set by the day or the week (ADR-0028), what the week holds;
 * for a month or a quarter, none, like a habit counted by the month.
 */
function weeklyTarget(config: ConcreteQualitativeConfig): number | null {
  if (config.sessionsPerWeek !== undefined) return weeklyAmount(config);
  const plan = concretePlan(config);
  return plan.per === "week" ? plan.total : plan.per === "day" ? plan.total * 7 : null;
}

const n = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** The count in words: "3 of 4", "1,200 of 2,000 words", "1, limit 2", "rated 5 of 7 days". */
export function formatWeekCount(count: WeekCount): string {
  const unit = count.unit ? ` ${count.unit}` : "";
  if (count.kind === "rated") {
    if (count.unit === "week") return count.done > 0 ? t("week-counts.rated-this-week") : t("week-counts.not-rated-this-week");
    if (count.unit === "month") return count.done > 0 ? t("week-counts.rated-this-month") : t("week-counts.not-rated-this-month");
    return t("week-counts.rated-days", { done: count.done, target: String(count.target) });
  }
  if (count.kind === "limit") {
    return count.target === null ? t("week-counts.limit-this-week", { done: n(count.done) }) : t("week-counts.limit", { done: n(count.done), target: n(count.target) });
  }
  return count.target === null ? t("week-counts.this-week", { done: n(count.done), unit }) : t("week-counts.of", { done: n(count.done), target: n(count.target), unit });
}
