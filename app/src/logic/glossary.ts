/**
 * The Waystone words (ADR-0026): each one taught on its own screen the first
 * time it comes up, and after that underlined wherever it appears, with a
 * one-line reminder from `content/glossary.txt`. A word is never linked
 * before the screen that teaches it.
 *
 * A word made in Edit words (ADR-0033) has no screen to teach it, so it is
 * linked everywhere, the onboarding included: any word in the glossary that
 * isn't one of Waystone's own (`TAUGHT_ON`, `TAUGHT_AFTER_ONBOARDING`).
 * Pure: no DOM.
 */
import { parseSections } from "./content.ts";

/** Each word's one-line reminder, by the word. */
export function parseGlossary(text: string): Map<string, string> {
  return new Map(parseSections(text).map((s) => [s.name.toLowerCase(), s.lines.join(" ")]));
}

/**
 * The onboarding step that teaches each word, by the step's base name
 * ("memory" for every `memory:N`).
 */
export const TAUGHT_ON: Readonly<Record<string, string>> = {
  meeting: "cairn",
  cairn: "cairn",
  reflection: "opening",
  memory: "memory",
  "felt score": "felt",
  area: "areas-intro",
  level: "levels",
  vision: "direction",
  "year mark": "direction",
  "stepping stone": "stones-intro",
  goal: "goals-intro",
  score: "goals-intro",
  priority: "order",
  focus: "focus",
};

/** Waystone's own words taught outside the onboarding: linked only once it is over. */
export const TAUGHT_AFTER_ONBOARDING: ReadonlySet<string> = new Set(["signal"]);

/** Whether a word is one of Waystone's own; any other in the glossary was made in Edit words, and is linked everywhere. */
export const isBuiltIn = (word: string) => word in TAUGHT_ON || TAUGHT_AFTER_ONBOARDING.has(word);

/**
 * Words whose screen teaches them in a few short lines and leaves the longer
 * explanation to the reminder (ADR-0028): linked on that screen too.
 */
export const LINKED_WHERE_TAUGHT: ReadonlySet<string> = new Set(["level"]);

const base = (step: string) => step.split(":")[0]!;

/**
 * The words that may be linked on `current` in `steps`: those taught on a
 * step before it, those linked where taught, and those made in Edit words.
 */
export function taughtBefore(steps: readonly string[], current: string, words: Iterable<string>): string[] {
  const here = steps.indexOf(current);
  return [...words].filter((word) => {
    if (!isBuiltIn(word)) return true;
    const on = TAUGHT_ON[word];
    if (!on) return false;
    const at = steps.findIndex((s) => base(s) === on);
    return at >= 0 && here >= 0 && (at < here || (at === here && LINKED_WHERE_TAUGHT.has(word)));
  });
}

export type Piece = string | { readonly word: string; readonly text: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The pattern for one word, in every form it is written in: its last part
 * singular or plural ("memory" and "memories", "focus" and "focuses", "area"
 * and "areas"), its parts apart or joined by a hyphen ("year mark",
 * "year-mark", and so "10-year mark").
 */
function formOf(word: string): string {
  const parts = word.split(/\s+/).map(escape);
  const last = parts.pop()!;
  const plural = /[^aeiou]y$/i.test(last) ? `${last.slice(0, -1)}(?:y|ies)` : /(?:s|x|z|ch|sh)$/i.test(last) ? `${last}(?:es)?` : `${last}s?`;
  return [...parts, plural].join("[\\s\\u00a0-]+");
}

/**
 * A line of text cut into plain pieces and linked words: every time a word
 * appears, in any letter case, singular or plural, its parts apart or
 * hyphened. The longer word wins where two overlap ("felt score" before
 * "score").
 */
export function linkWords(text: string, words: readonly string[]): Piece[] {
  if (words.length === 0) return text ? [text] : [];
  const sorted = [...words].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`\\b(?:${sorted.map((w) => `(${formOf(w)})`).join("|")})\\b`, "gi");
  const out: Piece[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const word = sorted[match.slice(1).findIndex((g) => g !== undefined)]!.toLowerCase();
    if (match.index > last) out.push(text.slice(last, match.index));
    out.push({ word, text: match[0] });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
