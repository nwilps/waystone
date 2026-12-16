/**
 * Reads the small Markdown the report is written in (ADR-0032), so the
 * meeting's last slide can show the report as it will look: headings, ---
 * rules, paragraphs with hard line breaks, tables, quote blocks, lists and
 * task boxes, fenced blocks, and **bold** and *italics* inside a line. Only
 * what `report.ts` writes; anything else is a plain paragraph.
 *
 * Pure: text in, blocks out. `ui/markdown.ts` draws them.
 */

export type Inline = { readonly kind: "text" | "bold" | "italic"; readonly children?: readonly Inline[]; readonly text?: string } | { readonly kind: "break" };

export type Block =
  | { readonly kind: "heading"; readonly level: number; readonly content: readonly Inline[] }
  | { readonly kind: "rule" }
  | { readonly kind: "paragraph"; readonly content: readonly Inline[] }
  | { readonly kind: "quote"; readonly blocks: readonly Block[] }
  | { readonly kind: "list"; readonly items: readonly { readonly task: boolean; readonly content: readonly Inline[] }[] }
  | { readonly kind: "table"; readonly head: readonly (readonly Inline[])[]; readonly align: readonly ("left" | "right")[]; readonly rows: readonly (readonly (readonly Inline[])[])[] }
  | { readonly kind: "code"; readonly text: string };

/** **bold**, *italics* (nested either way) and "  " line ends as breaks; a \| is a plain bar. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  const flush = () => {
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("\\|", i)) {
      plain += "|";
      i += 2;
    } else if (text.startsWith("  \n", i)) {
      flush();
      out.push({ kind: "break" });
      i += 3;
    } else if (text[i] === "\n") {
      plain += " ";
      i += 1;
    } else if (text.startsWith("**", i)) {
      const end = text.indexOf("**", i + 2);
      if (end < 0) {
        plain += "**";
        i += 2;
        continue;
      }
      flush();
      out.push({ kind: "bold", children: parseInline(text.slice(i + 2, end)) });
      i = end + 2;
    } else if (text[i] === "*") {
      // The closing star: the next single one, not part of a **.
      let end = i + 1;
      while (end < text.length && (text[end] !== "*" || text[end + 1] === "*")) end += text.startsWith("**", end) ? 2 : 1;
      if (end >= text.length) {
        plain += "*";
        i += 1;
        continue;
      }
      flush();
      out.push({ kind: "italic", children: parseInline(text.slice(i + 1, end)) });
      i = end + 1;
    } else {
      plain += text[i];
      i += 1;
    }
  }
  flush();
  return out;
}

/** A table row's cells, split on bars that aren't escaped. */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split(/(?<!\\)\|/).map((c) => c.trim());
}

const isTableLine = (line: string) => line.trim().startsWith("|");

export function parseMarkdown(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.trim() === "") {
      i += 1;
    } else if (line.startsWith("```")) {
      const end = lines.findIndex((l, j) => j > i && l.startsWith("```"));
      const stop = end < 0 ? lines.length : end;
      blocks.push({ kind: "code", text: lines.slice(i + 1, stop).join("\n") });
      i = stop + 1;
    } else if (/^#{1,6} /.test(line)) {
      const level = line.indexOf(" ");
      blocks.push({ kind: "heading", level, content: parseInline(line.slice(level + 1)) });
      i += 1;
    } else if (/^---+\s*$/.test(line)) {
      blocks.push({ kind: "rule" });
      i += 1;
    } else if (line.startsWith(">")) {
      const inner: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) inner.push(lines[i++]!.replace(/^> ?/, ""));
      blocks.push({ kind: "quote", blocks: parseMarkdown(inner.join("\n")) });
    } else if (/^- /.test(line)) {
      const items: { task: boolean; content: Inline[] }[] = [];
      while (i < lines.length && /^- /.test(lines[i]!)) {
        const item = lines[i++]!.slice(2);
        const task = item.startsWith("[ ] ");
        items.push({ task, content: parseInline(task ? item.slice(4) : item) });
      }
      blocks.push({ kind: "list", items });
    } else if (isTableLine(line) && i + 1 < lines.length && /^\|?[\s|:-]+\|?$/.test(lines[i + 1]!.trim()) && lines[i + 1]!.includes("-")) {
      const head = cells(line).map(parseInline);
      const align = cells(lines[i + 1]!).map((c) => (c.endsWith(":") ? ("right" as const) : ("left" as const)));
      i += 2;
      const rows: Inline[][][] = [];
      while (i < lines.length && isTableLine(lines[i]!)) rows.push(cells(lines[i++]!).map(parseInline));
      blocks.push({ kind: "table", head, align, rows });
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i]!.trim() !== "" && !/^(#{1,6} |---+\s*$|>|- |```)/.test(lines[i]!) && !isTableLine(lines[i]!)) para.push(lines[i++]!);
      blocks.push({ kind: "paragraph", content: parseInline(para.join("\n")) });
    }
  }
  return blocks;
}
