import { describe, expect, it } from "vitest";
import { flowMap, fillFor, type Preview } from "../../../app/src/dev/flow-map.ts";
import { entriesOf } from "../../../app/src/dev/wording.ts";
import { FILES, NOT_EDITABLE, screens } from "../../../app/src/dev/wording-screens.ts";
import { CONTENT_PATHS, contentText } from "../../../app/src/logic/content-files.ts";
import { fillPlaceholders } from "../../../app/src/logic/content.ts";

// DEV-TOOLS (ADR-0027): what the wording editor lists. Temporary.
const christian: Preview = { faith: "faith", tradition: "christian" };

describe("the wording editor's list", () => {
  it("has every step of every meeting, in the flow map's order, keyed as the change list keys them", () => {
    const list = screens(christian);
    for (const section of flowMap(christian)) {
      expect(list.filter((s) => s.group === section.kind).map((s) => s.id)).toEqual(section.steps.map((s) => `${section.kind}/${s.step}`));
    }
    expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
  });

  it("shows each step its own script words and its question, as the flow map does", () => {
    for (const s of screens(christian).filter((s) => s.step)) {
      const kind = s.group as "onboarding" | "quarterly" | "yearly";
      const script = s.parts.filter((p) => p.path.endsWith("script.txt"));
      const words = script.flatMap((p) => entriesOf(p.path, contentText(p.path)).filter((e) => p.lines.includes(e.line)).map((e) => fillPlaceholders(e.role === "heading" ? `= ${e.words}` : e.words, fillFor(kind))));
      // The flow map's goals step shows only its first line; the rest are there too.
      expect(words.slice(0, s.step!.script.length), s.id).toEqual(s.step!.script);
      for (const q of s.step!.questions) {
        const part = s.parts.find((p) => !p.path.startsWith("interface/") && !p.path.endsWith("script.txt"))!;
        expect(entriesOf(part.path, contentText(part.path)).filter((e) => part.lines.includes(e.line)).map((e) => e.words), s.id).toEqual([q.text, ...q.followUps.map((f) => f.text)]);
      }
    }
  });

  it("leaves no line of words out of reach", () => {
    const list = screens(christian);
    for (const path of CONTENT_PATHS.filter((p) => p.startsWith("interface/"))) {
      const reached = new Set(list.flatMap((s) => s.parts.filter((p) => p.path === path).flatMap((p) => p.lines)));
      for (const e of entriesOf(path, contentText(path))) expect(reached.has(e.line), `${path} [${e.section}]`).toBe(true);
    }
    // Every file opens whole, but the brand art.
    expect(FILES.map((f) => f.path)).toEqual(CONTENT_PATHS);
    expect(NOT_EDITABLE.length).toBeGreaterThan(0);
  });
});
