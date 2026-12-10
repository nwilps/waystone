import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePrompts, parseScript } from "../../../app/src/logic/content.ts";
import { meetingSteps, questionIndex } from "../../../app/src/logic/meetings.ts";
import { DAY_ONE_END, DAY_TWO } from "../../../app/src/logic/onboarding.ts";

describe("content files (ADR-0004)", () => {
  it("read buckets of prompts and skip comments", () => {
    const text = "# a comment\n[year]\nWhat happened?\n\n  What surprised you?  \n[people]\nWho mattered?\n";
    expect(parsePrompts(text)).toEqual([
      { bucket: "year", text: "What happened?", tags: [] },
      { bucket: "year", text: "What surprised you?", tags: [] },
      { bucket: "people", text: "Who mattered?", tags: [] },
    ]);
  });

  it("read quiet tags from a bucket line and a question's end, and keep them out of the words (ADR-0021)", () => {
    const text = [
      "[gratitude]",
      "What are you grateful for?",
      "Where did you find peace? @spiritual",
      "[faith] @faith",
      "Where did God feel close?",
      "Which Psalm stayed with you?  @faith:christian",
      "Email me @ noon, or @Sam?",
    ].join("\n");
    expect(parsePrompts(text)).toEqual([
      { bucket: "gratitude", text: "What are you grateful for?", tags: [] },
      { bucket: "gratitude", text: "Where did you find peace?", tags: ["spiritual"] },
      { bucket: "faith", text: "Where did God feel close?", tags: ["faith"] },
      { bucket: "faith", text: "Which Psalm stayed with you?", tags: ["faith", "faith:christian"] },
      // Not tags: an @ on its own, or a capital.
      { bucket: "faith", text: "Email me @ noon, or @Sam?", tags: ["faith"] },
    ]);
  });

  it("show no tag anywhere a person reads", () => {
    for (const file of ["onboarding/day-one-prompts", "meetings/quarterly-questionnaire", "meetings/quarterly-pool", "meetings/yearly-questionnaire", "meetings/yearly-pool"]) {
      const prompts = parsePrompts(readFileSync(`content/${file}.txt`, "utf8"));
      for (const p of prompts) expect(p.text, file).not.toMatch(/@[a-z]/);
      expect(prompts.map((p) => p.bucket).join(" "), file).not.toMatch(/@/);
    }
    for (const file of ["onboarding/script", "meetings/quarterly-script", "meetings/yearly-script"]) {
      for (const lines of parseScript(readFileSync(`content/${file}.txt`, "utf8")).values()) for (const line of lines) expect(line, file).not.toMatch(/@[a-z]/);
    }
  });

  it("fill a script's placeholders and leave unknown ones", () => {
    const script = parseScript("[opening]\nWelcome, {name}.\nThis is {year}, not {other}.", { name: "Sam", year: "2026" });
    expect(script.get("opening")).toEqual(["Welcome, Sam.", "This is 2026, not {other}."]);
  });

  it("are drafts, and the onboarding script has a section for every step that speaks", () => {
    const prompts = readFileSync("content/onboarding/day-one-prompts.txt", "utf8");
    const script = readFileSync("content/onboarding/script.txt", "utf8");
    expect(prompts).toMatch(/^# DRAFT/);
    expect(script).toMatch(/^# DRAFT/);
    expect(parsePrompts(prompts).length).toBeGreaterThan(0);
    const sections = parseScript(script);
    for (const step of ["opening", "reflect", ...DAY_ONE_END, ...DAY_TWO]) expect(sections.has(step), step).toBe(true);
  });

  it.each(["quarterly", "yearly"] as const)("for the %s meeting are drafts, with a section for every step and questions in each file", (kind) => {
    const files = ["script", "questionnaire", "pool"].map((f) => readFileSync(`content/meetings/${kind}-${f}.txt`, "utf8"));
    for (const text of files) expect(text).toMatch(/^# DRAFT/);
    expect(parsePrompts(files[1]!).length).toBeGreaterThan(0);
    expect(parsePrompts(files[2]!).length).toBeGreaterThan(5);
    const sections = parseScript(files[0]!);
    for (const step of meetingSteps(kind, 1)) {
      if (questionIndex(step) === null) expect(sections.has(step), step).toBe(true);
    }
    // A question is either always asked or drawn at random, never both.
    const always = new Set(parsePrompts(files[1]!).map((p) => p.text));
    expect(parsePrompts(files[2]!).filter((p) => always.has(p.text))).toEqual([]);
  });
});
