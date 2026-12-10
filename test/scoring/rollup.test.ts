import { describe, expect, it } from "vitest";
import { ELEVATED_WEIGHT, FOCUS_WEIGHT, LEVEL_WEIGHT, PRIORITY_WEIGHT } from "../../src/scoring/constants.ts";
import { scoreQuarter, type QuarterInput } from "../../src/scoring/rollup.ts";
import type { CategoryInput, GoalInput, Level, Priority, RatingConfig } from "../../src/scoring/types.ts";
import { checkIns, goal, Q2, version } from "./support.ts";

// Every goal here is a daily 1–10 goal with a target of 10, so a steady rating
// of n scores n × 10 and the arithmetic of the tree is easy to read.
const tens: RatingConfig = { style: "rating", cadence: "daily", target: 10 };
const ratedGoal = (id: string, categoryId: string, rating: number, priority: Priority = "Medium", elevated = false): GoalInput =>
  goal(
    id,
    [version(tens, { categoryId, priority, elevated })],
    checkIns(Q2.start, Array.from({ length: 91 }, () => ({ rating }))),
  );
const category = (id: string, level: Level, over: Partial<CategoryInput["versions"][number]> = {}): CategoryInput => ({
  id,
  versions: [{ id: `${id}-v1`, effectiveOn: Q2.start, recordedAt: "2027-01-01T00:00:00.000Z", level, ...over }],
});
const quarter = (input: Partial<QuarterInput>): QuarterInput => ({ period: Q2, categories: [], goals: [], tasks: [], ...input });

