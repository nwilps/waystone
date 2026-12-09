import { describe, expect, it } from "vitest";
import { AREAS, suggestCategories, themeCounts } from "../../../app/src/logic/suggestions.ts";

describe("category suggestions from day one's writing (ADR-0012)", () => {
  const writing = [
    "Work was busy: a new project and a new boss. I barely slept, and the gym fell away.",
    "Writing in the mornings kept me sane. More work stuff in autumn.",
  ];

  it("count the themes the writing mentions, by keyword", () => {
    const counts = themeCounts(writing.join(" "));
    expect(counts.get("Work")).toBe(4);
    expect(counts.get("Health")).toBe(1);
    expect(counts.get("Creativity")).toBe(1);
    expect(counts.has("Money")).toBe(false);
  });

  it("don't match words that only start like a keyword", () => {
    expect(themeCounts("I was ready and really wanted to start").size).toBe(0);
  });

  it("offer the writing's themes first, then the plain list, leaving out names already chosen", () => {
    const { fromWriting, plain } = suggestCategories(writing, ["health"]);
    expect(fromWriting).toEqual(["Work", "Creativity"]);
    expect(plain).not.toContain("Health");
    expect(plain).not.toContain("Work");
    expect(plain).toContain("Money");
    expect(fromWriting.length + plain.length).toBe(AREAS.length - 1);
  });

  it("fall back to the plain list when the writing gives nothing", () => {
    expect(suggestCategories([""], []).plain).toEqual(AREAS.map((a) => a.name));
  });
});
