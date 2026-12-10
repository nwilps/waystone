/**
 * The tracking styles as the interface offers them: five goal styles (with
 * qualitative split into its two kinds), tasks (ADR-0011) and Signals
 * (ADR-0009), in plain words.
 */
import { concreteTargets } from "../../../src/scoring/styles/qualitative.ts";
import type { StyleConfig } from "../../../src/scoring/types.ts";

export type StyleChoice = "frequency" | "negative-frequency" | "concrete" | "vague" | "rating" | "task" | "signal";

export const STYLE_CHOICES: readonly { readonly key: StyleChoice; readonly label: string }[] = [
  { key: "frequency", label: "A habit: so many times a day, week or month" },
  { key: "negative-frequency", label: "A limit: no more than so many" },
  { key: "concrete", label: "An amount: words, pages, minutes" },
  { key: "vague", label: "Sessions, each rated for how it went" },
  { key: "rating", label: "A 1–10 rating with a target" },
  { key: "task", label: "A one-off task" },
  { key: "signal", label: "A Signal: rated daily, never scored" },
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

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const a = (per: string) => `a ${per}`;
const number = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** "3 times a week", "at most 2 a week", "500 words a session, 3 sessions a week". */
export function describeConfig(config: StyleConfig): string {
  switch (config.style) {
    case "frequency":
      return `${times(config.times)} ${a(config.per)}`;
    case "negative-frequency":
      return config.limit === 0 ? `none ${a(config.per)}` : `at most ${number(config.limit)} ${a(config.per)}`;
    case "qualitative": {
      const sessions = `${number(config.sessionsPerWeek)} session${config.sessionsPerWeek === 1 ? "" : "s"} a week`;
      if (config.kind === "vague") return `${sessions}, each rated`;
      const unit = config.unit?.trim() || "";
      return `${number(config.target.amount)}${unit ? ` ${unit}` : ""} ${a(config.target.per)}, ${sessions}`;
    }
    case "rating":
      return `rated ${config.cadence}, aiming for ${config.target}`;
  }
}

/** The weekly target a concrete goal implies, rounded for display. */
export function weeklyAmount(config: Extract<StyleConfig, { kind: "concrete" }>): number {
  return Math.round(concreteTargets(config).weekly);
}
