import { describe, expect, it } from "vitest";
import { copyFrom, copyWords } from "../../../app/src/logic/copy.ts";

/*
 * The shared pieces' words, moved out of the code into
 * `content/interface/shared.txt` (ADR-0027) without a comma changed: each key
 * gives exactly what the code used to write. A space that joined two pieces
 * stayed in the code, so it isn't here.
 */
const PATH = "interface/shared.txt";
const t = copyFrom(PATH);

type Fill = Readonly<Record<string, string | number>>;

const WORDS: readonly (readonly [string, Fill, string])[] = [
  // stepper
  ["stepper.back", {}, "Back"],
  ["stepper.back-to-review", {}, "Back to the review"],
  ["stepper.continue", {}, "Continue"],
  // memory
  ["memory.field-label", {}, "One memory, in a sentence"],
  ["memory.not-on-dashboard", {}, "Not on the dashboard"],
  ["memory.skip", {}, "Skip this one"],
  ["memory.perhaps", { nudge: "a small one" }, "Perhaps a small one."],
  ["memory.count-full", {}, "That's a whole sentence."],
  ["memory.count-one", { left: 1 }, "1 character left."],
  ["memory.count-many", { left: 12 }, "12 characters left."],
  // trajectory
  ["trajectory.vision", {}, "Your 30-year vision"],
  ["trajectory.ten-year", {}, "Your 10-year mark"],
  ["trajectory.five-year", {}, "Your 5-year mark"],
  ["trajectory.why-label", {}, "Why it changed"],
  ["trajectory.why-placeholder", {}, "Why it changed (it goes in the report)"],
  ["trajectory.area-label", { mark: "Your 10-year mark", area: "Garden" }, "Your 10-year mark, for Garden"],
  ["trajectory.lighter", {}, "A line, if one comes to mind"],
  ["trajectory.add-line", { area: "Garden" }, "Add a line for Garden?"],
  ["trajectory.each-area", {}, "And, if you like, a line for each area."],
  ["trajectory.why", {}, "Why"],
  ["trajectory.say-why", {}, "Say why it changed, so the record shows it."],
  // path
  ["path.label", {}, "Today, three stepping stones, the 5-year mark, three more, the 10-year mark, and the 30-year vision beyond"],
  ["path.today", {}, "Today"],
  ["path.five-years", {}, "5 years"],
  ["path.ten-years", {}, "10 years"],
  ["path.thirty-years", {}, "30 years"],
  // stones
  ["stones.label", { number: 2 }, "Stepping stone 2"],
  ["stones.placeholder", {}, "A milestone on the way"],
  ["stones.say-why", {}, "Say why first, so the record shows it."],
  ["stones.today", {}, "Today"],
  ["stones.why", {}, "Why"],
  ["stones.none", {}, "None yet."],
  // stone
  ["stone.report-written", { path: "/tmp/reports/2027 Q1.md" }, "Your report is written: /tmp/reports/2027 Q1.md"],
  ["stone.report-problem", { problem: "The folder is gone." }, "The folder is gone. Waystone keeps its own copy, so nothing is lost."],
  ["stone.report-kept", {}, "Waystone keeps a copy of your report. Choose a folder to write it to."],
  ["stone.choose-folder", {}, "Choose a folder for reports"],
  ["stone.back-to-dashboard", {}, "Back to the dashboard"],
  // faith
  ["faith.question", {}, "Waystone shapes its questions to the way you live. Some of them can turn to spirituality, faith or God. How much of that would you like?"],
  ["faith.none", {}, "Leave it out"],
  ["faith.none-detail", {}, "No spiritual questions."],
  ["faith.spiritual", {}, "Spiritual, not religious"],
  ["faith.spiritual-detail", {}, "Gratitude, meaning, stillness, meditation."],
  ["faith.faith", {}, "Include faith and God"],
  ["faith.faith-detail", {}, "Your relationship with God, prayer, your faith."],
  ["faith.tradition-question", {}, "Would you like questions from a particular tradition?"],
  ["faith.general", {}, "Keep it general"],
  // goal-form
  ["goal-form.priority-high", {}, "High"],
  ["goal-form.priority-medium", {}, "Medium"],
  ["goal-form.priority-low", {}, "Low"],
  ["goal-form.per", { per: "week" }, "a week"],
  ["goal-form.times-label", {}, "Times"],
  ["goal-form.times", {}, "times"],
  ["goal-form.per-label", {}, "Per"],
  ["goal-form.at-most", {}, "At most"],
  ["goal-form.limit-label", {}, "Limit"],
  ["goal-form.amount-label", {}, "Amount"],
  ["goal-form.unit-label", {}, "Unit"],
  ["goal-form.unit-placeholder", {}, "words"],
  ["goal-form.over", {}, ", over"],
  ["goal-form.sessions-label", {}, "Sessions a week"],
  ["goal-form.sessions", {}, "sessions a week"],
  ["goal-form.sessions-rated", {}, "sessions a week, each rated 1 to 10"],
  ["goal-form.rated", {}, "Rated"],
  ["goal-form.cadence-label", {}, "How often"],
  ["goal-form.aiming", {}, ", aiming for"],
  ["goal-form.target-label", {}, "Target rating"],
  ["goal-form.out-of", {}, "out of 10"],
  ["goal-form.name", {}, "Name"],
  ["goal-form.name-placeholder", {}, "Name it"],
  ["goal-form.area", {}, "Area"],
  ["goal-form.due", {}, "Due (optional)"],
  ["goal-form.signal-meaning", {}, "Signals are rated daily and never scored."],
  ["goal-form.tracked-label", {}, "How it's tracked"],
  ["goal-form.tracked-as", {}, "Tracked as"],
  ["goal-form.priority", {}, "Priority"],
  ["goal-form.elevated", {}, "Elevated"],
  ["goal-form.elevated-detail", {}, "Elevated: also counts on its own in the overall score"],
  ["goal-form.from", {}, "From"],
  ["goal-form.why", {}, "Why"],
  ["goal-form.why-placeholder", {}, "Why? (it goes in the next report)"],
  ["goal-form.cancel", {}, "Cancel"],
  ["goal-form.no-name", {}, "Give it a name."],
  ["goal-form.no-start", {}, "Pick the day it starts."],
  ["goal-form.no-why", {}, "Say why, so the record shows it."],
  // report
  ["report.focus-level", { level: "Core" }, "Core, the focus"],
  // felt-slider
  ["felt-slider.word-rough", {}, "rough"],
  ["felt-slider.word-mixed", {}, "mixed"],
  ["felt-slider.word-steady", {}, "steady"],
  ["felt-slider.word-good", {}, "good"],
  ["felt-slider.word-bright", {}, "bright"],
  ["felt-slider.unset", {}, "Move it to where it felt"],
  ["felt-slider.not-set", {}, "Not set yet"],
  ["felt-slider.reading", { word: "good", score: 70 }, "good, 70"],
  ["felt-slider.mark-unset", { label: "Garden" }, "Garden: not set yet"],
  ["felt-slider.mark", { label: "Garden", word: "steady", score: 50 }, "Garden: steady, 50"],
  // time
  ["time.few-minutes", {}, "a few minutes"],
  ["time.minutes", { minutes: 25 }, "about 25 minutes"],
  ["time.an-hour", {}, "about an hour"],
  ["time.hours", { hours: "2½" }, "about 2½ hours"],
  // styles
  ["styles.choice-frequency", {}, "A habit: so many times a day, week or month"],
  ["styles.choice-negative-frequency", {}, "A limit: no more than so many"],
  ["styles.choice-concrete", {}, "An amount: words, pages, minutes"],
  ["styles.choice-vague", {}, "Sessions, each rated for how it went"],
  ["styles.choice-rating", {}, "A 1–10 rating with a target"],
  ["styles.choice-task", {}, "A one-off task"],
  ["styles.choice-signal", {}, "A Signal: rated daily, never scored"],
  ["styles.once", {}, "once"],
  ["styles.twice", {}, "twice"],
  ["styles.times", { count: 4 }, "4 times"],
  ["styles.frequency", { times: "twice", per: "week" }, "twice a week"],
  ["styles.none", { per: "month" }, "none a month"],
  ["styles.at-most", { limit: "2", per: "day" }, "at most 2 a day"],
  ["styles.sessions-one", { sessions: "1" }, "1 session a week"],
  ["styles.sessions-many", { sessions: "3" }, "3 sessions a week"],
  ["styles.vague", { sessions: "3 sessions a week" }, "3 sessions a week, each rated"],
  ["styles.concrete", { amount: "500 pages", per: "session", sessions: "3 sessions a week" }, "500 pages a session, 3 sessions a week"],
  ["styles.rating", { cadence: "daily", target: 8 }, "rated daily, aiming for 8"],
  // inputs
  ["inputs.one-less", { label: "glasses" }, "One less glasses"],
  ["inputs.one-more", { label: "glasses" }, "One more glasses"],
  // a rating goal's growth, and a mark not written (ADR-0028)
  ["stones.mark-missing", { mark: "Your 5-year mark" }, "Your 5-year mark isn't written yet. You can go back and add it, or carry on without it."],
  ["rating.started", { start: 4 }, "You started at 4."],
  ["rating.growth", { start: 4, lately: 6 }, "You started at 4; lately you've been around 6."],
];

describe("the shared pieces' words", () => {
  it.each(WORDS)("[%s] reads as the code used to write it", (key, fill, expected) => {
    expect(t(key, fill)).toBe(expected);
  });

  it("checks every key in the file", () => {
    expect([...copyWords(PATH).keys()].sort()).toEqual(WORDS.map(([key]) => key).sort());
  });
});
