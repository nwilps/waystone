import { describe, expect, it } from "vitest";
import {
  firstQuarter,
  firstQuarterFrom,
  formatDuration,
  halfOf,
  nextStep,
  onboardingSteps,
  onboardingYears,
  pageOf,
  previousStep,
  resumeStep,
} from "../../../app/src/logic/onboarding.ts";

const at = (step: string, reachedAt: string) => ({ step, reachedAt });

describe("the onboarding's steps (ADR-0012, ADR-0026)", () => {
  const steps = onboardingSteps(3, [0, 2]);

  it("begin with who you are, the faith question on its own, the cairn and the opening", () => {
    expect(steps.slice(0, 4)).toEqual(["profile", "faith", "cairn", "opening"]);
  });

  it("look back one reflection a step, with memory prompts after the drawn ones, then the felt score and the halfway point", () => {
    expect(steps.slice(4, 11)).toEqual(["reflect:0", "memory:0", "reflect:1", "reflect:2", "memory:2", "felt", "halfway"]);
    // No memory prompts drawn yet: just the reflections.
    expect(onboardingSteps(2).slice(4, 8)).toEqual(["reflect:0", "reflect:1", "felt", "halfway"]);
  });

  it("look forward from the areas down to the review, teaching each piece on its own screen first", () => {
    expect(steps.slice(11)).toEqual([
      "areas-intro", "categories", "category-felt", "levels",
      "direction", "vision", "toward-ten", "ten-year", "toward-five", "five-year",
      "stones-intro", "stones-near", "stones-far", "goals-intro", "area-goals", "focus", "order", "elevate", "load", "review",
    ]);
  });

  it("lay the stepping stones in time, now to five years first, each after the mark it leads to (ADR-0028)", () => {
    const at = (step: string) => steps.indexOf(step);
    expect(at("stones-near")).toBeLessThan(at("stones-far"));
    // Each stage's screen quotes the mark at its far end: written by then.
    expect(at("five-year")).toBeLessThan(at("stones-near"));
    expect(at("ten-year")).toBeLessThan(at("stones-far"));
    // Each "toward" screen quotes the line written one step before it.
    expect(at("vision")).toBe(at("toward-ten") - 1);
    expect(at("ten-year")).toBe(at("toward-five") - 1);
  });

  it("order the goals and elevate one only after the focus, both before the load check (ADR-0028)", () => {
    expect(steps.slice(steps.indexOf("focus"), steps.indexOf("load") + 1)).toEqual(["focus", "order", "elevate", "load"]);
  });

  it("say which half each step is in", () => {
    expect(halfOf("profile")).toBe(0);
    expect(halfOf("cairn")).toBe(0);
    expect(halfOf("opening")).toBe(1);
    expect(halfOf("memory:2")).toBe(1);
    expect(halfOf("halfway")).toBe(1);
    expect(halfOf("area-goals:3")).toBe(2);
    expect(halfOf("order")).toBe(2);
    expect(halfOf("category-felt:0")).toBe(2);
    expect(halfOf("review")).toBe(2);
  });

  it("move forward and back, and stop at the ends", () => {
    expect(nextStep(steps, "felt")).toBe("halfway");
    expect(previousStep(steps, "faith")).toBe("profile");
    expect(previousStep(steps, "profile")).toBeNull();
    expect(nextStep(steps, "review")).toBeNull();
  });
});

