import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fieldsOf, headed, parsePrompts, parseScript } from "../../../app/src/logic/content.ts";
import { meetingSteps, questionIndex } from "../../../app/src/logic/meetings.ts";
import { BEFORE, FIRST_HALF_END, SECOND_HALF } from "../../../app/src/logic/onboarding.ts";

describe("content files (ADR-0004)", () => {
  it("read buckets of prompts and skip comments", () => {
    const text = "# a comment\n[year]\nWhat happened?\n\n  What surprised you?  \n[people]\nWho mattered?\n";
    expect(parsePrompts(text)).toEqual([
      { bucket: "year", text: "What happened?", tags: [], followUps: [], draw: null },
      { bucket: "year", text: "What surprised you?", tags: [], followUps: [], draw: null },
      { bucket: "people", text: "Who mattered?", tags: [], followUps: [], draw: null },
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
    const bare = { followUps: [], draw: null };
    expect(parsePrompts(text)).toEqual([
      { bucket: "gratitude", text: "What are you grateful for?", tags: [], ...bare },
      { bucket: "gratitude", text: "Where did you find peace?", tags: ["spiritual"], ...bare },
      { bucket: "faith", text: "Where did God feel close?", tags: ["faith"], ...bare },
      { bucket: "faith", text: "Which Psalm stayed with you?", tags: ["faith", "faith:christian"], ...bare },
      // Not tags: an @ on its own, or a capital.
      { bucket: "faith", text: "Email me @ noon, or @Sam?", tags: ["faith"], ...bare },
    ]);
  });

  it("read a line starting with + as a follow-up on its question's screen, tags and all (ADR-0026)", () => {
    const text = ["[home]", "Where did you feel at home?", "+ What made it feel that way?", "+ And somewhere else? @spiritual", "Who did you miss?"].join("\n");
    const [home, miss] = parsePrompts(text);
    expect(home!.followUps).toEqual([
      { text: "What made it feel that way?", tags: [] },
      { text: "And somewhere else?", tags: ["spiritual"] },
    ]);
    expect(fieldsOf(home!)).toEqual(["Where did you feel at home?", "What made it feel that way?", "And somewhere else?"]);
    expect(miss).toEqual({ bucket: "home", text: "Who did you miss?", tags: [], followUps: [], draw: null });
    // A follow-up with no question above it is read as a question.
    expect(parsePrompts("[a]\n+ Alone?")).toEqual([{ bucket: "a", text: "Alone?", tags: [], followUps: [], draw: null }]);
  });

  it("read a drawn screen: its heading, and the follow-ups its fields are drawn from", () => {
    const [inner] = parsePrompts("[inner] draw 2 @spiritual\nA few quiet questions.\n+ One?\n+ Two?\n+ Three?");
    expect(inner).toMatchObject({ bucket: "inner", text: "A few quiet questions.", tags: ["spiritual"], draw: 2 });
    // The heading isn't a field.
    expect(fieldsOf(inner!)).toEqual(["One?", "Two?", "Three?"]);
  });

  it("take a script's first line as the heading when it starts with =", () => {
    expect(headed(["= The cairn", "A pile of stones."])).toEqual({ heading: "The cairn", lines: ["A pile of stones."] });
    expect(headed(["No heading here."])).toEqual({ heading: undefined, lines: ["No heading here."] });
  });

  it("split every question in several parts into follow-ups, and keep every question small", () => {
    for (const file of ["onboarding/day-one-prompts", "meetings/quarterly-questionnaire", "meetings/quarterly-pool", "meetings/yearly-questionnaire", "meetings/yearly-pool"]) {
      for (const p of parsePrompts(readFileSync(`content/${file}.txt`, "utf8"))) {
        // One question to a field: at most one question mark, bar a clause after a colon.
        for (const field of fieldsOf(p)) expect(field.split("?").length - 1, `${file}: ${field}`).toBeLessThanOrEqual(2);
      }
    }
    const inner = parsePrompts(readFileSync("content/onboarding/day-one-prompts.txt", "utf8")).find((p) => p.bucket === "inner-life")!;
    expect(inner.draw).toBe(4);
    expect(inner.followUps.length).toBeGreaterThanOrEqual(8);
  });

  it("never open a meeting on a hard question (ADR-0026)", () => {
    for (const file of ["onboarding/day-one-prompts", "meetings/quarterly-questionnaire", "meetings/yearly-questionnaire"]) {
      const first = parsePrompts(readFileSync(`content/${file}.txt`, "utf8"))[0]!;
      expect(first.text, file).not.toMatch(/hard|worst|frighten|shame|too much/i);
    }
  });

  it("show no tag anywhere a person reads", () => {
    for (const file of ["onboarding/day-one-prompts", "meetings/quarterly-questionnaire", "meetings/quarterly-pool", "meetings/yearly-questionnaire", "meetings/yearly-pool"]) {
      const prompts = parsePrompts(readFileSync(`content/${file}.txt`, "utf8"));
      for (const p of prompts) for (const field of [p.text, ...p.followUps.map((f) => f.text)]) expect(field, file).not.toMatch(/@[a-z]/);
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

  it("fill a heading's placeholders too", () => {
    const script = parseScript("[opening]\n= Hello, {name}: {year}\nWelcome.", { name: "Sam", year: "2026" });
    expect(headed(script.get("opening")!)).toEqual({ heading: "Hello, Sam: 2026", lines: ["Welcome."] });
  });

  it("never ask to lock anything in (ADR-0023)", () => {
    for (const file of ["onboarding/script", "meetings/quarterly-script", "meetings/yearly-script"]) {
      expect(readFileSync(`content/${file}.txt`, "utf8"), file).not.toMatch(/\block|locked|once it's in, it stays/i);
    }
  });

  it("are drafts, and the onboarding script has a section for every step that speaks", () => {
    const prompts = readFileSync("content/onboarding/day-one-prompts.txt", "utf8");
    const script = readFileSync("content/onboarding/script.txt", "utf8");
    expect(prompts).toMatch(/^# DRAFT/);
    expect(script).toMatch(/^# DRAFT/);
    expect(parsePrompts(prompts).length).toBeGreaterThan(0);
    const sections = parseScript(script);
    // The goals screen is its cards alone (ADR-0028, 2026-12-14); a reflection is its question alone (third round).
    const silent = ["category-felt", "area-goals"];
    for (const step of [...BEFORE, "memory", ...FIRST_HALF_END, ...SECOND_HALF, "reveal"]) expect(sections.has(step) || silent.includes(step), step).toBe(true);
    // Every screen that explains something has a heading of its own.
    for (const step of ["cairn", "opening", "halfway", "areas-intro", "levels", "direction", "toward-ten", "toward-five", "stones-intro", "goals-intro", "order", "elevate"]) {
      expect(headed(sections.get(step)!).heading, step).toBeTruthy();
    }
  });

  it.each(["quarterly", "yearly"] as const)("for the %s meeting are drafts, with a section for every step and questions in each file", (kind) => {
    const files = ["script", "questionnaire", "pool"].map((f) => readFileSync(`content/meetings/${kind}-${f}.txt`, "utf8"));
    for (const text of files) expect(text).toMatch(/^# DRAFT/);
    expect(parsePrompts(files[1]!).length).toBeGreaterThan(0);
    expect(parsePrompts(files[2]!).length).toBeGreaterThan(5);
    const sections = parseScript(files[0]!);
    for (const step of meetingSteps(kind, 1, [0])) {
      if (questionIndex(step) === null) expect(sections.has(step.replace(/:\d+$/, "")), step).toBe(true);
    }
    // A question is either always asked or drawn at random, never both.
    const always = new Set(parsePrompts(files[1]!).map((p) => p.text));
    expect(parsePrompts(files[2]!).filter((p) => always.has(p.text))).toEqual([]);
  });
});
