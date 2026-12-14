/**
 * DEV-TOOLS (ADR-0027): the wording editor's model of a content file, and
 * its saving. Temporary. Pure: no DOM.
 *
 * A file is kept as its lines, each with its own line end, so writing it back
 * untouched gives the very same bytes. The editor changes words only: a
 * line's indent, its `+ ` or `= ` marker and its quiet `@tags` stay as they
 * were written, and every line it didn't touch is left alone.
 *
 * Which lines are words, and what each one is, is read with the real parser
 * (`logic/content.ts`), and every save is checked with it too: an edit may
 * change words, never how the file is read. Small slips are put right
 * quietly; only a real problem is said, with the line and what to do.
 */
import { PLACEHOLDER, headed, parsePrompts, parseScript, parseSections, splitTags } from "../logic/content.ts";
import { MAY_BE_EMPTY } from "../logic/copy.ts";
import { parseGlossary } from "../logic/glossary.ts";

/** How a content file is read. */
export type FileKind = "script" | "prompts" | "glossary" | "nudges" | "copy";

export function kindOf(path: string): FileKind | null {
  if (path.startsWith("interface/")) return "copy";
  if (path === "glossary.txt") return "glossary";
  if (path === "memory-nudges.txt") return "nudges";
  if (path.endsWith("script.txt")) return "script";
  if (/(prompts|questionnaire|pool)\.txt$/.test(path)) return "prompts";
  return null;
}

/** What a file is, in a few plain words. */
export function fileWords(path: string): string {
  const kind = kindOf(path);
  if (kind === "script") return "What Waystone says at each moment";
  if (kind === "prompts") return path.endsWith("pool.txt") ? "The question pool, drawn at random" : path.endsWith("questionnaire.txt") ? "The questionnaire, always asked" : "The reflections, in order";
  if (kind === "glossary") return "The Waystone words and their reminders";
  if (kind === "nudges") return "The memory prompts' nudges";
  if (kind === "copy") return "The interface's own words: labels, buttons, hints";
  return "";
}

/** The `{placeholders}` each script's words can use: the ones its screen fills in. */
export const SCRIPT_FILLS: Readonly<Record<string, readonly string[]>> = {
  "onboarding/script.txt": ["name", "year", "next-year"],
  "meetings/quarterly-script.txt": ["name", "quarter", "next-quarter", "year", "next-year"],
  "meetings/yearly-script.txt": ["name", "quarter", "next-quarter", "year", "next-year"],
};

// ---------------------------------------------------------------- lines, kept byte for byte

export interface Doc {
  readonly lines: string[];
  /** Each line's own end: "\n", "\r\n", or "" for a last line without one. */
  readonly ends: string[];
}

export function splitDoc(text: string): Doc {
  const lines: string[] = [];
  const ends: string[] = [];
  const pattern = /\r?\n/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    lines.push(text.slice(last, match.index));
    ends.push(match[0]);
    last = match.index! + match[0].length;
  }
  if (last < text.length) {
    lines.push(text.slice(last));
    ends.push("");
  }
  return { lines, ends };
}

export const joinDoc = (doc: Doc) => doc.lines.map((line, i) => line + doc.ends[i]).join("");

// ---------------------------------------------------------------- the words in a file

export type Role = "heading" | "paragraph" | "question" | "follow-up" | "reminder" | "nudge" | "words";

/** One line of words, as the editor shows it. */
export interface Entry {
  readonly path: string;
  /** The line in the file, from 1. */
  readonly line: number;
  readonly section: string;
  readonly role: Role;
  /** The words, without indent, marker or tags. */
  readonly words: string;
  readonly indent: string;
  /** `= ` or `+ ` exactly as written, or "". */
  readonly marker: string;
  /** Quiet tags exactly as written (` @faith`), or "". */
  readonly tags: string;
  /** The first line of words in its section. */
  readonly first: boolean;
}

export const ROLE_WORDS: Readonly<Record<Role, string>> = {
  heading: "Heading",
  paragraph: "Paragraph",
  question: "Question",
  "follow-up": "Follow-up",
  reminder: "Reminder",
  nudge: "Nudge",
  words: "Words",
};

