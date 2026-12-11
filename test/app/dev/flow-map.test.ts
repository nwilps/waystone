import { describe, expect, it } from "vitest";
import { flowMap, flowMarkdown, previews, type Preview } from "../../../app/src/dev/flow-map.ts";
import { refusal } from "../../../app/src/dev/scratch.ts";
import { DRAW } from "../../../app/src/logic/draw.ts";
import { meetingSteps } from "../../../app/src/logic/meetings.ts";
import { onboardingSteps } from "../../../app/src/logic/onboarding.ts";
import { TRADITIONS, meetingQuestions, onboardingPrompts } from "../../../app/src/screens/questions.ts";
import type { FaithPreference } from "../../../app/src/logic/faith.ts";

// DEV-TOOLS (ADR-0022): the flow map, temporary. Invented example data only.
const none: FaithPreference = { faith: "none", tradition: null };
const christian: FaithPreference = { faith: "faith", tradition: "christian" };
const ALL: Preview[] = previews(TRADITIONS).map((p) => p.preview);

describe("the flow map", () => {
  it.each(ALL.filter((p): p is FaithPreference => p !== "every"))("lists every step in the app's own order, for %o", (preference) => {
    const [onboarding, quarterly, yearly] = flowMap(preference);
    const prompts = onboardingPrompts(preference);
    expect(onboarding!.steps.map((s) => s.step)).toEqual(onboardingSteps(prompts.length));
    // Each reflection asks the very prompt the onboarding would.
    expect(onboarding!.steps.flatMap((s) => s.questions)).toEqual(prompts);
    for (const [section, kind] of [[quarterly, "quarterly"], [yearly, "yearly"]] as const) {
      const { questionnaire } = meetingQuestions(kind, preference);
      expect(section!.steps.map((s) => s.step)).toEqual(meetingSteps(kind, questionnaire.length + DRAW.count[kind]));
      expect(section!.steps.flatMap((s) => s.questions)).toEqual(questionnaire);
      expect(section!.steps.filter((s) => s.pool)).toHaveLength(DRAW.count[kind]);
      expect(section!.steps.find((s) => s.pool)!.pool).toEqual(meetingQuestions(kind, preference).pool);
    }
  });

  it("names every step, says what is entered there, and gives its day", () => {
    for (const preview of ALL) {
      for (const section of flowMap(preview)) {
        for (const step of section.steps) {
          expect(step.name, step.step).not.toBe(step.step);
          expect(step.enters, step.step).not.toBe("");
          if (section.kind === "quarterly") expect(step.day).toBeNull();
          else expect([1, 2]).toContain(step.day);
        }
      }
    }
    const [onboarding] = flowMap(none);
    expect(onboarding!.steps.find((s) => s.step === "profile")!.day).toBe(1);
    expect(onboarding!.steps.find((s) => s.step === "review")!.day).toBe(2);
  });

  it("fills the script's placeholders with example values", () => {
    const [onboarding] = flowMap(none);
    const opening = onboarding!.steps.find((s) => s.step === "opening")!;
    expect(opening.script[0]).toContain("Sam");
    expect(flowMap(none).flatMap((s) => s.steps.flatMap((t) => t.script)).join("\n")).not.toMatch(/\{[a-z-]+\}/);
  });

  it("asks only the questions the faith preference allows, and shows their tags", () => {
    const tags = (p: Preview) => flowMap(p).flatMap((s) => s.steps.flatMap((t) => [...t.questions, ...(t.pool ?? [])].flatMap((q) => q.tags)));
    expect(tags(none)).toEqual([]);
    expect(new Set(tags({ faith: "spiritual", tradition: null }))).toEqual(new Set(["spiritual"]));
    expect(tags(christian)).toContain("faith:christian");
    expect(tags({ faith: "faith", tradition: null })).not.toContain("faith:christian");
    // Every question, with its tags, is a preview too, with more steps than anyone's.
    expect(flowMap("every")[0]!.steps.length).toBeGreaterThanOrEqual(flowMap(christian)[0]!.steps.length);
    expect(previews(TRADITIONS).map((p) => p.label)).toContain("Include faith and God, Christian");
  });

  it("writes every step into one Markdown document", () => {
    const map = flowMap(christian);
    const markdown = flowMarkdown(map, "Include faith and God, Christian");
    for (const section of map) {
      expect(markdown).toContain(`## ${section.title}`);
      section.steps.forEach((step, i) => {
        expect(markdown).toContain(`### ${i + 1}. ${step.name}`);
        expect(markdown).toContain(`Step \`${step.step}\`.`);
        for (const q of step.questions) expect(markdown).toContain(q.text);
      });
    }
    expect(markdown).toContain("@faith:christian");
  });

  it("refuses a jump that has nothing to stand on, in plain words", () => {
    const [onboarding, quarterly] = flowMap(none);
    const step = quarterly!.steps[0]!;
    expect(refusal(onboarding!.steps[0]!, none, [])).toBeNull();
    expect(refusal(step, none, [])).toMatch(/after the first meeting/);
    expect(refusal(step, "every", [])).toMatch(/Pick one person's questions/);
    const first = { id: "m", kind: "yearly" as const, periodStart: "2026-01-01", periodEnd: "2026-12-31", startedAt: "2026-12-30T09:00:00.000Z", finishedAt: "2026-12-31T12:00:00.000Z" };
    expect(refusal(step, none, [first])).toBeNull();
    const open = { ...first, id: "y", periodStart: "2027-01-01", periodEnd: "2027-12-31", finishedAt: null };
    expect(refusal(step, none, [first, open])).toMatch(/yearly meeting is still open/);
  });
});
