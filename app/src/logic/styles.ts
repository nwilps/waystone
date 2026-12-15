/**
 * The tracking styles as the interface offers them: five goal styles (with
 * qualitative split into its two kinds), tasks (ADR-0011) and Signals
 * (ADR-0009), in plain words.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/shared.txt");

export type StyleChoice = "frequency" | "negative-frequency" | "concrete" | "vague" | "rating" | "task" | "signal";

export const STYLE_CHOICES: readonly { readonly key: StyleChoice; readonly label: string }[] = [
  { key: "frequency", get label() { return t("styles.choice-frequency"); } },
  { key: "negative-frequency", get label() { return t("styles.choice-negative-frequency"); } },
  { key: "concrete", get label() { return t("styles.choice-concrete"); } },
  { key: "vague", get label() { return t("styles.choice-vague"); } },
  { key: "rating", get label() { return t("styles.choice-rating"); } },
  { key: "task", get label() { return t("styles.choice-task"); } },
  { key: "signal", get label() { return t("styles.choice-signal"); } },
];

/** Sensible starting settings for each goal style. */
export function defaultConfig(choice: Exclude<StyleChoice, "task" | "signal">): StyleConfig {
  switch (choice) {
    case "frequency":
      return { style: "frequency", per: "week", times: 3 };
    case "negative-frequency":
      return { style: "negative-frequency", per: "week", limit: 2 };
    case "concrete":
      return { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessionsPerWeek: 3, unit: "words" };
    case "vague":
      return { style: "qualitative", kind: "vague", sessionsPerWeek: 3 };
    case "rating":
      return { style: "rating", cadence: "daily", target: 7 };
  }
}

export function choiceOf(config: StyleConfig): StyleChoice {
  return config.style === "qualitative" ? config.kind : config.style;
}

const times = (n: number) => (n === 1 ? t("styles.once") : n === 2 ? t("styles.twice") : t("styles.times", { count: n }));
const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** "3 times a week", "at most 2 a week", "500 words a session, 3 sessions a week". */
export function describeConfig(config: StyleConfig): string {
  switch (config.style) {
    case "frequency":
      return t("styles.frequency", { times: times(config.times), per: config.per });
    case "negative-frequency":
      return config.limit === 0 ? t("styles.none", { per: config.per }) : t("styles.at-most", { limit: number(config.limit), per: config.per });
    case "qualitative": {
      const unit = config.kind === "concrete" ? config.unit?.trim() || "" : "";
      const amount = config.kind === "concrete" ? `${number(config.target.amount)}${unit ? ` ${unit}` : ""}` : "";
      if (config.kind === "concrete" && config.sessionsPerWeek === undefined) {
        // Set in the onboarding (ADR-0028): so many sessions a period, or a total.
        if (!config.sessions) return t("styles.concrete-total", { amount, per: config.target.per });
        const label = config.sessions.label?.trim() || t("styles.sessions-label");
        return t("styles.concrete-sessions", { amount, count: number(config.sessions.count), sessions: label, per: config.sessions.per });
      }
      const count = number(config.sessionsPerWeek!);
      const sessions = config.sessionsPerWeek === 1 ? t("styles.sessions-one", { sessions: count }) : t("styles.sessions-many", { sessions: count });
      if (config.kind === "vague") return t("styles.vague", { sessions });
      return t("styles.concrete", { amount, per: config.target.per, sessions });
    }
    case "rating":
      return t("styles.rating", { cadence: config.cadence, target: config.target });
  }
}

/** The weekly target a concrete goal implies, rounded for display. */
export function weeklyAmount(config: Extract<StyleConfig, { kind: "concrete" }>): number {
  return Math.round(concreteTargets(config).weekly);
}
