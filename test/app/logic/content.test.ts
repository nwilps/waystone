import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePrompts, parseScript } from "../../../app/src/logic/content.ts";
import { DAY_ONE_END, DAY_TWO } from "../../../app/src/logic/onboarding.ts";

describe("content files (ADR-0004)", () => {
  it("read buckets of prompts and skip comments", () => {
    const text = "# a comment\n[year]\nWhat happened?\n\n  What surprised you?  \n[people]\nWho mattered?\n";
    expect(parsePrompts(text)).toEqual([
      { bucket: "year", text: "What happened?" },
      { bucket: "year", text: "What surprised you?" },
      { bucket: "people", text: "Who mattered?" },
    ]);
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
});
