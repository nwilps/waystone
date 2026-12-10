/**
 * Reads the content files that ship with the app (ADR-0004): sections under
 * `[name]` lines, one entry per line, `#` lines ignored. A prompts file's
 * sections are buckets of questions; a script's are moments of paragraphs.
 *
 * A question can carry quiet tags (ADR-0021), written as `@tag` words at the
 * end of its line, or at the end of its bucket line for every question under
 * it: `[stillness] @spiritual`. Tags decide who is asked; they are never
 * shown. A file without tags reads as it always did.
 */

export interface Section {
  readonly name: string;
  /** Tags on the section's `[name]` line. */
  readonly tags: readonly string[];
  readonly lines: readonly string[];
}

/** One or more ` @tag` words closing a line: lowercase letters, digits, `-` and `:`. */
const TRAILING_TAGS = /((?:\s+@[a-z0-9][a-z0-9:-]*)+)$/;

/** A line without its trailing tags, and the tags. */
export function splitTags(line: string): { text: string; tags: string[] } {
  const match = TRAILING_TAGS.exec(line);
  if (!match) return { text: line, tags: [] };
  return { text: line.slice(0, match.index).trim(), tags: match[1]!.trim().split(/\s+/).map((t) => t.slice(1)) };
}

export function parseSections(text: string): Section[] {
  const out: { name: string; tags: string[]; lines: string[] }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const { text: bare, tags } = splitTags(line);
    const header = /^\[(.+)\]$/.exec(bare);
    if (header) out.push({ name: header[1]!.trim(), tags, lines: [] });
    else if (out.length > 0) out.at(-1)!.lines.push(line);
  }
  return out;
}

export interface Prompt {
  readonly bucket: string;
  readonly text: string;
  /** Who it is for (ADR-0021); none means everyone. */
  readonly tags: readonly string[];
}

/** Every prompt in a file, in order, with its bucket's tags and its own. */
export function parsePrompts(text: string): Prompt[] {
  return parseSections(text).flatMap((s) =>
    s.lines.map((line) => {
      const own = splitTags(line);
      return { bucket: s.name, text: own.text, tags: [...new Set([...s.tags, ...own.tags])] };
    }),
  );
}

/** A script's moments by name, with `{placeholders}` filled in. */
export function parseScript(text: string, fill: Readonly<Record<string, string>> = {}): Map<string, string[]> {
  const put = (line: string) => line.replace(/\{([a-z-]+)\}/g, (whole, key: string) => fill[key] ?? whole);
  return new Map(parseSections(text).map((s) => [s.name, s.lines.map(put)]));
}
