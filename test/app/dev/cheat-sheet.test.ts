import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseChangeList } from "../../../app/src/dev/changes.ts";
import { SYNTAX, syntaxMarkdown } from "../../../app/src/dev/cheat-sheet.ts";
import { applyEdits, entriesOf, kindOf } from "../../../app/src/dev/wording.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { fieldsOf, fillPlaceholders, headed, parsePrompts, parseScript, parseSections } from "../../../app/src/logic/content.ts";
import { forPreference, traditionsIn } from "../../../app/src/logic/faith.ts";
import { parseGlossary } from "../../../app/src/logic/glossary.ts";
import { nudgeWords } from "../../../app/src/logic/memories.ts";

// DEV-TOOLS (ADR-0027): the cheat sheet says what the real parsers do. Each example is read with them.
const rule = (id: string) => SYNTAX.find((r) => r.id === id)!.example;

const CHECKS: Readonly<Record<string, (example: string) => void>> = {
  files: (e) => expect(parseScript(e).get("a-moment")).toEqual(["What Waystone says first.", "And then a second paragraph."]),
  comments: (e) => expect(parsePrompts(e).map((p) => p.text)).toEqual(["What was the sky like today?"]),
  sections: (e) => expect(parseSections(e).map((s) => s.name)).toEqual(["weather", "kitchen"]),
  lines: (e) => expect(parseScript(e).get("closing")).toHaveLength(2),
  heading: (e) => expect(headed(parseScript(e).get("cairn")!)).toEqual({ heading: "The heap of stones", lines: ["Every walk adds a stone."] }),
  placeholders: (e) => expect(parseScript(e, { name: "Sam", year: "2026" }).get("opening")).toEqual(["Welcome back, Sam. Let's look at 2026."]),
  "follow-ups": (e) => {
    const [p] = parsePrompts(e);
    expect(fieldsOf(p!)).toEqual(["What was the sky like today?", "Who saw it with you?", "What did it make you think of?"]);
    // Without its space, + is a question of its own.
    expect(parsePrompts("[a]\nOne?\n+Two?")).toHaveLength(2);
    expect(parsePrompts("[a]\n+ Alone?")[0]!.text).toBe("Alone?");
  },
  draw: (e) => {
    const [p] = parsePrompts(e);
    expect(p!.draw).toBe(2);
    expect(p!.text).toBe("A few small things about the season.");
    expect(fieldsOf(p!)).toEqual(["What smell do you remember?", "What sound?", "What taste?"]);
  },
  tags: (e) => {
    const prompts = parsePrompts(e);
    expect(prompts.map((p) => p.tags)).toEqual([["spiritual"], ["spiritual", "faith:example-tradition"]]);
    expect(prompts[0]!.followUps[0]!.tags).toEqual(["faith"]);
    expect(forPreference(prompts, { faith: "none", tradition: null })).toEqual([]);
    expect(forPreference(prompts, { faith: "spiritual", tradition: null }).map((p) => p.followUps.length)).toEqual([0]);
    expect(forPreference(prompts, { faith: "faith", tradition: "example-tradition" })).toHaveLength(2);
    expect(traditionsIn(prompts)).toEqual(["example-tradition"]);
    expect(forPreference(parsePrompts("[a]\nAsked? @unknown"), { faith: "faith", tradition: null })).toEqual([]);
    expect(parseScript("[a]\nWrite to me @home")).toEqual(new Map([["a", ["Write to me @home"]]]));
  },
  glossary: (e) => expect(parseGlossary(e).get("waypoint")).toBe("A place you stop on the way, to look around."),
  nudges: (e) => {
    const nudges = parseSections(e).flatMap((s) => s.lines);
    expect(nudges).toEqual(["a small one", "one from a rainy day"]);
    // The full stop is dropped, so the sentence ends once; the words around the nudge are shared.txt's.
    expect(nudgeWords("a small one.")).toBe(copyFrom("interface/shared.txt")("memory.perhaps", { nudge: "a small one" }));
  },
  interface: (e) => {
    const sections = parseSections(e);
    expect(sections.map((s) => s.name)).toEqual(["load.lighten", "goals.five-year-mark-for"]);
    expect(fillPlaceholders(sections[1]!.lines[0]!, { area: "Health" })).toBe("Your 5-year mark for Health");
  },
  "change-list": (e) => {
    const list = parseChangeList(e);
    expect(list.flags).toMatchObject([{ screen: "onboarding/levels", action: "merge", with: "onboarding/levels-intro", note: "Say it once.", date: "2026-12-11" }]);
    expect(list.cards).toMatchObject([{ title: "Read more", icon: "book-open", examples: ["Read twelve books this year"] }]);
  },
  "quiet-corrections": (e) => {
    const saved = applyEdits("meetings/quarterly-pool.txt", e, new Map([[3, "  +  Who   saw it with you? "]]));
    expect(saved.text).toBe(e);
  },
};

describe("the syntax cheat sheet", () => {
  it.each(SYNTAX.map((r) => [r.id, r] as const))("is true to the parsers: %s", (id, r) => {
    expect(CHECKS[id], `no check for ${id}`).toBeDefined();
    CHECKS[id]!(r.example);
    // Every example is something the wording editor can read too.
    if (r.file !== "editor-changes.md") {
      expect(kindOf(r.file), r.file).not.toBeNull();
      expect(entriesOf(r.file, r.example).length, id).toBeGreaterThan(0);
    }
  });

  it("is the same in the editor and in docs/content-syntax.md", () => {
    expect(readFileSync("docs/content-syntax.md", "utf8")).toBe(syntaxMarkdown());
  });

  it("uses only invented words", () => {
    expect(rule("tags")).toContain("example-tradition");
  });
});