const FOLLOW_UP = /^\+\s+/;
/** A key whose words may be emptied: the line above a step's heading (`MAY_BE_EMPTY`). */
const mayBeEmpty = (path: string, section: string | null) => section !== null && MAY_BE_EMPTY.has(`${path}|${section}`);
const isSkipped = (trimmed: string) => trimmed === "" || trimmed.startsWith("#");
/** A `[section]` line, as the real parser sees it. */
const isHeader = (trimmed: string) => parseSections(trimmed).length > 0;

/** Every line of words in a file, in order, read as the parser reads it. */
export function entriesOf(path: string, text: string): Entry[] {
  const kind = kindOf(path);
  if (!kind) return [];
  const out: Entry[] = [];
  const doc = splitDoc(text);
  let section: string | null = null;
  let first = false;
  let asked = false;
  doc.lines.forEach((raw, i) => {
    const trimmed = raw.trim();
    // A key that may be empty, emptied: its blank line just under the key is still its line, to fill again.
    if (trimmed === "" && first && kind === "copy" && mayBeEmpty(path, section) && isHeader(doc.lines[i - 1]?.trim() ?? "") && emptyBelow(doc.lines, i)) {
      out.push({ path, line: i + 1, section: section!, role: "words", words: "", indent: "", marker: "", tags: "", first });
      first = false;
      return;
    }
    if (isSkipped(trimmed)) return;
    if (isHeader(trimmed)) {
      section = parseSections(trimmed)[0]!.name;
      first = true;
      asked = false;
      return;
    }
    if (section === null) return;
    const indent = raw.slice(0, raw.length - raw.trimStart().length);
    let role: Role;
    let marker = "";
    let words = trimmed;
    let tags = "";
    if (kind === "script") {
      role = first && trimmed.startsWith("= ") ? "heading" : "paragraph";
      if (role === "heading") marker = /^=\s+/.exec(trimmed)![0];
    } else if (kind === "prompts") {
      // As `parsePrompts`: a `+ ` line with no question above it in its bucket is a question.
      const follow = FOLLOW_UP.exec(trimmed);
      role = follow && asked ? "follow-up" : "question";
      if (follow && asked) marker = follow[0];
      asked = true;
      const rest = trimmed.slice(marker.length);
      const own = splitTags(rest);
      words = own.tags.length > 0 ? own.text : rest;
      tags = rest.slice(words.length);
    } else role = kind === "glossary" ? "reminder" : kind === "nudges" ? "nudge" : "words";
    if (kind !== "prompts") words = trimmed.slice(marker.length);
    out.push({ path, line: i + 1, section, role, words, indent, marker, tags, first });
    first = false;
  });
  return out;
}

/** Whether no words follow line `i` before the next `[key]` or the end: the key holds none. */
function emptyBelow(lines: readonly string[], i: number): boolean {
  for (const raw of lines.slice(i + 1)) {
    const trimmed = raw.trim();
    if (isHeader(trimmed)) return true;
    if (!isSkipped(trimmed)) return false;
  }
  return true;
}

// ---------------------------------------------------------------- saving

export interface Problem {
  readonly path: string;
  readonly line: number;
  readonly message: string;
}

export type Saved = { readonly text: string; readonly problem?: undefined } | { readonly text?: undefined; readonly problem: Problem };

/** Words as typed, tidied: one line, single spaces, no doubled marker. */
export function tidy(words: string, role: Role): string {
  let out = words.replace(/\s+/g, " ").trim();
  if (role === "follow-up") out = out.replace(/^\+\s*/, "");
  if (role === "heading") out = out.replace(/^=\s+/, "");
  return out;
}

const placeholdersIn = (text: string) => [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!);
const listWords = (names: readonly string[]) => {
  const braced = names.map((n) => `{${n}}`);
  return braced.length <= 1 ? braced.join("") : `${braced.slice(0, -1).join(", ")} and ${braced.at(-1)}`;
};

