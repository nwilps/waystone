/**
 * The report drawn as it will look (ADR-0032): the blocks `logic/markdown.ts`
 * reads, as plain DOM inside one paper. Task boxes are drawn, not ticked:
 * nothing on the paper can be changed. Its headings and its tables' heads are
 * Waystone's words, where a Waystone word may be linked; everything else is
 * marked as the user's own (`data-own`), as most of it is.
 */
import { Square } from "lucide";
import { parseMarkdown, type Block, type Inline } from "../logic/markdown.ts";
import { h, icon } from "./dom.ts";

function inline(content: readonly Inline[]): (Node | string)[] {
  return content.map((part) => {
    if (part.kind === "break") return h("br");
    if (part.kind === "bold") return h("strong", {}, inline(part.children ?? []));
    if (part.kind === "italic") return h("em", {}, inline(part.children ?? []));
    return part.text ?? "";
  });
}

function block(b: Block): HTMLElement {
  switch (b.kind) {
    case "heading": {
      // The report's # is the paper's title; its levels sit under the slide's own heading.
      const tag = (["h2", "h3", "h4", "h5", "h6", "h6"] as const)[b.level - 1]!;
      return h(tag, { class: `report-heading report-heading-${b.level}` }, inline(b.content));
    }
    case "rule":
      return h("hr", { class: "report-rule" });
    case "paragraph":
      return h("p", { "data-own": true }, inline(b.content));
    case "quote":
      return h("blockquote", { class: "report-quote", "data-own": true }, b.blocks.map(block));
    case "list":
      return h(
        "ul",
        { class: "report-list", "data-own": true },
        b.items.map((item) => h("li", { class: item.task ? "report-task" : null }, item.task ? icon(Square, "icon report-box") : null, inline(item.content))),
      );
    case "table":
      return h(
        "div",
        { class: "report-table-wrap" },
        h(
          "table",
          { class: "report-table" },
          h("thead", {}, h("tr", {}, b.head.map((c, i) => h("th", { class: b.align[i] === "right" ? "number" : null }, inline(c))))),
          h("tbody", { "data-own": true }, b.rows.map((row) => h("tr", {}, row.map((c, i) => h("td", { class: b.align[i] === "right" ? "number" : null }, inline(c)))))),
        ),
      );
    case "code":
      return h("pre", { class: "report-code" }, b.text);
  }
}

/** The report's Markdown, drawn on one paper. */
export function reportPaper(markdown: string): HTMLElement {
  return h("article", { class: "report-paper" }, parseMarkdown(markdown).map(block));
}
