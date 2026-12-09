import { describe, expect, it } from "vitest";
import {
  dayOf,
  dayOneMinutes,
  formatDuration,
  nextStep,
  onboardingSteps,
  onboardingYears,
  previousStep,
  resumeStep,
} from "../../../app/src/logic/onboarding.ts";

const at = (step: string, reachedAt: string) => ({ step, reachedAt });

describe("the onboarding's steps (ADR-0012)", () => {
  const steps = onboardingSteps(3);

  it("ask name and birthday first, then the opening, one step per prompt, Memories, the felt score and the send-off", () => {
    expect(steps.slice(0, 8)).toEqual(["profile", "opening", "reflect:0", "reflect:1", "reflect:2", "memories", "felt", "send-off"]);
  });

  it("go top-down on day two, from categories to the reveal", () => {
    expect(steps.slice(8)).toEqual([
      "day-two", "categories", "category-felt", "levels", "vision", "ten-year", "five-year",
      "stepping-stones", "goals", "focus", "reveal",
    ]);
    expect(dayOf("send-off")).toBe(1);
    expect(dayOf("vision")).toBe(2);
  });

  it("move forward and back, and stop at the ends", () => {
    expect(nextStep(steps, "felt")).toBe("send-off");
    expect(previousStep(steps, "opening")).toBe("profile");
    expect(previousStep(steps, "profile")).toBeNull();
    expect(nextStep(steps, "reveal")).toBeNull();
  });
});

describe("resuming (ADR-0014)", () => {
  const steps = onboardingSteps(3);

  it("starts at the beginning when nothing was reached", () => {
    expect(resumeStep(steps, [])).toBe("profile");
  });

  it("reopens at the exact step last reached, even after going back", () => {
    const reached = [at("profile", "t1"), at("opening", "t2"), at("reflect:0", "t3"), at("reflect:1", "t4"), at("reflect:0", "t5")];
    expect(resumeStep(steps, reached)).toBe("reflect:0");
    expect(resumeStep(steps, [...reached, at("ten-year", "t6")])).toBe("ten-year");
  });

  it("falls back to the last prompt when an update removed the one left on", () => {
    expect(resumeStep(steps, [at("reflect:7", "t1")])).toBe("reflect:2");
    expect(resumeStep(onboardingSteps(0), [at("reflect:1", "t1")])).toBe("memories");
    expect(resumeStep(steps, [at("a-step-from-the-future", "t1")])).toBe("profile");
  });
});

describe("day one's duration", () => {
  it("runs from the first step to the first send-off", () => {
    const reached = [
      at("profile", "2026-12-30T09:00:00.000Z"),
      at("opening", "2026-12-30T09:02:00.000Z"),
      at("send-off", "2026-12-30T09:48:20.000Z"),
      at("send-off", "2026-12-31T08:00:00.000Z"),
    ];
    expect(dayOneMinutes(reached)).toBe(48);
    expect(dayOneMinutes(reached.slice(0, 2))).toBeNull();
  });

  it("reads as words", () => {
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
