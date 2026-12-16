import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { statementLines } from "../../../app/src/logic/statement.ts";

describe("the closing slide's statement", () => {
  it("breaks where the longer line is shortest", () => {
    expect(statementLines("Cross the old bridge")).toEqual(["Cross the", "old bridge"]);
    expect(statementLines("Walk on")).toEqual(["Walk", "on"]);
    expect(statementLines("Walk the long way")).toEqual(["Walk the", "long way"]);
  });

  it("keeps one word on one line, and nothing as nothing", () => {
    expect(statementLines("Onward")).toEqual(["Onward"]);
    expect(statementLines("  ")).toEqual([]);
  });

  it.each([
    ["interface/onboarding.txt", "review.lay-stone"],
    ["interface/meetings.txt", "close.lay"],
    ["interface/meetings.txt", "close.lay-yearly"],
  ])("says the words of %s [%s] exactly, on two lines", (file, key) => {
    const words = copyFrom(file)(key);
    const lines = statementLines(words);
    expect(lines).toHaveLength(2);
    expect(lines.join(" ")).toBe(words.trim().replace(/\s+/g, " "));
  });
});
