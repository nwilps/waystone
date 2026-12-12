/**
 * DEV-TOOLS (ADR-0029): the invisible marks Edit words puts around each line
 * of words while it is on, so a word on the paper can be traced back to its
 * line in `content/`. Temporary. Pure: no DOM.
 *
 * A marked line reads `OPEN id SEP words CLOSE`, where the id is written in
 * four zero-width characters and every mark is a format character that
 * neither `trim()` nor `\s` touches, so the parsers read a marked file just
 * as they read the plain one. Marks are only ever added in a dev build, with
 * Edit words (or the wording editor's preview) on, and are taken off again
 * before anything reaches the paper or the shell.
 *
 * Questions and nudges are never marked: saved answers are found again by
 * their exact words. Nor are the few interface lines saved as data, or read
 * as a list. Those are found by their words instead (`matcherFor`).
 */
import { PLACEHOLDER } from "../logic/content.ts";
import { entriesOf, kindOf, type Entry } from "./wording.ts";

export const OPEN = "⁢";
export const SEP = "⁣";
export const CLOSE = "⁤";
const DIGITS = ["​", "‌", "‍", "⁠"] as const;
const MARK = /⁢([​‌‍⁠]+)⁣/g;

/** Any mark at all: the quick test before the real work. */
export const hasMarks = (text: string) => text.includes(OPEN) || text.includes(CLOSE);

export function encodeId(id: number): string {
  let out = "";
  do {
    out = DIGITS[id % 4] + out;
    id = Math.floor(id / 4);
  } while (id > 0);
  return out;
}

export function decodeId(digits: string): number {
  return [...digits].reduce((n, d) => n * 4 + DIGITS.indexOf(d as (typeof DIGITS)[number]), 0);
}

export const mark = (id: number, words: string) => OPEN + encodeId(id) + SEP + words + CLOSE;

/** Text with every mark taken off. Zero-width characters outside a mark (an emoji's joiner) stay. */
export const strip = (text: string) => (hasMarks(text) ? text.replace(MARK, "").replaceAll(CLOSE, "") : text);

/** A value with every string in it stripped, for what is sent to the shell. */
export function stripDeep<T>(value: T): T {
  if (typeof value === "string") return strip(value) as T;
  if (Array.isArray(value)) return value.map(stripDeep) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripDeep(v)])) as T;
  }
  return value;
}

/** One marked stretch of a text, in the stripped text's positions. */
export interface Segment {
  readonly id: number;
  readonly start: number;
  readonly end: number;
  /** False when the text ends before its close: the rest of the line is elsewhere. */
  readonly closed: boolean;
  /** How many segments it sits inside. */
  readonly depth: number;
}

/** A marked text, stripped, and where each line's words sit in it. */
export function readMarks(text: string): { text: string; segments: Segment[] } {
  if (!hasMarks(text)) return { text, segments: [] };
  let out = "";
  const open: { id: number; start: number; depth: number }[] = [];
  const segments: Segment[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === OPEN) {
      MARK.lastIndex = i;
      const found = MARK.exec(text);
      if (found && found.index === i) {
        open.push({ id: decodeId(found[1]!), start: out.length, depth: open.length });
        i += found[0].length;
        continue;
      }
    } else if (ch === CLOSE) {
      const top = open.pop();
      if (top) segments.push({ ...top, end: out.length, closed: true });
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  for (const top of open) segments.push({ ...top, end: out.length, closed: false });
  segments.sort((a, b) => a.start - b.start || a.depth - b.depth);
  return { text: out, segments };
}

// ---------------------------------------------------------------- which lines are marked

/** Interface lines never marked: saved as data, or read as a list rather than shown whole. */
export const UNMARKED: ReadonlySet<string> = new Set([
  "interface/onboarding.txt|area-goals.picture",
  "interface/onboarding.txt|categories.merged-name",
  "interface/onboarding.txt|common.setup-removal",
  "interface/onboarding.txt|common.setup-combined",
  "interface/onboarding.txt|categories.number-words",
]);

/** Whether a line's words are marked, or found by their words. */
export function marked(entry: Entry): boolean {
  const kind = kindOf(entry.path);
  if (kind === "prompts" || kind === "nudges") return false;
  return !UNMARKED.has(`${entry.path}|${entry.section}`);
}

/** Every line of words, numbered: a mark's id is its place here. */
export class Registry {
  private readonly ids = new Map<string, number>();
  private readonly lines: { path: string; line: number }[] = [];

  idOf(path: string, line: number): number {
    const key = `${path}|${line}`;
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.lines.length;
      this.ids.set(key, id);
      this.lines.push({ path, line });
    }
    return id;
  }

  find(id: number): { path: string; line: number } | undefined {
    return this.lines[id];
  }
}

