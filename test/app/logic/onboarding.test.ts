import { describe, expect, it } from "vitest";
import {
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
      "second-half", "areas-intro", "categories", "category-felt", "levels-intro", "levels",
      "direction", "vision", "toward-ten", "ten-year", "toward-five", "five-year",
      "stones-intro", "stones-far", "stones-near", "goals-intro", "goals", "focus", "load", "review",
    ]);
  });

  it("say which half each step is in", () => {
    expect(halfOf("profile")).toBe(0);
    expect(halfOf("cairn")).toBe(0);
    expect(halfOf("opening")).toBe(1);
    expect(halfOf("memory:2")).toBe(1);
    expect(halfOf("halfway")).toBe(1);
    expect(halfOf("goals:3")).toBe(2);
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
    expect(resumeStep(steps, [at("goals", "t1"), at("goals:5", "t2")])).toBe("goals");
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
    expect(resumeStep(steps, [at("day-two", "t1")])).toBe("second-half");
    expect(resumeStep(steps, [at("memories", "t1")])).toBe("felt");
    expect(resumeStep(steps, [at("stepping-stones", "t1")])).toBe("stones-far");
    // The reveal's place is the review's (ADR-0018).
    expect(resumeStep(steps, [at("reveal", "t1")])).toBe("review");
  });

  it("reopens a paged step on the very page it was left on", () => {
    // Left on the third area's page, and came back to the step.
    expect(pageOf(steps, [at("goals", "t1"), at("goals:2", "t2")], "goals", 5)).toBe(2);
    // Coming forward from an earlier step: the first page.
    expect(pageOf(steps, [at("goals:4", "t0"), at("stones-near", "t1"), at("goals", "t2")], "goals", 5)).toBe(0);
    // Coming back from a later step: the last page.
    expect(pageOf(steps, [at("goals:1", "t0"), at("focus", "t1"), at("goals", "t2")], "goals", 5)).toBe(4);
    // A page that no longer exists (an area removed): the last there is.
    expect(pageOf(steps, [at("goals:6", "t1")], "goals", 3)).toBe(2);
    expect(pageOf(steps, [], "goals", 3)).toBe(0);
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
