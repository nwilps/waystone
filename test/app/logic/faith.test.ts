import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePrompts } from "../../../app/src/logic/content.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { drawQuestions, type PastDraw } from "../../../app/src/logic/draw.ts";
import { FAITH_CHOICES, FAITH_QUESTION, NO_PREFERENCE, forPreference, isFor, preferenceOf, traditionName, traditionsIn } from "../../../app/src/logic/faith.ts";

// Invented questions, not the pool's.
const prompts = parsePrompts(
  [
    "[days]",
    "What filled your days?",
    "[gratitude]",
    "What are you grateful for?",
    "[stillness] @spiritual",
    "When were you still?",
    "[faith] @faith",
    "Where was God close?",
    "Which prayer stayed with you? @faith:christian",
    "[other]",
    "A question for another tradition @faith:other-way",
    "A question with a misspelt tag @spirtual",
  ].join("\n"),
);
const texts = (preference: Parameters<typeof forPreference>[1]) => forPreference(prompts, preference).map((p) => p.text);

describe("the faith and spirituality preference (ADR-0021)", () => {
  it("asks the question in its own words, with three answers", () => {
    // The words are Noah's (content/interface/shared.txt): the code reads them, it doesn't pin them.
    const t = copyFrom("interface/shared.txt");
    expect(FAITH_QUESTION).toBe(t("faith.question"));
    expect(FAITH_CHOICES.map((c) => c.value)).toEqual(["none", "spiritual", "faith"]);
    expect(FAITH_CHOICES.map((c) => c.text)).toEqual([t("faith.none"), t("faith.spiritual"), t("faith.faith")]);
    expect(FAITH_CHOICES.map((c) => c.detail)).toEqual([t("faith.none-detail"), t("faith.spiritual-detail"), t("faith.faith-detail")]);
    for (const words of [FAITH_QUESTION, ...FAITH_CHOICES.flatMap((c) => [c.text, c.detail])]) expect(words.trim()).not.toBe("");
    expect(new Set(FAITH_CHOICES.map((c) => c.text)).size).toBe(3);
  });

  it("leaves out only the spiritual and faith questions: gratitude is for everyone", () => {
    expect(texts({ faith: "none", tradition: null })).toEqual(["What filled your days?", "What are you grateful for?"]);
  });

  it("gives the spiritual questions to spiritual, not religious", () => {
    expect(texts({ faith: "spiritual", tradition: null })).toEqual(["What filled your days?", "What are you grateful for?", "When were you still?"]);
  });

  it("gives the faith questions on top to faith and God, and a tradition's on top of those", () => {
    expect(texts({ faith: "faith", tradition: null })).toEqual(["What filled your days?", "What are you grateful for?", "When were you still?", "Where was God close?"]);
    expect(texts({ faith: "faith", tradition: "christian" })).toEqual([
      "What filled your days?", "What are you grateful for?", "When were you still?", "Where was God close?", "Which prayer stayed with you?",
    ]);
    expect(texts({ faith: "faith", tradition: "other-way" })).toContain("A question for another tradition");
    expect(texts({ faith: "faith", tradition: "other-way" })).not.toContain("Which prayer stayed with you?");
  });

  it("asks no one a question whose tag it doesn't know", () => {
    expect(isFor(["spirtual"], { faith: "faith", tradition: "christian" })).toBe(false);
    for (const faith of ["none", "spiritual", "faith"] as const) expect(texts({ faith, tradition: null })).not.toContain("A question with a misspelt tag");
  });

  it("treats a tradition with a different choice as no tradition", () => {
    expect(isFor(["faith:christian"], { faith: "spiritual", tradition: "christian" })).toBe(false);
    expect(preferenceOf("spiritual", "christian", ["christian"])).toEqual({ faith: "spiritual", tradition: null });
  });

  it("offers only traditions with questions, and never an empty one", () => {
    expect(traditionsIn(prompts)).toEqual(["christian", "other-way"]);
    // A bucket tagged for a tradition but holding no question offers nothing.
    expect(traditionsIn(parsePrompts("[days]\nWhat filled your days?\n[empty] @faith:empty\n# nothing here yet\n"))).toEqual([]);
    expect(traditionsIn(parsePrompts("[faith] @faith\nWhere was God close?\n"))).toEqual([]);
    // A stored tradition that is no longer offered falls back to general.
    expect(preferenceOf("faith", "empty", ["christian"])).toEqual({ faith: "faith", tradition: null });
    expect(preferenceOf(null, null, ["christian"])).toEqual(NO_PREFERENCE);
    expect(traditionName("christian")).toBe("Christian");
    expect(traditionName("other-way")).toBe("Other Way");
  });

  it("finds Christian as the one tradition the shipped content has questions for", () => {
    const files = ["onboarding/day-one-prompts", "meetings/quarterly-questionnaire", "meetings/quarterly-pool", "meetings/yearly-questionnaire", "meetings/yearly-pool"];
    const all = files.flatMap((f) => parsePrompts(readFileSync(`content/${f}.txt`, "utf8")));
    expect(traditionsIn(all)).toEqual(["christian"]);
    // Each kind of tagged question exists, as drafts.
    for (const tag of ["spiritual", "faith", "faith:christian"]) expect(all.some((p) => p.tags.includes(tag)), tag).toBe(true);
    // Gratitude is untagged: everyone is asked it. Found by its bucket, so a reworded question is still checked.
    const gratitude = all.filter((p) => p.bucket === "gratitude" || /grateful|gratitude/i.test(p.text));
    expect(gratitude.length).toBeGreaterThan(0);
    for (const p of gratitude) expect(p.tags).toEqual([]);
  });

  it("filters the pool before the draw, and the draw still avoids recent repeats", () => {
    const pool = parsePrompts(["[a]", "a1", "a2", "[b]", "b1", "b2", "[still] @spiritual", "s1", "s2", "[god] @faith", "f1"].join("\n"));
    const past: PastDraw[] = [
      { meetingId: "m1", prompt: "a1", drawnAt: "2027-03-24" },
      { meetingId: "m1", prompt: "s1", drawnAt: "2027-03-24" },
    ];
    let seed = 11;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 30; i++) {
      const none = drawQuestions(forPreference(pool, { faith: "none", tradition: null }), past, 2, random).map((p) => p.text);
      expect(none.every((t) => ["a2", "b1", "b2"].includes(t))).toBe(true);
      const spiritual = drawQuestions(forPreference(pool, { faith: "spiritual", tradition: null }), past, 3, random).map((p) => p.text);
      expect(spiritual).not.toContain("a1");
      expect(spiritual).not.toContain("s1");
      expect(spiritual).not.toContain("f1");
    }
  });
});