/** A content file with each line of words that is marked wrapped in its mark. Lines stay where they were. */
export function decorate(path: string, text: string, registry: Registry): string {
  const entries = entriesOf(path, text).filter(marked);
  if (entries.length === 0) return text;
  const lines = text.split("\n");
  for (const e of entries) {
    const raw = lines[e.line - 1]!;
    const cr = raw.endsWith("\r") ? "\r" : "";
    lines[e.line - 1] = e.indent + e.marker + mark(registry.idOf(path, e.line), e.words) + e.tags + cr;
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------- words with their blanks filled

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** Words as compared: a closing full stop can be dropped where a line is quoted (a nudge). */
const plainKey = (s: string) => squash(s).replace(/[.!]$/, "");

/** A line's words as a pattern: its `{placeholders}` match anything, one group each. */
function patternOf(words: string): { pattern: RegExp; names: string[] } {
  const names: string[] = [];
  let source = "";
  let last = 0;
  for (const m of squash(words).matchAll(PLACEHOLDER)) {
    source += escape(squash(words).slice(last, m.index));
    source += "(.+?)";
    names.push(m[1]!);
    last = m.index! + m[0].length;
  }
  source += escape(squash(words).slice(last));
  return { pattern: new RegExp(`^${source}$`, "s"), names };
}

/**
 * What each placeholder was filled with, read off the words on the paper, or
 * null if they aren't these words.
 */
export function fillsFrom(words: string, shown: string): Record<string, string> | null {
  const { pattern, names } = patternOf(words);
  const found = pattern.exec(squash(shown));
  if (!found) return null;
  return Object.fromEntries(names.map((name, i) => [name, found[i + 1]!]));
}

/** New words with the same blanks filled as the old words had on the paper; the new words as written if that can't be read. */
export function refill(oldWords: string, newWords: string, shown: string): string {
  const fills = fillsFrom(oldWords, shown) ?? {};
  return newWords.replace(PLACEHOLDER, (whole, name: string) => fills[name] ?? whole);
}

/** Enough letters that the words can't be mistaken for any other: blanks alone match everything. */
const distinct = (words: string) => squash(words.replace(PLACEHOLDER, "")).replace(/[^\p{L}\p{N}]/gu, "").length >= 6;

/**
 * Finds lines by the words on the paper, for the lines that aren't marked
 * and for words read before the marks were on. Exact matches come first.
 */
export function matcherFor(entries: readonly Entry[]): (shown: string) => Entry[] {
  const plain = new Map<string, Entry[]>();
  const blanks: { entry: Entry; pattern: RegExp }[] = [];
  for (const e of entries) {
    if (e.words.match(PLACEHOLDER)) {
      if (distinct(e.words)) blanks.push({ entry: e, pattern: patternOf(e.words).pattern });
    } else plain.set(plainKey(e.words), [...(plain.get(plainKey(e.words)) ?? []), e]);
  }
  return (shown) => {
    const text = squash(shown);
    if (text === "" || text.length > 600) return [];
    const exact = plain.get(plainKey(text));
    if (exact) return exact;
    return blanks.filter((b) => b.pattern.test(text)).map((b) => b.entry);
  };
}
