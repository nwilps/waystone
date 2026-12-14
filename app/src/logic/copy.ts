/**
 * The interface's own words: labels, buttons, hints, empty states, the
 * sentences around a name or a number. They live in `content/interface/`,
 * one file per part of the app, so Noah can change any of them without
 * touching code (ADR-0027).
 *
 * Each file is in the content format (ADR-0004): a `[key]` line, then the
 * words on one line under it, `{placeholders}` filled in by the code. A key
 * names where the words are used: `levels.core-detail`, `common.continue`.
 * Words are trimmed, so a space that joins two pieces stays in the code.
 * Pure: no DOM.
 */
import { contentText } from "./content-files.ts";
import { fillPlaceholders, parseSections } from "./content.ts";

/**
 * Words that may be left empty (Noah, 2026-12-14): the small line above a
 * step's heading, which says where in the meeting it is. Emptied in the
 * wording editor, it isn't shown at all. Every other key needs words. As
 * `path|key`.
 */
export const MAY_BE_EMPTY: ReadonlySet<string> = new Set([
  "interface/onboarding.txt|common.half-before",
  "interface/onboarding.txt|common.half-first",
  "interface/onboarding.txt|common.half-second",
  "interface/meetings.txt|common.meeting-label",
  "interface/meetings.txt|common.first-half-label",
  "interface/meetings.txt|common.second-half-label",
]);

const parsed = new Map<string, { text: string; words: Map<string, string> }>();

/** A copy file's words by key, read again only when its text has changed. */
export function copyWords(path: string): ReadonlyMap<string, string> {
  const text = contentText(path);
  const known = parsed.get(path);
  if (known?.text === text) return known.words;
  const words = new Map(parseSections(text).map((s) => [s.name, s.lines.join(" ")]));
  parsed.set(path, { text, words });
  return words;
}

export type Copy = (key: string, fill?: Readonly<Record<string, string | number>>) => string;

/** The words in one copy file, by key: `t("load.lighten")`, `t("halfway.so-far", { duration })`. */
export function copyFrom(path: string): Copy {
  return (key, fill = {}) => {
    const words = copyWords(path).get(key);
    if (words === undefined) throw new Error(`${path} has no words for [${key}].`);
    return fillPlaceholders(words, Object.fromEntries(Object.entries(fill).map(([k, v]) => [k, String(v)])));
  };
}
