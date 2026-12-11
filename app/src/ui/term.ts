/**
 * A Waystone word, once taught (ADR-0026): a quiet dotted underline, and its
 * one-line reminder from `content/glossary.txt` on hover, on focus or on a
 * tap. No "?" icon and no caption: the word itself is the way in. Words are
 * never linked before the screen that teaches them; which ones may be linked
 * is decided in `logic/glossary.ts`.
 */
import { contentText } from "../logic/content-files.ts";
import { linkWords, parseGlossary } from "../logic/glossary.ts";
import { h } from "./dom.ts";

/** Each word's reminder, as the glossary has it now. */
const glossary = () => parseGlossary(contentText("glossary.txt"));

export const GLOSSARY = glossary();

/** Every word the glossary holds. */
export const ALL_WORDS: readonly string[] = [...GLOSSARY.keys()];

/**
 * One linked word, with its reminder. The reminder is drawn from an
 * attribute, not written into the line, so the words read and copy as they
 * are; a screen reader hears it as the word's description.
 */
export function term(text: string, word: string): HTMLElement {
  const tip = glossary().get(word) ?? "";
  const element = h("span", { class: "term", tabindex: 0, "data-tip": tip, "aria-description": tip }, text);
  element.addEventListener("click", () => element.classList.toggle("term-open"));
  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape") element.classList.remove("term-open");
  });
  element.addEventListener("blur", () => element.classList.remove("term-open"));
  return element;
}

/** A line of words with the given Waystone words linked. */
export function linked(text: string, words: readonly string[]): (Node | string)[] {
  return linkWords(text, words.filter((w) => GLOSSARY.has(w))).map((piece) => (typeof piece === "string" ? piece : term(piece.text, piece.word)));
}