describe("resuming (ADR-0014)", () => {
  const steps = onboardingSteps(3, [1]);

  it("starts at the beginning when nothing was reached", () => {
    expect(resumeStep(steps, [])).toBe("profile");
  });

  it("reopens at the exact step last reached, even after going back", () => {
    const reached = [at("profile", "t1"), at("opening", "t2"), at("reflect:0", "t3"), at("reflect:1", "t4"), at("reflect:0", "t5")];
    expect(resumeStep(steps, reached)).toBe("reflect:0");
    expect(resumeStep(steps, [...reached, at("memory:1", "t6")])).toBe("memory:1");
    expect(resumeStep(steps, [...reached, at("ten-year", "t6")])).toBe("ten-year");
  });

  it("reopens a paged step from any of its pages", () => {
    expect(resumeStep(steps, [at("area-goals", "t1"), at("area-goals:5", "t2")])).toBe("area-goals");
    expect(resumeStep(steps, [at("category-felt", "t1"), at("category-felt:2", "t2")])).toBe("category-felt");
  });

  it("falls back to the nearest reflection when the faith preference took the one left on away", () => {
    expect(resumeStep(steps, [at("reflect:7", "t1")])).toBe("reflect:2");
    expect(resumeStep(steps, [at("memory:2", "t1")])).toBe("reflect:2");
    expect(resumeStep(onboardingSteps(0), [at("reflect:1", "t1")])).toBe("felt");
    expect(resumeStep(steps, [at("a-step-from-the-future", "t1")])).toBe("profile");
  });

  it("carries on from a step of the onboarding before its redesign, at that step's new place", () => {
    expect(resumeStep(steps, [at("send-off", "t1")])).toBe("halfway");
    expect(resumeStep(steps, [at("memories", "t1")])).toBe("felt");
    // The reveal's place is the review's (ADR-0018).
    expect(resumeStep(steps, [at("reveal", "t1")])).toBe("review");
  });

  it("carries on from a step merged or renamed in round 2 (ADR-0028)", () => {
    // The second half's own screen joined the halfway point, which is the welcome back.
    expect(resumeStep(steps, [at("day-two", "t1")])).toBe("halfway");
    expect(resumeStep(steps, [at("halfway", "t1"), at("second-half", "t2")])).toBe("halfway");
    // Levels, explained, joined the levels.
    expect(resumeStep(steps, [at("levels-intro", "t1")])).toBe("levels");
    // The stones begin with now to five years.
    expect(resumeStep(steps, [at("stepping-stones", "t1")])).toBe("stones-near");
    // Both stone stages kept their names.
    expect(resumeStep(steps, [at("stones-far", "t1")])).toBe("stones-far");
    // The goals' two pages an area became one screen an area.
    expect(resumeStep(steps, [at("goals", "t1"), at("goals:3", "t2")])).toBe("area-goals");
    expect(resumeStep(steps, [at("goals", "t1")])).toBe("area-goals");
  });

  it("reopens the goals on the area it was left on, from the old two pages an area", () => {
    // Old page 3 was the second area's goal; old page 4 the third area's picture.
    expect(pageOf(steps, [at("goals", "t1"), at("goals:3", "t2")], "area-goals", 5)).toBe(1);
    expect(pageOf(steps, [at("goals", "t1"), at("goals:4", "t2")], "area-goals", 5)).toBe(2);
    expect(pageOf(steps, [at("goals:9", "t2")], "area-goals", 3)).toBe(2);
  });

  it("reopens a paged step on the very page it was left on", () => {
    // Left on the third area's page, and came back to the step.
    expect(pageOf(steps, [at("area-goals", "t1"), at("area-goals:2", "t2")], "area-goals", 5)).toBe(2);
    // Coming forward from an earlier step: the first page.
    expect(pageOf(steps, [at("area-goals:4", "t0"), at("stones-far", "t1"), at("area-goals", "t2")], "area-goals", 5)).toBe(0);
    // Coming back from a later step: the last page.
    expect(pageOf(steps, [at("area-goals:1", "t0"), at("focus", "t1"), at("area-goals", "t2")], "area-goals", 5)).toBe(4);
    // A page that no longer exists (an area removed): the last there is.
    expect(pageOf(steps, [at("area-goals:6", "t1")], "area-goals", 3)).toBe(2);
    expect(pageOf(steps, [], "area-goals", 3)).toBe(0);
  });

  it("reads a duration as words", () => {
    expect(formatDuration(1)).toBe("1 minute");
    expect(formatDuration(48)).toBe("48 minutes");
    expect(formatDuration(60)).toBe("1 hour");
    expect(formatDuration(125)).toBe("2 hours 5 minutes");
  });
});

describe("the years an onboarding covers", () => {
  it("in December, reviews this year and plans the next from January 1", () => {
    expect(onboardingYears("2026-12-30")).toEqual({
      reviewLabel: "2026",
      periodStart: "2026-01-01",
      periodEnd: "2026-12-31",
      planYear: 2027,
      planStart: "2027-01-01",
      firstQuarter: "2027-Q1",
    });
  });

  it("any other time, reviews the past twelve months and plans from today", () => {
    const years = onboardingYears("2027-05-10");
    expect(years.reviewLabel).toBe("the past year");
    expect(years.periodEnd).toBe("2027-05-09");
    expect(years.planStart).toBe("2027-05-10");
    expect(years.firstQuarter).toBe("2027-Q2");
  });
});

describe("the first quarter, where Waystone's history starts (ADR-0039)", () => {
  it("is the new year's Q1 whatever day January 1st falls on", () => {
    // Friday (2027), Saturday (2028), Monday (2029), Thursday (2026), Sunday (2034).
    for (const year of [2027, 2028, 2029, 2026, 2034]) {
      const years = onboardingYears(`${year - 1}-12-30`);
      expect(years.planStart).toBe(`${year}-01-01`);
      expect(years.firstQuarter).toBe(`${year}-Q1`);
    }
  });

  it("is never the quarter just closing, for a meeting held on a quarter's first days", () => {
    // January 1st to 3rd, 2027 end a week of Q4 2026; October 1st, 2027 is a Friday too.
    for (const day of ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"]) expect(onboardingYears(day).firstQuarter).toBe("2027-Q1");
    expect(onboardingYears("2027-10-01").firstQuarter).toBe("2027-Q4");
    // The last days of June 2026 are in a week of Q3: the Thursday rule is the later one.
    expect(firstQuarterFrom("2026-06-30")).toBe("2026-Q3");
  });

  it("is read from the first meeting, the earliest yearly one, and there is none before it", () => {
    const meeting = (kind: "yearly" | "quarterly", periodEnd: string, startedAt: string) => ({ kind, periodEnd, startedAt });
    const first = meeting("yearly", "2026-12-31", "2026-12-30T09:00:00.000Z");
    expect(firstQuarter([])).toBeNull();
    expect(firstQuarter([first])).toBe("2027-Q1");
    expect(firstQuarter([meeting("yearly", "2027-12-31", "2027-12-30T09:00:00.000Z"), meeting("quarterly", "2027-03-28", "2027-03-24T09:00:00.000Z"), first])).toBe("2027-Q1");
    // Each day a first meeting can begin, the meeting's row gives the plan's own first quarter.
    for (const day of ["2026-12-01", "2026-12-30", "2027-01-01", "2027-01-02", "2027-05-10", "2027-10-01"]) {
      const years = onboardingYears(day);
      expect(firstQuarter([meeting("yearly", years.periodEnd, `${day}T09:00:00.000Z`)])).toBe(years.firstQuarter);
    }
  });
});
