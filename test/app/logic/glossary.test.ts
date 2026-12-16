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

  it("link each word once, in any case and with an s, the longer word first", () => {
    expect(linkWords("Your felt score, and every felt score after it.", ["felt score", "score"])).toEqual([
      "Your ",
      { word: "felt score", text: "felt score" },
      ", and every felt score after it.",
    ]);
    expect(linkWords("Areas and an area.", ["area"])).toEqual([{ word: "area", text: "Areas" }, " and an area."]);
    expect(linkWords("A scoreboard.", ["score"])).toEqual(["A scoreboard."]);
    expect(linkWords("Nothing here.", [])).toEqual(["Nothing here."]);
  });
});
