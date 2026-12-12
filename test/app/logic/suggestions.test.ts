import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { AREAS, AREA_RANGE, SPLIT_OR_COMBINE, areaCountWords, commonAreas, suggestCategories, themeCounts } from "../../../app/src/logic/suggestions.ts";

const t = copyFrom("interface/onboarding.txt");

describe("area suggestions from the reflections (ADR-0012, ADR-0026)", () => {
  const writing = [
    "Work was busy: a new job and a new boss. I barely slept, and the gym fell away.",
    "Writing in the mornings kept me sane. More work stuff in autumn.",
  ];

  it("count the themes the writing mentions, by keyword", () => {
    const counts = themeCounts(writing.join(" "));
    expect(counts.get("Career")).toBe(4);
    expect(counts.get("Health")).toBe(1);
    expect(counts.get("Creativity")).toBe(1);
    expect(counts.has("Finances")).toBe(false);
  });

  it("don't match words that only start like a keyword", () => {
    expect(themeCounts("I was ready and really wanted to start").size).toBe(0);
  });

  it("offer the writing's themes, and apart from them every other suggested area, leaving out names already chosen", () => {
    const { fromWriting, common } = suggestCategories(writing, ["health"]);
    expect(fromWriting).toEqual(["Career", "Creativity"]);
    expect(common).toEqual(["Finances", "Relationships", "Housekeeping", "Hobbies", "Learning", "Side Projects"]);
  });

  it("show every suggested area up front, Faith and Spirituality only when the preference allows (ADR-0021)", () => {
    const all = ["Health", "Career", "Finances", "Relationships", "Housekeeping", "Hobbies", "Creativity", "Learning", "Faith", "Spirituality", "Side Projects"];
    expect(commonAreas("faith")).toEqual(all);
    expect(commonAreas("spiritual")).toEqual(all);
    expect(commonAreas("none")).toEqual(all.filter((a) => a !== "Faith" && a !== "Spirituality"));
    expect(suggestCategories([""], []).common).toEqual(commonAreas("none"));
    // Writing about prayer suggests Faith only to someone who asked for it.
    expect(suggestCategories(["I prayed at church most Sundays"], [], "faith").fromWriting).toEqual(["Faith"]);
    expect(suggestCategories(["I prayed at church most Sundays"], [], "none").fromWriting).toEqual([]);
    for (const name of commonAreas("faith")) expect(AREAS.some((a) => a.name === name)).toBe(true);
  });

  it("say four to six is a good start, and that areas can be split or combined", () => {
    expect(AREA_RANGE).toEqual({ fewest: 4, most: 6 });
    // Numbers in words, by their place in the list: the 4th is four.
    const words = t("categories.number-words").split(" ");
    const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);
    const range = t("categories.range", { fewest: capital(words[4]!), most: words[6]! });
    expect(areaCountWords(0)).toBe(range);
    expect(areaCountWords(1)).toBe(`${t("categories.so-far-one")} ${range}`);
    expect(areaCountWords(5)).toBe(`${t("categories.so-far-many", { count: capital(words[5]!) })} ${range}`);
    expect(areaCountWords(8)).toBe(`${t("categories.so-far-many", { count: capital(words[8]!) })} ${range} ${t("categories.combine-overlap")}`);
    expect(SPLIT_OR_COMBINE).toBe(t("categories.split-or-combine"));
  });
});
