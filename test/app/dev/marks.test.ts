import { describe, expect, it } from "vitest";
import { CLOSE, OPEN, Registry, UNMARKED, decodeId, decorate, encodeId, fillsFrom, mark, matcherFor, readMarks, refill, strip, stripDeep } from "../../../app/src/dev/marks.ts";
import { entriesOf, kindOf } from "../../../app/src/dev/wording.ts";
import { parsePrompts, parseScript, parseSections } from "../../../app/src/logic/content.ts";
import { CONTENT_PATHS, plainContentText } from "../../../app/src/logic/content-files.ts";
import { copyWords } from "../../../app/src/logic/copy.ts";
import { parseGlossary } from "../../../app/src/logic/glossary.ts";

/*
 * DEV-TOOLS (ADR-0029), temporary: Edit words' invisible marks. The real
 * content files are read, but no words from them are pinned here.
 */

const FILES = CONTENT_PATHS.filter((p) => kindOf(p) !== null);

describe("Edit words' marks", () => {
  it("write any id in zero-width characters and read it back", () => {
    for (const id of [0, 1, 3, 4, 17, 255, 1024, 99999]) {
      expect(decodeId(encodeId(id))).toBe(id);
      expect(encodeId(id).trim()).toBe(encodeId(id));
      expect(/\s/.test(encodeId(id))).toBe(false);
    }
  });

  it.each(FILES)("leave %s reading exactly as before once the marks are taken off", (path) => {
    const plain = plainContentText(path);
    const marked = decorate(path, plain, new Registry());
    expect(marked.split("\n")).toHaveLength(plain.split("\n").length);
    const read = (text: string) => JSON.stringify([parseSections(text), parsePrompts(text), [...parseScript(text)], [...parseGlossary(text)]]);
    expect(strip(read(marked))).toBe(read(plain));
  });

  it("mark every line of words but the questions, the nudges and the few lines kept as data", () => {
    const registry = new Registry();
    for (const path of FILES) {
      const plain = plainContentText(path);
      const marked = decorate(path, plain, registry).split("\n");
      for (const e of entriesOf(path, plain)) {
        const kind = kindOf(path);
        const expectMark = kind !== "prompts" && kind !== "nudges" && !UNMARKED.has(`${path}|${e.section}`);
        const { segments } = readMarks(marked[e.line - 1]!);
        expect(segments.length, `${path} line ${e.line}`).toBe(expectMark ? 1 : 0);
        if (expectMark) expect(registry.find(segments[0]!.id)).toEqual({ path, line: e.line });
      }
    }
  });

  it("name only lines the interface files really have", () => {
    for (const key of UNMARKED) {
      const [path, section] = key.split("|") as [string, string];
      expect(copyWords(path).get(section)?.trim(), key).toBeTruthy();
    }
  });

  it("are found where they sit, nested or cut short, and taken off cleanly", () => {
    const inner = mark(2, "Sam");
    const text = `${mark(1, `Hello, ${inner}.`)} And ${OPEN}${encodeId(3)}⁣more`;
    const read = readMarks(text);
    expect(read.text).toBe("Hello, Sam. And more");
    expect(read.segments).toEqual([
      { id: 1, start: 0, end: 11, closed: true, depth: 0 },
      { id: 2, start: 7, end: 10, closed: true, depth: 1 },
      { id: 3, start: 16, end: 20, closed: false, depth: 0 },
    ]);
    expect(strip(text)).toBe("Hello, Sam. And more");
    // A joiner inside an emoji isn't a mark, and stays.
    const family = "\u{1F468}‍\u{1F469}";
    expect(strip(`${family} ${mark(5, "words")}`)).toBe(`${family} words`);
    expect(strip(`stray ${CLOSE}close`)).toBe("stray close");
  });

  it("are taken off everything sent to the shell", () => {
    const sent = { name: mark(1, "Example area"), nested: { list: [mark(2, "one"), 3, null] }, when: new Date(0) };
    const clean = stripDeep(sent);
    expect(clean).toEqual({ name: "Example area", nested: { list: ["one", 3, null] }, when: new Date(0) });
    expect(JSON.stringify(clean)).not.toMatch(/[⁢⁣⁤]/);
  });

  it("read the blanks off the paper, and fill the new words with them", () => {
    expect(fillsFrom("Area {number} of {total}", "Area 2 of 5")).toEqual({ number: "2", total: "5" });
    expect(fillsFrom("Area {number} of {total}", "Something else")).toBeNull();
    expect(refill("Area {number} of {total}", "{number} / {total} areas", "Area 2 of 5")).toBe("2 / 5 areas");
    // A new blank nothing filled stays as written, for the save's check to catch.
    expect(refill("Hello", "Hello {name}", "Hello")).toBe("Hello {name}");
  });

  it("find lines by their words, blanks and all, but never by blanks alone", () => {
    const entry = (section: string, words: string) => ({ path: "interface/example.txt", line: 1, section, role: "words" as const, words, indent: "", marker: "", tags: "", first: true });
    const match = matcherFor([entry("a", "Plain words here."), entry("b", "Due in {count} days"), entry("c", "{first} and {second}")]);
    expect(match("Plain words here.").map((e) => e.section)).toEqual(["a"]);
    expect(match("  Plain   words here ").map((e) => e.section)).toEqual(["a"]);
    expect(match("Due in 3 days").map((e) => e.section)).toEqual(["b"]);
    expect(match("Gym and Body")).toEqual([]);
    expect(match("")).toEqual([]);
  });
});
