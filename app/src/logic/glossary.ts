/**
 * The Waystone words (ADR-0026): each one taught on its own screen the first
 * time it comes up, and after that underlined wherever it appears, with a
 * one-line reminder from `content/glossary.txt`. A word is never linked
 * before the screen that teaches it. Pure: no DOM.
 */
import { parseSections } from "./content.ts";

/** Each word's one-line reminder, by the word. */
export function parseGlossary(text: string): Map<string, string> {
  return new Map(parseSections(text).map((s) => [s.name.toLowerCase(), s.lines.join(" ")]));
}

/**
 * The onboarding step that teaches each word, by the step's base name
 * ("memory" for every `memory:N`). A word with no step here (Signal) is
 * taught outside the onboarding, so it is linked only once that is over.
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

/**
 * Words whose screen teaches them in a few short lines and leaves the longer
 * explanation to the reminder (ADR-0028): linked on that screen too.
 */
export const LINKED_WHERE_TAUGHT: ReadonlySet<string> = new Set(["level"]);

const base = (step: string) => step.split(":")[0]!;

/** The words taught on a step before `current` in `steps`, and those linked where taught: the ones that may be linked there. */
export function taughtBefore(steps: readonly string[], current: string, words: Iterable<string>): string[] {
  const here = steps.indexOf(current);
  return [...words].filter((word) => {
    const on = TAUGHT_ON[word];
    if (!on) return false;
    const at = steps.findIndex((s) => base(s) === on);
    return at >= 0 && here >= 0 && (at < here || (at === here && LINKED_WHERE_TAUGHT.has(word)));
  });
}

export type Piece = string | { readonly word: string; readonly text: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A line of text cut into plain pieces and linked words: each word once, at
 * its first appearance, in any letter case and with an "s" on the end. The
 * longer word wins where two overlap ("felt score" before "score").
 */
export function linkWords(text: string, words: readonly string[]): Piece[] {
  if (words.length === 0) return text ? [text] : [];
  const sorted = [...words].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`\\b(${sorted.map(escape).join("|")})s?\\b`, "gi");
  const out: Piece[] = [];
  const used = new Set<string>();
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const word = match[1]!.toLowerCase();
    if (used.has(word)) continue;
    used.add(word);
    if (match.index! > last) out.push(text.slice(last, match.index));
    out.push({ word, text: match[0] });
    last = match.index! + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
