/**
 * The fields of several lines (Noah, 2026-12-14). Every one is made here:
 * no corner to drag, and no ring when it is typed in (the cursor is enough).
 *
 * A writing field starts about three lines tall, grows with what is written
 * up to ten lines, then scrolls inside; the line counts are tokens
 * (`--height-writing-min`, `--height-writing-max`). A memory's field is
 * smaller and doesn't grow: just big enough for one sentence, with a dim
 * count of what is written against the limit in its corner.
 */
import { MEMORY, memoryCount } from "../logic/memories.ts";
import { h } from "./dom.ts";

type Attributes = Parameters<typeof h>[1];

/** A field of several lines that grows with its words. `class` is added to `writing`. */
export function writingField(attributes: Attributes = {}): HTMLTextAreaElement {
  const { class: extra, ...rest } = attributes ?? {};
  const field = h("textarea", { ...rest, class: extra ? `writing ${String(extra)}` : "writing", rows: 3 });
  const grow = () => {
    // Measured from nothing, so it shrinks as well as grows; the tokens hold it between three lines and ten.
    field.style.height = "auto";
    if (field.scrollHeight > 0) field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
  };
  field.addEventListener("input", grow);
  field.addEventListener("focus", grow);
  // Its words can be measured only once it is on the paper.
  requestAnimationFrame(grow);
  return field;
}

/** One memory, in one sentence: a small field with the count in its corner. Line breaks are let go quietly. */
export function memoryField(label: string, value: string): { element: HTMLElement; field: HTMLTextAreaElement } {
  const field = h("textarea", { class: "writing memory-field", rows: 3, maxLength: MEMORY.maxLength, "aria-label": label, value });
  const count = h("span", { class: "memory-count", "aria-hidden": "true" });
  const show = () => (count.textContent = memoryCount(field.value.length));
  field.addEventListener("input", () => {
    // A line break can't be kept: one sentence is one line.
    if (/\n/.test(field.value)) field.value = field.value.replace(/\s*\n\s*/g, " ");
    show();
  });
  show();
  return { element: h("div", { class: "memory-box" }, field, count), field };
}