describe("the weighted rollup tree (ADR-0006)", () => {
  it("weighs goals High 3, Medium 2, Low 1, and categories Core 3, Important 2, Light 1", () => {
    expect(PRIORITY_WEIGHT).toEqual({ High: 3, Medium: 2, Low: 1 });
    expect(LEVEL_WEIGHT).toEqual({ Core: 3, Important: 2, Light: 1 });
    expect(ELEVATED_WEIGHT).toBe(3);
    expect(FOCUS_WEIGHT).toBe(4);
  });

  it("averages goals into their category by priority", () => {
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core")],
        goals: [ratedGoal("run", "health", 9, "High"), ratedGoal("stretch", "health", 6, "Low")],
      }),
    );
    expect(result.categories.get("health")!.score).toBeCloseTo((3 * 90 + 1 * 60) / 4, 10);
  });

  it("averages categories into the overall score by level", () => {
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core"), category("work", "Important"), category("play", "Light")],
        goals: [ratedGoal("a", "health", 8), ratedGoal("b", "work", 5), ratedGoal("c", "play", 2)],
      }),
    );
    expect(result.overall).toBeCloseTo((3 * 80 + 2 * 50 + 1 * 20) / 6, 10);
  });

  it("counts an Elevated goal in its category and directly in the overall score as a Core category", () => {
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core"), category("spirit", "Light")],
        goals: [
          ratedGoal("a", "health", 8),
          ratedGoal("prayer", "spirit", 9, "Medium", true),
          ratedGoal("reading", "spirit", 3),
        ],
      }),
    );
    expect(result.categories.get("spirit")!.score).toBeCloseTo(60, 10);
    expect(result.elevated).toEqual([{ goalId: "prayer", score: 90, weight: 3 }]);
    expect(result.overall).toBeCloseTo((3 * 80 + 1 * 60 + 3 * 90) / 7, 10);
  });

  it("weighs the quarter's focus category at 4", () => {
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core"), category("play", "Light")],
        goals: [ratedGoal("a", "health", 8), ratedGoal("c", "play", 2)],
        focusCategoryId: "play",
      }),
    );
    expect(result.categories.get("play")!.weight).toBe(4);
    expect(result.overall).toBeCloseTo((3 * 80 + 4 * 20) / 7, 10);
  });

  it("counts overflow as 100 in rollups", () => {
    const over: RatingConfig = { style: "rating", cadence: "daily", target: 6 };
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core")],
        goals: [
          goal("easy", [version(over, { categoryId: "health" })], checkIns(Q2.start, Array.from({ length: 91 }, () => ({ rating: 9 })))),
          ratedGoal("hard", "health", 5),
        ],
      }),
    );
    expect(result.goals.get("easy")!.actual).toBeCloseTo(150, 10);
    expect(result.categories.get("health")!.score).toBeCloseTo(75, 10);
  });

  it("lets a negative score pull the category and overall scores down", () => {
    const limit = { style: "negative-frequency", per: "week", limit: 2 } as const;
    const bad = goal("soda", [version(limit, { categoryId: "health" })], checkIns(Q2.start, Array.from({ length: 91 }, () => ({ count: 1 }))));
    const result = scoreQuarter(
      quarter({ categories: [category("health", "Core")], goals: [bad, ratedGoal("run", "health", 10)] }),
    );
    expect(result.goals.get("soda")!.score).toBe(-100);
    expect(result.categories.get("health")!.score).toBe(0);
    expect(result.overall).toBe(0);
  });

  it("pools a category's tasks into one Medium line by default, adjustable", () => {
    const tasks = Array.from({ length: 10 }, (_, i) => ({
      id: `errand-${i}`,
      categoryId: "home",
      priority: "Medium" as const,
      doneOn: Q2.start,
    }));
    const input = quarter({
      categories: [category("home", "Important")],
      goals: [ratedGoal("tidy", "home", 4, "High")],
      tasks,
    });
    // Ten errands done on time still count as one Medium goal.
    expect(scoreQuarter(input).categories.get("home")!.score).toBeCloseTo((3 * 40 + 2 * 100) / 5, 10);
    const low = { ...input, categories: [category("home", "Important", { tasksPriority: "Low" })] };
    expect(scoreQuarter(low).categories.get("home")!.score).toBeCloseTo((3 * 40 + 1 * 100) / 4, 10);
  });

  it("leaves out goals and categories with no score", () => {
    const result = scoreQuarter(
      quarter({
        categories: [category("health", "Core"), category("empty", "Core")],
        goals: [ratedGoal("a", "health", 7), goal("silent", [version(tens, { categoryId: "health" })], [])],
      }),
    );
    expect(result.categories.get("health")!.score).toBeCloseTo(70, 10);
    expect(result.categories.get("empty")!.score).toBeNull();
    expect(result.overall).toBeCloseTo(70, 10);
  });

  it("leaves an area with no goals out of the rollup, never as 0 or NaN (ADR-0020)", () => {
    const watched = scoreQuarter(quarter({ categories: [category("home", "Core"), category("people", "Light")], focusCategoryId: "home" }));
    expect(watched.categories.get("home")).toMatchObject({ score: null, goals: [], tasks: null });
    expect(watched.overall).toBeNull();
    const mixed = scoreQuarter(quarter({ categories: [category("health", "Light"), category("home", "Core")], goals: [ratedGoal("a", "health", 6)], focusCategoryId: "home" }));
    expect(mixed.categories.get("home")!.score).toBeNull();
    expect(mixed.overall).toBeCloseTo(60, 10);
  });

  it("weighs by the versions in effect at the end of the quarter", () => {
    const run = goal(
      "run",
      [
        version(tens, { categoryId: "health", priority: "Low" }),
        version(tens, { categoryId: "health", priority: "High", effectiveOn: "2027-05-01", recordedAt: "2027-05-01T00:00:00.000Z" }),
      ],
      checkIns(Q2.start, Array.from({ length: 91 }, () => ({ rating: 10 }))),
    );
    const result = scoreQuarter(quarter({ categories: [category("health", "Core")], goals: [run, ratedGoal("b", "health", 0)] }));
    expect(result.categories.get("health")!.score).toBeCloseTo((3 * 100) / 5, 10);
  });

  it("never scores Signals: they are not an input, and adding them changes nothing", () => {
    const input = quarter({ categories: [category("health", "Core")], goals: [ratedGoal("a", "health", 7)] });
    const withSignals = { ...input, signals: [{ id: "energy", ratings: [{ day: Q2.start, rating: 2 }] }] };
    expect(scoreQuarter(withSignals)).toEqual(scoreQuarter(input));
  });
});
