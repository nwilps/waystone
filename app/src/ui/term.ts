/**
 * A Waystone word, once taught (ADR-0026): a quiet dotted underline, and its
 * one-line reminder from `content/glossary.txt` on hover, on focus or on a
 * tap. No caption: the word itself is the way in, and the pointer over it
 * shows a small question mark (Lucide's, ADR-0033). Words are never linked
 * before the screen that teaches them; which ones may be linked is decided in
 * `logic/glossary.ts`.
 *
 * The reminder is one card on a layer of its own, in the window's body (or
 * the open dialog), laid out like a dropdown's list: out of every panel, so
 * it can never make one scroll, and placed by `logic/tip-place.ts` so it is
 * never cut off by the panel's edge or the window's. Scrolling or resizing
 * closes it. The pointer may move onto it without closing it.
 */
import { MousePointer2, QuestionMark, type IconNode } from "lucide";
import { contentText } from "../logic/content-files.ts";
import { linkWords, parseGlossary } from "../logic/glossary.ts";
import { overlap, placeTip, type Box } from "../logic/tip-place.ts";
import { h } from "./dom.ts";

let read: { text: string; words: Map<string, string> } | null = null;

/** Each word's reminder, as the glossary has it now: a word made or changed in Edit words shows on the next draw. */
export function glossary(): Map<string, string> {
  const text = contentText("glossary.txt");
  if (read?.text !== text) read = { text, words: parseGlossary(text) };
  return read.words;
}

/** Every word the glossary holds now. */
export const allWords = (): string[] => [...glossary().keys()];

// ---------------------------------------------------------------- the reminder's card

let tip: HTMLElement | null = null;
let owner: HTMLElement | null = null;
let closing = 0;

/** The word whose reminder `element` is in, if it is in one: for Edit words. */
export const tipOwner = (element: Element): HTMLElement | null => (tip?.contains(element) && !tip.hidden ? owner : null);

const windowBox = (): Box => ({ left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight });

/** The part of the word's panel that shows: every box around it that clips, overlapped. */
function panelBox(word: Element): Box | null {
  let box: Box | null = null;
  for (let el = word.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.overflowX === "visible" && style.overflowY === "visible" && el.tagName !== "DIALOG") continue;
    const r = el.getBoundingClientRect();
    const own = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    box = box ? overlap(box, own) : own;
    if (!box) return null;
  }
  return box;
}

/** The pointer over a word: Lucide's pointer with its question mark, drawn in the theme's ink on its paper. */
let cursorKey = "";
function setCursor(): void {
  const root = getComputedStyle(document.documentElement);
  const ink = root.getPropertyValue("--colour-text").trim();
  const paper = root.getPropertyValue("--colour-raised").trim();
  if (!ink || !paper || `${ink}${paper}` === cursorKey) return;
  cursorKey = `${ink}${paper}`;
  const paths = (node: IconNode, attrs: string) => node.map(([, a]) => `<path d="${String((a as Record<string, unknown>).d)}" ${attrs}/>`).join("");
  const draw = (node: IconNode, transform: string, fill: string) =>
    `<g transform="${transform}" stroke-linecap="round" stroke-linejoin="round">${paths(node, `fill="none" stroke="${paper}" stroke-width="5"`)}${paths(node, `fill="${fill}" stroke="${ink}" stroke-width="2"`)}</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${draw(MousePointer2, "translate(-1 -1) scale(0.8)", ink)}${draw(QuestionMark, "translate(15 14) scale(0.7)", "none")}</svg>`;
  document.documentElement.style.setProperty("--cursor-term", `url("data:image/svg+xml,${encodeURIComponent(svg)}") 2 2, help`);
}

function hide(): void {
  clearTimeout(closing);
  if (tip) tip.hidden = true;
  owner?.classList.remove("term-open");
  owner = null;
}

const hideSoon = () => {
  clearTimeout(closing);
  closing = window.setTimeout(hide, 120);
};

function show(word: HTMLElement): void {
  clearTimeout(closing);
  const text = word.getAttribute("data-tip") ?? "";
  if (!text) return;
  if (!tip) {
    tip = h("div", { class: "term-tip", role: "tooltip", hidden: true });
    tip.addEventListener("pointerenter", () => clearTimeout(closing));
    tip.addEventListener("pointerleave", hideSoon);
    window.addEventListener("scroll", hide, { capture: true, passive: true });
    window.addEventListener("resize", hide);
  }
  owner?.classList.remove("term-open");
  owner = word;
  word.classList.add("term-open");
  // In an open dialog's layer when the word is in one, else on the body: never inside a panel that scrolls.
  const layer = word.closest("dialog[open]") ?? document.body;
  if (tip.parentElement !== layer) layer.append(tip);
  tip.textContent = text;
  const win = windowBox();
  tip.style.setProperty("--tip-room", `${win.right - win.left}px`);
  tip.style.visibility = "hidden";
  tip.hidden = false;
  const r = word.getBoundingClientRect();
  // The gap is the card's scroll margin, a token, read back in pixels.
  const gap = parseFloat(getComputedStyle(tip).scrollMarginTop) || 0;
  const place = placeTip({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, { width: tip.offsetWidth, height: tip.offsetHeight }, gap, panelBox(word), win);
  tip.style.setProperty("--tip-left", `${place.left}px`);
  tip.style.setProperty("--tip-top", `${place.top}px`);
  tip.dataset.side = place.side;
  tip.style.visibility = "";
}

/**
 * One linked word, with its reminder. The reminder is kept in an attribute,
 * not written into the line, so the words read and copy as they are; a
 * screen reader hears it as the word's description.
 */
export function term(text: string, word: string): HTMLElement {
  const reminder = glossary().get(word) ?? "";
  const element = h("span", { class: "term", tabindex: 0, "data-tip": reminder, "aria-description": reminder }, text);
  element.addEventListener("pointerenter", () => (setCursor(), show(element)));
  element.addEventListener("pointerleave", hideSoon);
  element.addEventListener("focus", () => show(element));
  element.addEventListener("blur", hide);
  // A tap shows it too; tapping anywhere else takes the focus, and closes it.
  element.addEventListener("click", () => show(element));
  element.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  return element;
}

/** A line of words with the given Waystone words linked. */
export function linked(text: string, words: readonly string[]): (Node | string)[] {
  const known = glossary();
  return linkWords(text, words.filter((w) => known.has(w))).map((piece) => (typeof piece === "string" ? piece : term(piece.text, piece.word)));
}