/** Why a line's new words can't be written, in a plain sentence, or null. */
function lineProblem(entry: Entry, words: string, kind: FileKind): string | null {
  const at = `Line ${entry.line}`;
  if (words === "" && kind === "copy" && mayBeEmpty(entry.path, entry.section)) return null;
  if (words === "") return `${at} is empty. Put some words back. To take a line out, flag the screen for Claude instead.`;
  if (words.startsWith("#")) return `${at} starts with #, which makes the whole line a comment, so it would disappear. Start it with a word.`;
  if (isHeader(entry.marker + words)) return `${at} looks like a [section] line, which would start a new section. Take the square brackets off.`;
  if (kind === "prompts" && entry.role === "question" && FOLLOW_UP.test(words)) return `${at} starts with "+ ", which would make it a follow-up of the question above. Start it with a word.`;
  if (kind === "prompts" && splitTags(words).tags.length > 0) return `${at} ends with "@${splitTags(words).tags.at(-1)}", which Waystone reads as a quiet tag, not as words. Reword the end of the line.`;
  if (kind === "script" && entry.role === "paragraph" && entry.first && /^=\s/.test(words)) return `${at} starts with "= ", which would make it the screen's heading. Start it with a word.`;
  const allowed = kind === "script" ? SCRIPT_FILLS[entry.path] ?? [] : kind === "copy" ? placeholdersIn(entry.words) : [];
  const unknown = placeholdersIn(words).find((p) => !allowed.includes(p));
  if (unknown !== undefined) {
    return allowed.length === 0
      ? `${at} has {${unknown}}, but nothing fills it in here, so it would show as written. Take the braces out.`
      : `${at} has {${unknown}}, which Waystone doesn't fill in here. It knows ${listWords(allowed)}.`;
  }
  return null;
}

/** How a file is read, as the real parsers read it: what an edit must not change. */
function shape(kind: FileKind, text: string, path: string): string {
  // A key that may be empty reads the same with its words or without.
  const sections = parseSections(text).map((s) => [s.name, s.tags, s.draw ?? null, kind === "copy" && mayBeEmpty(path, s.name) ? 1 : s.lines.length]);
  const extra =
    kind === "prompts"
      ? parsePrompts(text).map((p) => [p.bucket, p.tags, p.draw, p.followUps.map((f) => f.tags)])
      : kind === "script"
        ? [...parseScript(text)].map(([name, lines]) => [name, headed(lines).heading !== undefined])
        : kind === "glossary"
          ? [...parseGlossary(text).keys()]
          : [];
  return JSON.stringify([sections, extra]);
}

/**
 * The quiet corrections, safe on any line: no trailing spaces, one kind of
 * line end when they were mixed, and a follow-up's `+` given its space.
 */
export function correct(kind: FileKind, doc: Doc): void {
  let asked = false;
  doc.lines.forEach((raw, i) => {
    let line = raw.replace(/[ \t]+$/, "");
    const trimmed = line.trim();
    if (isHeader(trimmed)) asked = false;
    else if (kind === "prompts" && !isSkipped(trimmed)) {
      if (asked && /^\+[^\s+]/.test(trimmed)) line = line.replace("+", "+ ");
      asked = true;
    }
    doc.lines[i] = line;
  });
  const used = new Set(doc.ends.filter((e) => e !== ""));
  if (used.size > 1) doc.ends.forEach((e, i) => (doc.ends[i] = e === "" ? "" : "\n"));
}

/**
 * A file with some lines' words changed (by line, from 1), corrected and
 * checked; or the first problem, and nothing to write.
 */
export function applyEdits(path: string, text: string, edits: ReadonlyMap<number, string>): Saved {
  const kind = kindOf(path);
  if (!kind) return { problem: { path, line: 0, message: `${path} isn't a file the wording editor knows how to read.` } };
  const entries = new Map(entriesOf(path, text).map((e) => [e.line, e]));
  const doc = splitDoc(text);
  const lines = [...edits.keys()].sort((a, b) => a - b);
  for (const line of lines) {
    const entry = entries.get(line);
    if (!entry) return { problem: { path, line, message: `Line ${line} isn't a line of words any more. Open the file again.` } };
    const words = tidy(edits.get(line)!, entry.role);
    const problem = lineProblem(entry, words, kind);
    if (problem) return { problem: { path, line, message: problem } };
    doc.lines[line - 1] = entry.indent + entry.marker + words + entry.tags;
  }
  correct(kind, doc);
  const out = joinDoc(doc);
  // Measured against the file with the same quiet corrections, which may rightly change how it reads.
  const before = splitDoc(text);
  correct(kind, before);
  if (shape(kind, out, path) !== shape(kind, joinDoc(before), path)) {
    const line = lines[0] ?? 0;
    return { problem: { path, line, message: `Line ${line} changes how the file is read, not just its words. Put it back the way it was, or flag the screen for Claude.` } };
  }
  return { text: out };
}
