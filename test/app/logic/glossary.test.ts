import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TAUGHT_ON, isBuiltIn, linkWords, parseGlossary, taughtBefore } from "../../../app/src/logic/glossary.ts";
import { onboardingSteps } from "../../../app/src/logic/onboarding.ts";

const glossary = parseGlossary(readFileSync("content/glossary.txt", "utf8"));

describe("the Waystone words (ADR-0026)", () => {
  it("are a draft, one line each, for every word the onboarding teaches", () => {
    expect(readFileSync("content/glossary.txt", "utf8")).toMatch(/^# DRAFT/);
    for (const word of Object.keys(TAUGHT_ON)) expect(glossary.get(word)?.trim(), word).toBeTruthy();
  });

  it("are linked only after the screen that teaches them, never on it or before", () => {
    const steps = onboardingSteps(3, [1]);
    const words = [...glossary.keys()];
    expect(taughtBefore(steps, "profile", words)).toEqual([]);
    expect(taughtBefore(steps, "cairn", words)).toEqual([]);
    expect(taughtBefore(steps, "opening", words).sort()).toEqual(["cairn", "meeting"]);
    expect(taughtBefore(steps, "reflect:0", words)).toContain("reflection");
    expect(taughtBefore(steps, "reflect:1", words)).not.toContain("memory");
    expect(taughtBefore(steps, "reflect:2", words)).toContain("memory");
    expect(taughtBefore(steps, "categories", words)).toContain("area");
    expect(taughtBefore(steps, "categories", words)).not.toContain("level");
    expect(taughtBefore(steps, "stones-intro", words)).not.toContain("stepping stone");
    expect(taughtBefore(steps, "stones-far", words)).toContain("stepping stone");
    // Signal is taught at the first check-in, not here.
    expect(taughtBefore(steps, "review", words)).not.toContain("signal");
  });

  it("link a word made in Edit words on every step, the first included (ADR-0033)", () => {
    const steps = onboardingSteps(3, [1]);
    expect(isBuiltIn("waypoint")).toBe(false);
    for (const step of [steps[0]!, "cairn", "review"]) expect(taughtBefore(steps, step, ["waypoint", "signal"])).toEqual(["waypoint"]);
  });

  // Invented words throughout: none of them is a Waystone word.
  it("link every time a word appears, in any case and with an s, the longer word first", () => {
    expect(linkWords("Your glow mark, and every glow mark after it.", ["glow mark", "mark"])).toEqual([
      "Your ",
      { word: "glow mark", text: "glow mark" },
      ", and every ",
      { word: "glow mark", text: "glow mark" },
      " after it.",
    ]);
    expect(linkWords("Brooks and a brook.", ["brook"])).toEqual([{ word: "brook", text: "Brooks" }, " and a ", { word: "brook", text: "brook" }, "."]);
    expect(linkWords("A brookside.", ["brook"])).toEqual(["A brookside."]);
    expect(linkWords("Nothing here.", [])).toEqual(["Nothing here."]);
  });

  it("find a word ending in a consonant and y as -ies, and one ending in s, x, z, ch or sh with -es", () => {
    expect(linkWords("One zorby, two zorbies.", ["zorby"])).toEqual(["One ", { word: "zorby", text: "zorby" }, ", two ", { word: "zorby", text: "zorbies" }, "."]);
    expect(linkWords("Zorbies first.", ["zorby"])).toEqual([{ word: "zorby", text: "Zorbies" }, " first."]);
    // Not "zorbys", and a vowel before the y takes a plain s.
    expect(linkWords("Zorbys.", ["zorby"])).toEqual(["Zorbys."]);
    expect(linkWords("Two plays.", ["play"])).toEqual(["Two ", { word: "play", text: "plays" }, "."]);
    for (const [word, plural] of [["flimbus", "flimbuses"], ["quix", "quixes"], ["glatch", "glatches"], ["frish", "frishes"]] as const) {
      expect(linkWords(`A ${word} and ${plural}.`, [word])).toEqual(["A ", { word, text: word }, " and ", { word, text: plural }, "."]);
    }
  });

  it("find a word of several parts joined by a hyphen, after a number, plural or capitalised", () => {
    const words = ["glow mark"];
    expect(linkWords("Your 7-glow mark and the 12-glow marks.", words)).toEqual([
      "Your 7-",
      { word: "glow mark", text: "glow mark" },
      " and the 12-",
      { word: "glow mark", text: "glow marks" },
      ".",
    ]);
    expect(linkWords("Glow-marks, GLOW MARK.", words)).toEqual([{ word: "glow mark", text: "Glow-marks" }, ", ", { word: "glow mark", text: "GLOW MARK" }, "."]);
    expect(linkWords("Two plum berries.", ["plum berry"])).toEqual(["Two ", { word: "plum berry", text: "plum berries" }, "."]);
    expect(linkWords("A glowing mark.", words)).toEqual(["A glowing mark."]);
  });
});
