/**
 * Reads the content files that ship with the app (ADR-0004): sections under
 * `[name]` lines, one entry per line, `#` lines ignored. A prompts file's
 * sections are buckets of questions; a script's are moments of paragraphs.
 */

export interface Section {
  readonly name: string;
  readonly lines: readonly string[];
}

export function parseSections(text: string): Section[] {
  const out: { name: string; lines: string[] }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const header = /^\[(.+)\]$/.exec(line);
    if (header) out.push({ name: header[1]!.trim(), lines: [] });
    else if (out.length > 0) out.at(-1)!.lines.push(line);
  }
  return out;
}

export interface Prompt {
  readonly bucket: string;
  readonly text: string;
}

/** Every prompt in a file, in order. */
export function parsePrompts(text: string): Prompt[] {
  return parseSections(text).flatMap((s) => s.lines.map((line) => ({ bucket: s.name, text: line })));
}

/** A script's moments by name, with `{placeholders}` filled in. */
export function parseScript(text: string, fill: Readonly<Record<string, string>> = {}): Map<string, string[]> {
  const put = (line: string) => line.replace(/\{([a-z-]+)\}/g, (whole, key: string) => fill[key] ?? whole);
  return new Map(parseSections(text).map((s) => [s.name, s.lines.map(put)]));
}
