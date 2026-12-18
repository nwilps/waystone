import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { feltDraftText, feltKey, feltToCommit, feltWord, readFeltDraft } from "../../../app/src/logic/felt.ts";

const t = copyFrom("interface/shared.txt");

describe("a felt score's word (ADR-0023)", () => {
  it("names where it sits in a word: rough, mixed, steady, good, bright", () => {
    const [rough, mixed, steady, good, bright] = [t("felt-slider.word-rough"), t("felt-slider.word-mixed"), t("felt-slider.word-steady"), t("felt-slider.word-good"), t("felt-slider.word-bright")];
    expect([0, 19, 20, 45, 60, 79, 80, 100].map(feltWord)).toEqual([rough, rough, mixed, steady, good, good, bright, bright]);
  });
});

describe("felt scores as drafts until they are set (ADR-0023)", () => {
  const drafts = [
    { key: feltKey("m", "overall"), text: feltDraftText({ score: 64, note: null }) },
    { key: feltKey("m", "category", "health"), text: feltDraftText({ score: 70, note: "Ran a lot" }) },
    { key: feltKey("m", "category", "gone"), text: feltDraftText({ score: 30, note: null }) },
    { key: feltKey("m", "goal", "run"), text: feltDraftText({ score: 55, note: null }) },
    { key: feltKey("other", "overall"), text: feltDraftText({ score: 10, note: null }) },
    { key: feltKey("m", "category", "broken"), text: "not a score" },
  ];

  it("keep a score and its line together, and read back only what holds a score", () => {
    expect(readFeltDraft(drafts[1]!.text)).toEqual({ score: 70, note: "Ran a lot" });
    expect(readFeltDraft("not a score")).toBeNull();
    expect(readFeltDraft(null)).toBeNull();
    expect(feltKey("m", "category", "health")).toBe("felt:m:category:health");
  });

  it("commit the meeting's drafts for what is still there, and none already set", () => {
    const set = [{ scope: "goal" as const, categoryId: null, goalId: "run" }];
    expect(feltToCommit("m", drafts, set, { areas: new Set(["health"]), goals: new Set(["run"]) })).toEqual([
      { scope: "overall", score: 64, note: null },
      { scope: "category", categoryId: "health", score: 70, note: "Ran a lot" },
    ]);
  });
});
