import { describe, expect, it } from "vitest";
import type { CheckIn } from "../../../app/src/data/types.ts";
import { RATING_TARGET, cleanRating, growthWords, latelyAround, ratedGoalsAt, ratingConfig, ratingTarget, recentRatings, retarget, targetChange, targetChoices } from "../../../app/src/logic/rating-goals.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { scoreRating } from "../../../src/scoring/styles/rating.ts";
import { context as stretch, Q2 } from "../../scoring/support.ts";

const checkIn = (goalId: string, day: string, rating: number | null): CheckIn => ({ id: `${goalId}-${day}`, goalId, day, value: rating === null ? null : { rating }, loggedAt: `${day}T20:00:00.000Z` }) as CheckIn;

describe("a rating goal's target, from where the user starts (ADR-0028)", () => {
  it("sits two above the starting rating, never past 10", () => {
    expect(RATING_TARGET.step).toBe(2);
    expect(ratingTarget(1)).toBe(3);
    expect(ratingTarget(4)).toBe(6);
    expect(ratingTarget(8)).toBe(10);
    expect(ratingTarget(9)).toBe(10);
    expect(ratingTarget(10)).toBe(10);
  });

  it("is a quiet 8 when the question is skipped", () => {
    expect(ratingTarget(null)).toBe(8);
    expect(ratingTarget(undefined)).toBe(8);
    expect(ratingTarget(Number.NaN)).toBe(8);
  });

  it("keeps a typed rating to a whole number from 1 to 10, quietly", () => {
    expect(cleanRating(4.4)).toBe(4);
    expect(cleanRating(0)).toBe(1);
    expect(cleanRating(15)).toBe(10);
    expect(cleanRating(null)).toBeNull();
  });

  it("keeps the starting rating on the goal, and none when skipped", () => {
    expect(ratingConfig("daily", 5)).toEqual({ style: "rating", cadence: "daily", target: 7, start: 5 });
    expect(ratingConfig("weekly", null)).toEqual({ style: "rating", cadence: "weekly", target: 8 });
  });
});

describe("scoring against the target, never on improvement (ADR-0009, ADR-0028)", () => {
  const week = { start: Q2.start, end: "2027-04-04" };
  const context = (ratings: number[]) => stretch(week, ratings.map((rating) => ({ rating })));

  it("scores a goal that started at 4 and now rates 6 the same as one that started at 6", () => {
    const sixes = context([6, 6, 6, 6, 6, 6, 6]);
    const fromFour = scoreRating(ratingConfig("daily", 4), sixes);
    expect(fromFour.score).toBe(100);
    expect(scoreRating({ style: "rating", cadence: "daily", target: 6 }, sixes)).toEqual(fromFour);
  });

  it("a skipped start aims for 8: sixes fall short", () => {
    const result = scoreRating(ratingConfig("daily", null), context([6, 6, 6, 6, 6, 6, 6]));
    expect(result.score).toBeLessThan(100);
    expect(result.score).toBe(scoreRating({ style: "rating", cadence: "daily", target: 8 }, context([6, 6, 6, 6, 6, 6, 6])).score);
  });
});

describe("does the target still fit? (ADR-0028)", () => {
  it("offers keeping it, or one up or down where there is room", () => {
    expect(targetChoices(6)).toEqual({ keep: 6, raise: 7, lower: 5 });
    expect(targetChoices(10)).toEqual({ keep: 10, raise: null, lower: 9 });
    expect(targetChoices(1)).toEqual({ keep: 1, raise: 2, lower: null });
  });

  it("changes only the target; the starting rating stays", () => {
    expect(retarget({ style: "rating", cadence: "weekly", target: 6, start: 4 }, 7)).toEqual({ style: "rating", cadence: "weekly", target: 7, start: 4 });
    expect(retarget({ style: "rating", cadence: "weekly", target: 6 }, 12)).toEqual({ style: "rating", cadence: "weekly", target: 10 });
  });
});

describe("the growth line (ADR-0028)", () => {
  const checkIns = [
    checkIn("g1", "2027-03-01", 2),
    checkIn("g1", "2027-03-10", 5),
    checkIn("g1", "2027-03-20", 6),
    checkIn("g1", "2027-03-28", 7),
    checkIn("g1", "2027-03-29", null),
    checkIn("g2", "2027-03-28", 1),
  ];

  it("looks at the goal's own ratings over the last four weeks", () => {
    expect(recentRatings(checkIns, "g1", "2027-03-31")).toEqual([5, 6, 7]);
    expect(latelyAround([5, 6, 7])).toBe(6);
    expect(latelyAround([])).toBeNull();
  });

  it("says where it started and where it has been lately", () => {
    const config = ratingConfig("daily", 4);
    // The words are Noah's (content/interface/shared.txt): built from them, never pinned.
    const t = copyFrom("interface/shared.txt");
    expect(growthWords(config, [5, 6, 7])).toBe(t("rating.growth", { start: 4, lately: 6 }));
    expect(growthWords(config, [])).toBe(t("rating.started", { start: 4 }));
  });

  it("says nothing for a goal with no starting rating, or another style", () => {
    expect(growthWords(ratingConfig("daily", null), [6])).toBeNull();
    expect(growthWords({ style: "frequency", per: "week", times: 3 }, [6])).toBeNull();
  });
});

describe("the goals the target check asks about (ADR-0028)", () => {
  const version = (config: object, extra: object = {}) => ({ id: "v", effectiveOn: "2027-01-01", retired: false, recordedAt: "2027-01-01T00:00:00.000Z", categoryId: "c", name: "Handling conflict", priority: "Medium", elevated: false, style: (config as { style: string }).style, config, ...extra });
  const goal = (id: string, ...versions: object[]) => ({ id, createdAt: "2027-01-01T00:00:00.000Z", versions }) as never;

  it("are the goals rated 1 to 10 the next period carries, each with its target from before the meeting", () => {
    const rated = goal("g1", version({ style: "rating", cadence: "weekly", target: 6, start: 4 }), version({ style: "rating", cadence: "weekly", target: 7, start: 4 }, { effectiveOn: "2027-04-01", recordedAt: "2027-03-30T00:00:00.000Z", meetingId: "m1" }));
    const counted = goal("g2", version({ style: "frequency", per: "week", times: 3 }));
    const found = ratedGoalsAt([rated, counted], "2027-04-01", "m1");
    expect(found.map((r) => [r.goal.id, r.config.target, r.before])).toEqual([["g1", 7, 6]]);
    // At the next meeting, the raised target is where it begins.
    expect(ratedGoalsAt([rated], "2027-07-01", "m2")[0]!.before).toBe(7);
  });

  it("say whether a target was kept, raised or lowered", () => {
    expect(targetChange(6, 6)).toBe("kept");
    expect(targetChange(6, 7)).toBe("raised");
    expect(targetChange(6, 5)).toBe("lowered");
  });
});
