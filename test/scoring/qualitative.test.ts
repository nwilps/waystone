import { describe, expect, it } from "vitest";
import {
  CONCRETE_CONSISTENCY_SHARE,
  CONCRETE_POOLED_SHARE,
  VAGUE_RATING_SHARE,
  VAGUE_SESSIONS_SHARE,
} from "../../src/scoring/constants.ts";
import { concreteTargets, concreteWeek, scoreConcrete, scoreVague, vagueWeek } from "../../src/scoring/styles/qualitative.ts";
import type { ConcreteQualitativeConfig, VagueQualitativeConfig } from "../../src/scoring/types.ts";
import { addDays } from "../../src/scoring/days.ts";
import { context, Q2, WEEK } from "./support.ts";

const fourByFiveHundred: ConcreteQualitativeConfig = {
  style: "qualitative",
  kind: "concrete",
  target: { amount: 500, per: "session" },
  sessionsPerWeek: 4,
};
const amounts = (...ns: (number | undefined)[]) => ns.map((n) => (n === undefined ? undefined : { amount: n }));

describe("qualitative, concrete (ADR-0008)", () => {
  it("weighs consistency 25% and the pooled weekly total 75%", () => {
    expect(CONCRETE_CONSISTENCY_SHARE).toBe(0.25);
    expect(CONCRETE_POOLED_SHARE).toBe(0.75);
  });

  it("derives the targets: 100,000 words a year at 4 sessions a week ≈ 1,920 a week, 480 a session", () => {
    const { weekly, perSession } = concreteTargets({
      ...fourByFiveHundred,
      target: { amount: 100_000, per: "year" },
    });
    expect(weekly).toBeCloseTo(100_000 / 52, 10);
    expect(Math.round(weekly / 10) * 10).toBe(1920);
    expect(Math.floor(perSession / 10) * 10).toBe(480);
    expect(concreteTargets({ ...fourByFiveHundred, target: { amount: 2000, per: "week" } })).toEqual({ weekly: 2000, perSession: 500 });
    expect(concreteTargets({ ...fourByFiveHundred, target: { amount: 52, per: "month" } }).weekly).toBeCloseTo(12, 10);
  });

  it("two 1,000-word sessions against 4 × 500: 25% × 50 + 75% × 100 ≈ 88", () => {
    const result = concreteWeek([1000, 1000], fourByFiveHundred);
    expect(result.sessions).toBe(50);
    expect(result.pooled).toBe(100);
    expect(result.score).toBe(87.5);
    expect(Math.round(result.score)).toBe(88);
  });

  it("gives partial credit per session: 300 of 500 is 0.6 of a session", () => {
    const result = concreteWeek([300], fourByFiveHundred);
    expect(result.sessions).toBeCloseTo((100 * 0.6) / 4, 10);
  });

  it("four 200-word sessions against 4 × 500: 25% × 40 + 75% × 40 = 40", () => {
    const result = concreteWeek([200, 200, 200, 200], fourByFiveHundred);
    expect(result.sessions).toBeCloseTo(40, 10);
    expect(result.pooled).toBeCloseTo(40, 10);
    expect(result.score).toBeCloseTo(40, 10);
  });

  it("lets one session count for no more than one, while its words still pool", () => {
    const result = concreteWeek([2000], fourByFiveHundred);
    expect(result.sessions).toBe(25);
    expect(result.score).toBe(81.25);
  });

  it("caps the pooled total at 100 and keeps the overflow as the real number", () => {
    const result = concreteWeek([1000, 1000, 1000, 1000], fourByFiveHundred);
    expect(result.score).toBe(100);
    expect(result.actual).toBe(25 + 0.75 * 200);
  });

  it("carries nothing past the week, and lets the quarter's volume win back half the gap", () => {
    // Week 1: 4000 words in one session; week 2: nothing (both known).
    const days = amounts(4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    const result = scoreConcrete(fourByFiveHundred, context({ start: Q2.start, end: "2027-04-11" }, days));
    const week1 = 0.25 * 25 + 0.75 * 100;
    expect(result.consistency).toBeCloseTo(week1 / 2, 10);
    expect(result.volume).toBe(100);
    expect(result.score).toBeCloseTo(week1 / 2 + 0.5 * (100 - week1 / 2), 10);
  });

  it("flags unknown days", () => {
    const result = scoreConcrete(fourByFiveHundred, context(WEEK, amounts(500, 500, 500, 500, 0, 0)));
    expect(result.missingDays).toEqual(["2027-04-04"]);
  });
});

/** April 2027 by the Thursday rule: the five weeks from Mon Mar 29 to Sun May 2. */
const APRIL = { start: Q2.start, end: addDays(Q2.start, 34) };
const zeros = (n: number) => Array.from({ length: n }, () => 0);

describe("qualitative, concrete, as the onboarding sets it from 2026-12-14 (ADR-0028)", () => {
  it("scores sessions a week exactly as a goal saved as sessions a week before", () => {
    const before: ConcreteQualitativeConfig = { ...fourByFiveHundred, unit: "words" };
    const now: ConcreteQualitativeConfig = { style: "qualitative", kind: "concrete", target: { amount: 500, per: "session" }, sessions: { count: 4, per: "week", label: "sittings" }, unit: "words" };
    const days = amounts(800, 0, 300, undefined, 500, 0, 1200, 0, 0, 250, 0, undefined, 0, 0, 700, 500);
    const span = { start: Q2.start, end: addDays(Q2.start, days.length - 1) };
    expect(scoreConcrete(now, context(span, days))).toEqual(scoreConcrete(before, context(span, days)));
    expect(concreteTargets(now)).toEqual(concreteTargets(before));
  });

  it("keeps a goal saved with a monthly target and sessions a week scored by the week, as before", () => {
    // 52 a month at 4 sessions a week: 12 a week, 3 a session, whatever the month.
    const monthly: ConcreteQualitativeConfig = { ...fourByFiveHundred, target: { amount: 52, per: "month" } };
    expect(concreteWeek([3, 3, 3, 3], monthly).score).toBeCloseTo(100, 10);
    expect(concreteWeek([6, 6], monthly).score).toBeCloseTo(0.25 * 50 + 0.75 * 100, 10);
    const twoWeeks = scoreConcrete(monthly, context({ start: Q2.start, end: "2027-04-11" }, amounts(3, 3, 3, 3, 0, 0, 0, 6, 6, 0, 0, 0, 0, 0)));
    expect(twoWeeks.consistency).toBeCloseTo((100 + 87.5) / 2, 10);
  });

  it("per session, with sessions a month: 5 miles a run, 6 runs a month", () => {
    const runs: ConcreteQualitativeConfig = { style: "qualitative", kind: "concrete", target: { amount: 5, per: "session" }, sessions: { count: 6, per: "month", label: "runs" }, unit: "miles" };
    const six = [5, 0, 0, 5, 0, 0, 5, 0, 0, 5, 0, 0, 5, 0, 0, 5];
    expect(scoreConcrete(runs, context(APRIL, amounts(...six, ...zeros(35 - six.length)))).score).toBeCloseTo(100, 10);
    // Three runs of 10: all the miles, half the runs. The month is one period, not five weeks.
    const three = [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10];
    const result = scoreConcrete(runs, context(APRIL, amounts(...three, ...zeros(35 - three.length))));
    expect(result.consistency).toBeCloseTo(0.25 * 50 + 0.75 * 100, 10);
    expect(result.volume).toBe(100);
  });

  it("a total for a period scores the pooled amount alone, in any number of sessions: $500 a month", () => {
    const saving: ConcreteQualitativeConfig = { style: "qualitative", kind: "concrete", target: { amount: 500, per: "month" }, unit: "dollars" };
    // All of it in one day is all of it.
    const once = scoreConcrete(saving, context(APRIL, amounts(500, ...zeros(34))));
    expect(once.score).toBe(100);
    expect(once.consistency).toBe(100);
    // Half of it is half, with no per-session share to soften or sharpen it.
    expect(scoreConcrete(saving, context(APRIL, amounts(100, 100, 50, ...zeros(32)))).score).toBeCloseTo(50, 10);
    // Overflow is kept as the real number.
    expect(scoreConcrete(saving, context(APRIL, amounts(750, ...zeros(34)))).actual).toBeCloseTo(150, 10);
  });

  it("a daily total: 100 pushups a day, each day its own period", () => {
    const pushups: ConcreteQualitativeConfig = { style: "qualitative", kind: "concrete", target: { amount: 100, per: "day" }, unit: "pushups" };
    const result = scoreConcrete(pushups, context(WEEK, amounts(100, 50, 0, 0, 0, 0, 150)));
    // Days: 100, 50, 0, 0, 0, 0, 100 (capped); the week's 300 of 700 wins back half the gap.
    expect(result.consistency).toBeCloseTo(250 / 7, 10);
    expect(result.volume).toBeCloseTo(300 / 7, 10);
    expect(result.score).toBeCloseTo(250 / 7 + 0.5 * (50 / 7), 10);
  });

  it("a total shrinks to the days known, like every other period", () => {
    const quarterly: ConcreteQualitativeConfig = { style: "qualitative", kind: "concrete", target: { amount: 910, per: "quarter" } };
    // One week of a 91-day quarter known, with 70 done: exactly that week's share.
    expect(scoreConcrete(quarterly, context(WEEK, amounts(10, 10, 10, 10, 10, 10, 10))).score).toBeCloseTo(100, 10);
    expect(scoreConcrete(quarterly, context(WEEK, amounts(35, 0, 0, 0, 0, 0, 0))).score).toBeCloseTo(50, 10);
  });

  it("gives a weekly guide for display from any shape", () => {
    expect(concreteTargets({ style: "qualitative", kind: "concrete", target: { amount: 100, per: "day" } }).weekly).toBeCloseTo(700, 10);
    expect(concreteTargets({ style: "qualitative", kind: "concrete", target: { amount: 5, per: "session" }, sessions: { count: 6, per: "month" } }).weekly).toBeCloseTo((30 * 12) / 52, 10);
  });
});

describe("qualitative, vague (ADR-0008)", () => {
  const fourAWeek: VagueQualitativeConfig = { style: "qualitative", kind: "vague", sessionsPerWeek: 4 };

  it("weighs sessions done 75% and the average rating 25%", () => {
    expect(VAGUE_SESSIONS_SHARE).toBe(0.75);
    expect(VAGUE_RATING_SHARE).toBe(0.25);
    // 3 of 4 sessions, rated 8, 6, 7: 75% × 75 + 25% × 70.
    expect(vagueWeek([{ rating: 8 }, { rating: 6 }, { rating: 7 }], fourAWeek).score).toBeCloseTo(73.75, 10);
  });

  it("averages the rating across the sessions done only", () => {
    const days = [
      { done: true, rating: 9 },
      { done: false },
      { done: true, rating: 9 },
      { done: false },
      { done: true, rating: 9 },
      { done: true, rating: 9 },
      { done: false },
    ];
    const result = scoreVague(fourAWeek, context(WEEK, days));
    expect(result.consistency).toBeCloseTo(0.75 * 100 + 0.25 * 90, 10);
    // Volume counts sessions only (100), so it wins back half of the gap the
    // ratings left: an ambiguity in ADR-0008, raised in the pull request.
    expect(result.volume).toBe(100);
    expect(result.score).toBeCloseTo(97.5 + 0.5 * 2.5, 10);
  });

  it("wins back half the gap from the quarter's sessions against its target", () => {
    // Week 1: 7 sessions rated 5 (over the 4 planned), week 2: none.
    const days = [
      ...Array.from({ length: 7 }, () => ({ done: true, rating: 5 })),
      ...Array.from({ length: 7 }, () => ({ done: false })),
    ];
    const result = scoreVague(fourAWeek, context({ start: Q2.start, end: "2027-04-11" }, days));
    const consistency = (0.75 * 100 + 0.25 * 50 + 0) / 2;
    expect(result.consistency).toBeCloseTo(consistency, 10);
    expect(result.volume).toBeCloseTo((100 * 7) / 8, 10);
    expect(result.score).toBeCloseTo(consistency + 0.5 * (87.5 - consistency), 10);
  });
});
