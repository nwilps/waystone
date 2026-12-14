import { describe } from "vitest";
import { checkWords, type Row } from "./words.ts";

/*
 * The shared pieces' words, in `content/interface/shared.txt` (ADR-0027).
 * The words are Noah's to change, so each row names a key and the
 * placeholders the code fills it with, never the sentence: see `words.ts`.
 */

const WORDS: readonly Row[] = [
  // stepper
  ["stepper.back", {}],
  ["stepper.back-to-review", {}],
  ["stepper.continue", {}],
  // memory
  ["memory.field-label", {}],
  ["memory.perhaps", { nudge: "a small one" }],
  ["memory.count", { count: 42, limit: 240 }],
  // trajectory
  ["trajectory.vision", {}],
  ["trajectory.ten-year", {}],
  ["trajectory.five-year", {}],
  ["trajectory.why-label", {}],
  ["trajectory.why-placeholder", {}],
  ["trajectory.area-line", { area: "Health", text: "Strong enough to carry the shopping" }],
  ["trajectory.why", {}],
  ["trajectory.say-why", {}],
  // path
  // stones
  ["stones.label", { number: 2 }],
  ["stones.placeholder", {}],
  ["stones.say-why", {}],
  ["stones.today", {}],
  ["stones.why", {}],
  ["stones.none", {}],
  // stone
  ["stone.report-written", { path: "/tmp/reports/2027 Q1.md" }],
  ["stone.report-problem", { problem: "The folder is gone." }],
  ["stone.report-kept", {}],
  ["stone.choose-folder", {}],
  ["stone.back-to-dashboard", {}],
  // faith
  ["faith.question", {}],
  ["faith.none", {}],
  ["faith.none-detail", {}],
  ["faith.spiritual", {}],
  ["faith.spiritual-detail", {}],
  ["faith.faith", {}],
  ["faith.faith-detail", {}],
  ["faith.tradition-question", {}],
  ["faith.general", {}],
  // goal-form
  ["goal-form.priority-high", {}],
  ["goal-form.priority-medium", {}],
  ["goal-form.priority-low", {}],
  ["goal-form.per", { per: "week" }],
  ["goal-form.times-label", {}],
  ["goal-form.times", {}],
  ["goal-form.per-label", {}],
  ["goal-form.at-most", {}],
  ["goal-form.limit-label", {}],
  ["goal-form.amount-label", {}],
  ["goal-form.unit-label", {}],
  ["goal-form.unit-placeholder", {}],
  ["goal-form.over", {}],
  ["goal-form.sessions-label", {}],
  ["goal-form.sessions", {}],
  ["goal-form.sessions-rated", {}],
  ["goal-form.rated", {}],
  ["goal-form.cadence-label", {}],
  ["goal-form.aiming", {}],
  ["goal-form.target-label", {}],
  ["goal-form.out-of", {}],
  ["goal-form.name", {}],
  ["goal-form.name-placeholder", {}],
  ["goal-form.area", {}],
  ["goal-form.due", {}],
  ["goal-form.signal-meaning", {}],
  ["goal-form.tracked-label", {}],
  ["goal-form.tracked-as", {}],
  ["goal-form.priority", {}],
  ["goal-form.elevated", {}],
  ["goal-form.elevated-detail", {}],
  ["goal-form.from", {}],
  ["goal-form.why", {}],
  ["goal-form.why-placeholder", {}],
  ["goal-form.cancel", {}],
  ["goal-form.no-name", {}],
  ["goal-form.no-start", {}],
  ["goal-form.no-why", {}],
  // report
  ["report.focus-level", { level: "Core" }],
  // felt-slider
  ["led-gauge.not-set", {}],
  ["led-gauge.reading", { value: 7, max: 10 }],
  ["felt-slider.word-rough", {}],
  ["felt-slider.word-mixed", {}],
  ["felt-slider.word-steady", {}],
  ["felt-slider.word-good", {}],
  ["felt-slider.word-bright", {}],
  ["felt-slider.unset", {}],
  ["felt-slider.not-set", {}],
  ["felt-slider.reading", { word: "good", score: 70 }],
  ["felt-slider.mark-unset", { label: "Garden" }],
  ["felt-slider.mark", { label: "Garden", word: "steady", score: 50 }],
  // time
  ["time.few-minutes", {}],
  ["time.minutes", { minutes: 25 }],
  ["time.an-hour", {}],
  ["time.hours", { hours: "2½" }],
  // styles
  ["styles.choice-frequency", {}],
  ["styles.choice-negative-frequency", {}],
  ["styles.choice-concrete", {}],
  ["styles.choice-vague", {}],
  ["styles.choice-rating", {}],
  ["styles.choice-task", {}],
  ["styles.choice-signal", {}],
  ["styles.once", {}],
  ["styles.twice", {}],
  ["styles.times", { count: 4 }],
  ["styles.frequency", { times: "twice", per: "week" }],
  ["styles.none", { per: "month" }],
  ["styles.at-most", { limit: "2", per: "day" }],
  ["styles.sessions-one", { sessions: "1" }],
  ["styles.sessions-many", { sessions: "3" }],
  ["styles.vague", { sessions: "3 sessions a week" }],
  ["styles.concrete", { amount: "500 pages", per: "session", sessions: "3 sessions a week" }],
  ["styles.concrete-sessions", { amount: "5 miles", count: "6", sessions: "runs", per: "month" }],
  ["styles.concrete-total", { amount: "100 pushups", per: "day" }],
  ["styles.sessions-label", {}],
  ["styles.rating", { cadence: "daily", target: 8 }],
  // inputs
  ["inputs.one-less", { label: "glasses" }],
  ["inputs.one-more", { label: "glasses" }],
  // a rating goal's growth, and a mark not written (ADR-0028)
  ["stones.mark-missing", { mark: "Your 5-year mark" }],
  ["rating.started", { start: 4 }],
  ["rating.growth", { start: 4, lately: 6 }],
];

describe("the shared pieces' words", () => {
  checkWords("interface/shared.txt", WORDS);
});
