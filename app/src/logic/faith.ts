/**
 * The faith and spirituality preference (ADR-0021): which tagged questions a
 * person is asked. Untagged questions are for everyone, gratitude included;
 * `spiritual` ones go to "Spiritual, not religious" and "Include faith and
 * God"; `faith` ones to "Include faith and God"; `faith:<tradition>` ones
 * to that tradition, on top of the faith questions. Pure: no DOM.
 */
import type { Faith, FaithPreference } from "../data/types.ts";
import type { Prompt } from "./content.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/shared.txt");

export type { Faith, FaithPreference };

/** The question on the first screen, and its answers, in order. Read when asked, so the words are always the file's. */
export const faithQuestion = () => t("faith.question");
/** The question as it read when the app started; `faithQuestion()` reads it fresh. */
export const FAITH_QUESTION = faithQuestion();
export const FAITH_CHOICES: readonly { readonly value: Faith; readonly text: string; readonly detail: string }[] = [
  { value: "none", get text() { return t("faith.none"); }, get detail() { return t("faith.none-detail"); } },
  { value: "spiritual", get text() { return t("faith.spiritual"); }, get detail() { return t("faith.spiritual-detail"); } },
  { value: "faith", get text() { return t("faith.faith"); }, get detail() { return t("faith.faith-detail"); } },
];

export const traditionQuestion = () => t("faith.tradition-question");
/** The tradition choice that means none in particular. */
export const GENERAL = "";
export const generalText = () => t("faith.general");

/** Before anyone has answered (an install from before the question): nothing spiritual. */
export const NO_PREFERENCE: FaithPreference = { faith: "none", tradition: null };

const TRADITION_TAG = /^faith:([a-z0-9-]+)$/;

/** Whether a question with these tags is for this person. Every tag must allow it; an unknown tag allows no one. */
export function isFor(tags: readonly string[], preference: FaithPreference): boolean {
  return tags.every((tag) => {
    if (tag === "spiritual") return preference.faith === "spiritual" || preference.faith === "faith";
    if (tag === "faith") return preference.faith === "faith";
    const tradition = TRADITION_TAG.exec(tag)?.[1];
    return tradition !== undefined && preference.faith === "faith" && preference.tradition === tradition;
  });
}

/** The questions for this person, in their order, each with only the follow-ups they are asked. */
export function forPreference(prompts: readonly Prompt[], preference: FaithPreference): Prompt[] {
  return prompts
    .filter((p) => isFor(p.tags, preference))
    .map((p) => (p.followUps.every((f) => isFor(f.tags, preference)) ? p : { ...p, followUps: p.followUps.filter((f) => isFor(f.tags, preference)) }));
}

/**
 * The traditions worth offering: those with at least one question in the
 * content, in the order first found. A tradition with no questions is never
 * listed.
 */
export function traditionsIn(prompts: readonly Prompt[]): string[] {
  const found = prompts.flatMap((p) => [...p.tags, ...p.followUps.flatMap((f) => f.tags)].flatMap((t) => TRADITION_TAG.exec(t)?.[1] ?? []));
  return [...new Set(found)];
}

/** "christian" → "Christian". */
export const traditionName = (tradition: string) =>
  tradition
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** A stored preference made whole: a tradition only with faith, and only one still offered. */
export function preferenceOf(faith: Faith | null, tradition: string | null, offered: readonly string[]): FaithPreference {
  if (faith === null) return NO_PREFERENCE;
  return { faith, tradition: faith === "faith" && tradition && offered.includes(tradition) ? tradition : null };
}
