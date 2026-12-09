import { describe, expect, it } from "vitest";
import {
  CONCRETE_CONSISTENCY_SHARE,
  CONCRETE_POOLED_SHARE,
  VAGUE_RATING_SHARE,
  VAGUE_SESSIONS_SHARE,
} from "../../src/scoring/constants.ts";
import { concreteTargets, concreteWeek, scoreConcrete, scoreVague, vagueWeek } from "../../src/scoring/styles/qualitative.ts";
import type { ConcreteQualitativeConfig, VagueQualitativeConfig } from "../../src/scoring/types.ts";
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

  it("four 200-word sessions: the rule's partial credit gives 40, not the decision's example 55 (flagged)", () => {
    // ADR-0008's rule gives each session partial credit (200 of 500 = 0.4), so
    // consistency is 4 × 0.4 / 4 = 40 and the week 25% × 40 + 75% × 40 = 40.
    // D8's worked example counts the four sessions as full consistency
    // (25% × 100 + 75% × 40 = 55). The two disagree; the rule text is followed
    // and the disagreement is raised in the pull request.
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
