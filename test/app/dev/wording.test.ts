import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyEdits, entriesOf, joinDoc, kindOf, splitDoc } from "../../../app/src/dev/wording.ts";
import { CONTENT_PATHS } from "../../../app/src/logic/content-files.ts";
import { headed, parsePrompts, parseScript, parseSections } from "../../../app/src/logic/content.ts";
import { parseGlossary } from "../../../app/src/logic/glossary.ts";

// DEV-TOOLS (ADR-0027): the wording editor's file model, temporary. Invented example words only.
const disk = (path: string) => readFileSync(`content/${path}`, "utf8");
const edit = (path: string, text: string, ...pairs: [number, string][]) => applyEdits(path, text, new Map(pairs));

const SCRIPT = ["# DRAFT: invented.", "", "[cairn]", "= The heap", "Every walk adds a {name} stone.", "  Indented, with a space after.  ", "", "[close]", "Goodbye, {name}."].join("\n") + "\n";
const PROMPTS = ["# DRAFT", "[weather]", "What was the sky like?", "+ Who saw it with you?", "Was it raining? @spiritual", "", "[soup] @faith", "Which soup warmed you?", "+ Who made it?"].join("\n") + "\n";

describe("the wording editor's files", () => {
  it("knows how to read every content file", () => {
    for (const path of CONTENT_PATHS) expect(kindOf(path), path).not.toBeNull();
  });

  it("writes every content file back byte for byte when nothing is edited", () => {
    for (const path of CONTENT_PATHS) {
      const text = disk(path);
      expect(joinDoc(splitDoc(text)), path).toBe(text);
      expect(edit(path, text).text, path).toBe(text);
    }
    // Mixed line ends and no final newline survive too.
    for (const text of ["a\r\nb\nc", "a\n\n", "", "\n", "x\r\n"]) expect(joinDoc(splitDoc(text))).toBe(text);
  });

  it("finds the same words the app's parsers do, in every file", () => {
    for (const path of CONTENT_PATHS) {
      const text = disk(path);
      const entries = entriesOf(path, text);
      const kind = kindOf(path)!;
      if (kind === "prompts") {
        const prompts = parsePrompts(text);
        expect(entries.filter((e) => e.role === "question").map((e) => e.words), path).toEqual(prompts.map((p) => p.text));
        expect(entries.filter((e) => e.role === "follow-up").map((e) => e.words), path).toEqual(prompts.flatMap((p) => p.followUps.map((f) => f.text)));
      } else if (kind === "script") {
        const script = [...parseScript(text)];
        expect(entries.filter((e) => e.role === "heading").map((e) => e.words), path).toEqual(script.flatMap(([, lines]) => headed(lines).heading ?? []));
        expect(entries.filter((e) => e.role === "paragraph").map((e) => e.words), path).toEqual(script.flatMap(([, lines]) => headed(lines).lines));
      } else {
        expect(entries.map((e) => e.words), path).toEqual(parseSections(text).flatMap((s) => s.lines));
      }
    }
    expect(entriesOf("glossary.txt", disk("glossary.txt")).map((e) => e.section)).toEqual([...parseGlossary(disk("glossary.txt")).keys()]);
  });

  it("changes only the edited line, keeping its marker, indent and tags", () => {
    const entries = entriesOf("onboarding/script.txt", SCRIPT);
    expect(entries.map((e) => [e.line, e.role, e.words])).toEqual([
      [4, "heading", "The heap"],
      [5, "paragraph", "Every walk adds a {name} stone."],
      [6, "paragraph", "Indented, with a space after."],
      [9, "paragraph", "Goodbye, {name}."],
    ]);
    const saved = edit("onboarding/script.txt", SCRIPT, [4, "The pile"], [5, "Each walk adds a stone, {name}."]).text!;
    const before = SCRIPT.split("\n");
    const after = saved.split("\n");
    expect(after.filter((line, i) => line !== before[i])).toEqual(["= The pile", "Each walk adds a stone, {name}.", "  Indented, with a space after."]);
    // A prompts file keeps the + marker and the tags.
    const prompts = edit("meetings/quarterly-pool.txt", PROMPTS, [4, "Who stood under it?"], [5, "Was it pouring?"]).text!;
    expect(prompts).toContain("\n+ Who stood under it?\nWas it pouring? @spiritual\n");
    expect(prompts.replace("+ Who stood under it?", "+ Who saw it with you?").replace("Was it pouring?", "Was it raining?")).toBe(PROMPTS);
  });

  it("puts small slips right quietly", () => {
    // Stray spaces, a line break typed in, a marker typed twice.
    expect(edit("meetings/quarterly-pool.txt", PROMPTS, [4, "  +  Who   was\nthere? "]).text).toContain("\n+ Who was there?\n");
    expect(edit("onboarding/script.txt", SCRIPT, [4, "= The pile"]).text).toContain("\n= The pile\n");
    // A follow-up written by hand without its space, trailing spaces, and mixed line ends.
    const messy = "[weather]\r\nWhat was the sky like?   \n+Who saw it?\n";
    const fixed = edit("meetings/quarterly-pool.txt", messy, [2, "What was the sky like?"]).text!;
    expect(fixed).toBe("[weather]\nWhat was the sky like?\n+ Who saw it?\n");
    expect(parsePrompts(fixed)[0]!.followUps).toHaveLength(1);
  });

  it("refuses a truly broken line, saying which line and what to do, and writes nothing", () => {
    const problem = (path: string, text: string, line: number, words: string) => {
      const saved = edit(path, text, [line, words]);
      expect(saved.text).toBeUndefined();
      expect(saved.problem!.line).toBe(line);
      return saved.problem!.message;
    };
    expect(problem("onboarding/script.txt", SCRIPT, 5, "   ")).toMatch(/^Line 5 is empty/);
    expect(problem("onboarding/script.txt", SCRIPT, 5, "# not words")).toMatch(/^Line 5 starts with #/);
    expect(problem("onboarding/script.txt", SCRIPT, 5, "[new]")).toMatch(/^Line 5 looks like a \[section\] line/);
    expect(problem("onboarding/script.txt", SCRIPT, 9, "Bye, {nmae}.")).toBe("Line 9 has {nmae}, which Waystone doesn't fill in here. It knows {name}, {year} and {next-year}.");
    expect(problem("meetings/quarterly-pool.txt", PROMPTS, 3, "What was the sky like? @home")).toMatch(/^Line 3 ends with "@home", which Waystone reads as a quiet tag/);
    expect(problem("meetings/quarterly-pool.txt", PROMPTS, 3, "+ Under it")).toMatch(/^Line 3 starts with "\+ "/);
    expect(problem("meetings/quarterly-pool.txt", PROMPTS, 3, "Hello, {name}?")).toMatch(/nothing fills it in here/);
    expect(problem("onboarding/script.txt", "[close]\nFirst.\n", 2, "= Heading now")).toMatch(/make it the screen's heading/);
    // The interface's words may use only the placeholders their line already had.
    const copy = "[goals.mark]\nYour mark for {area}\n";
    expect(edit("interface/onboarding.txt", copy, [2, "The {area} mark"]).text).toBe("[goals.mark]\nThe {area} mark\n");
    expect(problem("interface/onboarding.txt", copy, 2, "The {name} mark")).toMatch(/It knows \{area\}\./);
  });

  it("refuses a line that isn't words, or a file it can't read", () => {
    expect(edit("onboarding/script.txt", SCRIPT, [3, "x"]).problem!.message).toMatch(/isn't a line of words/);
    expect(edit("brand/logo.txt", "x", [1, "y"]).problem).toBeDefined();
  });
});

describe("the line above a step's heading (2026-12-14)", () => {
  // Invented words, under the real keys that may be emptied.
  const PATH = "interface/onboarding.txt";
  const COPY = ["# DRAFT", "", "[common.half-first]", "First stretch", "", "[common.leave-for-now]", "Off for now", ""].join("\n");
  const line = (text: string, section: string) => entriesOf(PATH, text).find((e) => e.section === section)!;

  it("may be emptied, and is then read as no words at all", () => {
    const saved = edit(PATH, COPY, [line(COPY, "common.half-first").line, "  "]);
    expect(saved.problem).toBeUndefined();
    const words = new Map(parseSections(saved.text!).map((s) => [s.name, s.lines.join(" ")]));
    expect(words.get("common.half-first")).toBe("");
    expect(words.get("common.leave-for-now")).toBe("Off for now");
  });

  it("stays in the editor once emptied, on the same line, to be filled again", () => {
    const at = line(COPY, "common.half-first").line;
    const emptied = edit(PATH, COPY, [at, ""]).text!;
    expect(line(emptied, "common.half-first")).toMatchObject({ line: at, words: "" });
    expect(edit(PATH, emptied, [at, "First stretch"]).text).toBe(COPY);
  });

  it("is the only kind of line that may be: any other still needs words", () => {
    expect(edit(PATH, COPY, [line(COPY, "common.leave-for-now").line, ""]).problem?.message).toMatch(/is empty/);
  });
});
