import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "../../../app/src/logic/markdown.ts";

/* The Markdown the report is written in, read for the Meeting report slide (ADR-0032). Invented text. */
describe("reading the report's Markdown", () => {
  it("reads bold and italics inside a line, nested, and a hard break", () => {
    expect(parseInline('**Mark:**  \n*"By the sea"*')).toEqual([
      { kind: "bold", children: [{ kind: "text", text: "Mark:" }] },
      { kind: "break" },
      { kind: "italic", children: [{ kind: "text", text: '"By the sea"' }] },
    ]);
    expect(parseInline("a \\| b")).toEqual([{ kind: "text", text: "a | b" }]);
  });

  it("reads headings, rules, tables, quote blocks, lists and task boxes", () => {
    const blocks = parseMarkdown(
      [
        "# Title",
        "",
        "---",
        "",
        "| | Felt | Gap |",
        "|---|---:|---:|",
        "| **Garden** | **60** | **−5** |",
        "",
        "> **Added:** Weeding (Garden)",
        ">",
        "> - *\"Spring\"*",
        "",
        "- [ ] Paint the shed",
        "- Weeding: twice a week",
        "",
        "```text",
        "Robin · born 1988-09-03",
        "```",
      ].join("\n"),
    );
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "rule", "table", "quote", "list", "code"]);
    const table = blocks[2] as Extract<(typeof blocks)[number], { kind: "table" }>;
    expect(table.align).toEqual(["left", "right", "right"]);
    expect(table.rows).toHaveLength(1);
    const quote = blocks[3] as Extract<(typeof blocks)[number], { kind: "quote" }>;
    expect(quote.blocks.map((b) => b.kind)).toEqual(["paragraph", "list"]);
    const list = blocks[4] as Extract<(typeof blocks)[number], { kind: "list" }>;
    expect(list.items.map((i) => i.task)).toEqual([true, false]);
  });

  it("keeps two quote blocks apart when a blank line parts them", () => {
    expect(parseMarkdown("> One\n\n> Two").map((b) => b.kind)).toEqual(["quote", "quote"]);
  });
});
