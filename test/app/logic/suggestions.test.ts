import { describe, expect, it } from "vitest";
import { AREAS, COMMON_AREAS, areaCountWords, suggestCategories, themeCounts } from "../../../app/src/logic/suggestions.ts";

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

  it("offer the writing's themes, and apart from them the common areas, leaving out names already chosen", () => {
    const { fromWriting, common } = suggestCategories(writing, ["health"]);
    expect(fromWriting).toEqual(["Work", "Creativity"]);
    expect(common).toEqual(["Money", "Relationships", "Home", "Learning", "Inner life"]);
    // A theme found in the writing that isn't common is still offered.
    expect(suggestCategories(["My sister and my dad visited"], []).fromWriting).toEqual(["Family"]);
  });

  it("offer every common area when the writing gives nothing", () => {
    expect(suggestCategories([""], []).common).toEqual([...COMMON_AREAS]);
    // Every common area can also be found in the writing.
    for (const name of COMMON_AREAS) expect(AREAS.some((a) => a.name === name)).toBe(true);
  });

  it("say how many areas most people land on", () => {
    expect(areaCountWords(0)).toBe("Most people land on four to seven.");
    expect(areaCountWords(1)).toBe("One area so far. Most people land on four to seven.");
    expect(areaCountWords(5)).toBe("Five areas so far. Most people land on four to seven.");
    expect(areaCountWords(9)).toBe("Nine areas so far. Most people land on four to seven. Merging two that overlap can help.");
  });
});
