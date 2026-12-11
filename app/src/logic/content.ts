/**
 * Reads the content files that ship with the app (ADR-0004): sections under
 * `[name]` lines, one entry per line, `#` lines ignored. A prompts file's
 * sections are buckets of questions; a script's are moments of paragraphs.
 *
 * A question can carry quiet tags (ADR-0021), written as `@tag` words at the
 * end of its line, or at the end of its bucket line for every question under
 * it: `[stillness] @spiritual`. Tags decide who is asked; they are never
 * shown. A file without tags reads as it always did.
 *
 * A line starting with `+ ` under a question is a follow-up (ADR-0026): its
 * own field on the question's screen, saved as its own answer under the same
 * bucket. A bucket line ending in `draw N` makes one screen whose first line
 * is its heading and whose follow-ups are the set N fields are drawn from.
 */

export interface Section {
  readonly name: string;
  /** A `draw N` bucket's N. */
  readonly draw?: number;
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
  const out: { name: string; tags: string[]; lines: string[]; draw?: number }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const { text: bare, tags } = splitTags(line);
    const header = /^\[(.+)\](?:\s+draw\s+(\d+))?$/.exec(bare);
    if (header) out.push({ name: header[1]!.trim(), tags, lines: [], ...(header[2] ? { draw: Number(header[2]) } : {}) });
    else if (out.length > 0) out.at(-1)!.lines.push(line);
  }
  return out;
}

/** A follow-up field under a question (ADR-0026). */
export interface FollowUp {
  readonly text: string;
  readonly tags: readonly string[];
}

export interface Prompt {
  readonly bucket: string;
  /** The question; for a drawn screen, its heading, which is not a field. */
  readonly text: string;
  /** Who it is for (ADR-0021); none means everyone. */
  readonly tags: readonly string[];
  /** Further fields on the same screen, in order. */
  readonly followUps: readonly FollowUp[];
  /** For a drawn screen: how many of the follow-ups are drawn as its fields. */
  readonly draw: number | null;
}

const FOLLOW_UP = /^\+\s+/;

/**
 * Every prompt in a file, in order, with its bucket's tags and its own, and
 * its follow-ups. A follow-up with no question above it is read as a question.
 */
export function parsePrompts(text: string): Prompt[] {
  return parseSections(text).flatMap((s) => {
    const out: { bucket: string; text: string; tags: string[]; followUps: FollowUp[]; draw: number | null }[] = [];
    const draw = s.draw ?? null;
    for (const line of s.lines) {
      const follow = FOLLOW_UP.test(line);
      const own = splitTags(line.replace(FOLLOW_UP, ""));
      if (follow && out.length > 0) out.at(-1)!.followUps.push({ text: own.text, tags: own.tags });
      else out.push({ bucket: s.name, text: own.text, tags: [...new Set([...s.tags, ...own.tags])], followUps: [], draw });
    }
    return out;
  });
}

/** Every field a prompt's screen can hold, in order: the question, then its follow-ups. A drawn screen's heading is not one. */
export function fieldsOf(prompt: Prompt): string[] {
  return prompt.draw === null ? [prompt.text, ...prompt.followUps.map((f) => f.text)] : prompt.followUps.map((f) => f.text);
}

/** A script's lines with a leading `= ` line taken as the screen's heading. */
export function headed(lines: readonly string[]): { heading: string | undefined; lines: string[] } {
  const first = lines[0];
  if (first?.startsWith("= ")) return { heading: first.slice(2).trim(), lines: lines.slice(1) };
  return { heading: undefined, lines: [...lines] };
}

/** `{placeholders}`: lowercase letters and `-` between braces. */
export const PLACEHOLDER = /\{([a-z-]+)\}/g;

/** A line with its `{placeholders}` filled in; one with no value stays as written. */
export function fillPlaceholders(line: string, fill: Readonly<Record<string, string>>): string {
  return line.replace(PLACEHOLDER, (whole, key: string) => fill[key] ?? whole);
}

/** A script's moments by name, with `{placeholders}` filled in. */
export function parseScript(text: string, fill: Readonly<Record<string, string>> = {}): Map<string, string[]> {
  return new Map(parseSections(text).map((s) => [s.name, s.lines.map((line) => fillPlaceholders(line, fill))]));
}
