import { describe, expect, it } from "vitest";
import { exampleSpots, flowMap, flowMarkdown, previewIndex, previews, type Preview } from "../../../app/src/dev/flow-map.ts";
import { refusal } from "../../../app/src/dev/scratch.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { parseSections } from "../../../app/src/logic/content.ts";
import { contentText } from "../../../app/src/logic/content-files.ts";
import { DRAW } from "../../../app/src/logic/draw.ts";
import { meetingSteps } from "../../../app/src/logic/meetings.ts";
import { onboardingSteps } from "../../../app/src/logic/onboarding.ts";
import { TRADITIONS, meetingQuestions, onboardingPrompts } from "../../../app/src/screens/questions.ts";
import type { FaithPreference } from "../../../app/src/logic/faith.ts";

// DEV-TOOLS (ADR-0022): the flow map, temporary. Invented example data only.
// The faith answers are named in the faith screen's words (content/interface/shared.txt), never pinned.
const faith = copyFrom("interface/shared.txt");
const CHRISTIAN_LABEL = `${faith("faith.faith")}: Christian`;
const none: FaithPreference = { faith: "none", tradition: null };
const christian: FaithPreference = { faith: "faith", tradition: "christian" };
const ALL: Preview[] = previews(TRADITIONS).map((p) => p.preview);

describe("the flow map", () => {
  it.each(ALL.filter((p): p is FaithPreference => p !== "every"))("lists every step in the app's own order, for %o", (preference) => {
    const [onboarding, quarterly, yearly] = flowMap(preference);
    const prompts = onboardingPrompts(preference);
    expect(onboarding!.steps.map((s) => s.step)).toEqual(onboardingSteps(prompts.length, exampleSpots(prompts.length)));
    // Memory prompts, three at least, at the example spots.
    expect(onboarding!.steps.filter((s) => s.step.startsWith("memory:")).length).toBeGreaterThanOrEqual(3);
    // Each reflection asks the very prompt the onboarding would.
    expect(onboarding!.steps.flatMap((s) => s.questions)).toEqual(prompts);
    for (const [section, kind] of [[quarterly, "quarterly"], [yearly, "yearly"]] as const) {
      const { questionnaire } = meetingQuestions(kind, preference);
      const count = questionnaire.length + DRAW.count[kind];
      expect(section!.steps.map((s) => s.step)).toEqual(meetingSteps(kind, count, exampleSpots(count)));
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
          else if (section.kind === "yearly") expect([1, 2]).toContain(step.day);
          else expect([0, 1, 2]).toContain(step.day);
        }
      }
    }
    const [onboarding] = flowMap(none);
    expect(onboarding!.steps.find((s) => s.step === "profile")!.day).toBe(0);
    expect(onboarding!.steps.find((s) => s.step === "opening")!.day).toBe(1);
    expect(onboarding!.steps.find((s) => s.step === "review")!.day).toBe(2);
    // Every new step of the redesigns is on the map (ADR-0026, ADR-0028), and the merged ones are gone.
    const names = onboarding!.steps.map((s) => s.step);
    for (const step of ["faith", "cairn", "halfway", "areas-intro", "levels", "direction", "toward-ten", "toward-five", "stones-intro", "stones-near", "stones-far", "goals-intro", "area-goals", "order", "elevate"]) expect(names).toContain(step);
    for (const step of ["second-half", "levels-intro", "goals"]) expect(names).not.toContain(step);
    expect(names.indexOf("stones-near")).toBeLessThan(names.indexOf("stones-far"));
    expect(flowMap(none)[1]!.steps.map((s) => s.step)).toContain("targets");
    expect(flowMap(none)[1]!.steps.map((s) => s.step)).toContain("commit");
  });

  it("fills the script's placeholders with example values", () => {
    const [onboarding] = flowMap(none);
    const opening = onboarding!.steps.find((s) => s.step === "opening")!;
    // The script's own words for the opening, with the example name and years put in by hand.
    const raw = parseSections(contentText("onboarding/script.txt")).find((s) => s.name === "opening")!.lines;
    expect(opening.script).toEqual(raw.map((line) => line.replaceAll("{name}", "Sam").replaceAll("{next-year}", "2027").replaceAll("{year}", "2026")));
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
    expect(previews(TRADITIONS).map((p) => p.label)).toContain(CHRISTIAN_LABEL);
  });

  it("writes every step into one Markdown document", () => {
    const map = flowMap(christian);
    const markdown = flowMarkdown(map, CHRISTIAN_LABEL);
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

  it("opens on the questions the person is asked, or every question before they have answered", () => {
    const options = previews(TRADITIONS);
    const label = (i: number) => options[i]!.label;
    expect(label(previewIndex(options, null, null, TRADITIONS))).toBe("Every question, with its tags");
    expect(label(previewIndex(options, "none", null, TRADITIONS))).toBe(faith("faith.none"));
    expect(label(previewIndex(options, "faith", "christian", TRADITIONS))).toBe(CHRISTIAN_LABEL);
    expect(label(previewIndex(options, "faith", "a-tradition-with-no-questions", TRADITIONS))).toBe(`${faith("faith.faith")}: ${faith("faith.general")}`);
  });

  it("shows each question's follow-ups, and a drawn screen's set", () => {
    const markdown = flowMarkdown(flowMap(christian), CHRISTIAN_LABEL);
    const followUps = onboardingPrompts(christian).flatMap((p) => p.followUps);
    expect(followUps.length).toBeGreaterThan(0);
    for (const f of followUps) expect(markdown).toContain(`  - + ${f.text}`);
    expect(markdown).toMatch(/with 4 fields drawn from the follow-ups/);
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
