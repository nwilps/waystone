import { expect, it } from "vitest";
import { MAY_BE_EMPTY, copyFrom, copyWords } from "../../../app/src/logic/copy.ts";
import { PLACEHOLDER } from "../../../app/src/logic/content.ts";

export type Fill = Readonly<Record<string, string | number>>;

/** A key, and the placeholders the code fills it with, given invented values. */
export type Row = readonly [key: string, fill: Fill];

/*
 * The interface's words are Noah's to change at any time (ADR-0027), so these
 * checks never pin a sentence. They hold what a change of words must keep:
 * every key is in its file and has words (but the few that may be emptied), every key in the file is listed
 * here, and every `{placeholder}` the words use is one the code fills, so no
 * one ever reads a bare `{name}`.
 */
export function checkWords(path: string, rows: readonly Row[]): void {
  const t = copyFrom(path);

  it.each(rows)("[%s] has words, and every placeholder in them is filled", (key, fill) => {
    const words = t(key, fill);
    // The line above a step's heading may be emptied, and then isn't shown (MAY_BE_EMPTY).
    if (!MAY_BE_EMPTY.has(`${path}|${key}`)) expect(words.trim(), `${path} [${key}]`).not.toBe("");
    expect(words.match(PLACEHOLDER), `${path} [${key}] uses a placeholder the code doesn't fill`).toBeNull();
  });

  it("checks every key in the file", () => {
    expect([...copyWords(path).keys()].sort()).toEqual(rows.map(([key]) => key).sort());
  });
}
