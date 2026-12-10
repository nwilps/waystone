import { describe, expect, it } from "vitest";
import type { TrackedScores } from "../../../app/src/logic/period-scores.ts";
import { ALL_WATCHED_WORDS, WATCHED_WORDS, gapWords, REVEAL, revealBeats } from "../../../app/src/logic/reveal.ts";

// Invented example data.
const scores: TrackedScores = {
  overall: 61.4,
  areas: [
    { id: "health", name: "Health", tracked: 40, tasks: null, goals: [
      { id: "run", name: "Run", elevated: false, tracked: 30, actual: 30 },
      { id: "sleep", name: "Sleep", elevated: false, tracked: 100, actual: 130.4 },
    ] },
    { id: "work", name: "Work", tracked: 72, tasks: 75, goals: [{ id: "deep", name: "Deep work", elevated: true, tracked: 72, actual: 72 }] },
    { id: "home", name: "Home", tracked: null, tasks: null, goals: [] },
  ],
};
const felt = {
  overall: 70,
  area: (id: string) => ({ health: 65, work: 70, home: 50 })[id] ?? null,
  goal: (id: string) => ({ run: 60, sleep: 90, deep: 75 })[id] ?? null,
};

describe("the reveal", () => {
  it("goes overall, then areas, then goals, and ends on the biggest gap", () => {
    const beats = revealBeats(scores, felt);
    expect(beats.map((b) => `${b.kind}:${b.name}`)).toEqual([
      "overall:Overall",
      // Largest gap last: Home has no tracked score, Work is 2 off, Health 25.
      "area:Home", "area:Work", "area:Health",
      "goal:Deep work",
      "goal:Run", "goal:Sleep",
      "summary:Run",
    ]);
    expect(beats[0]).toMatchObject({ felt: 70, tracked: 61, gap: -9, words: "Close to how it felt.", pause: REVEAL.pause.overall });
    expect(beats.find((b) => b.name === "Health")).toMatchObject({ gap: -25, words: "25 points below how it felt." });
    expect(beats.find((b) => b.name === "Sleep")).toMatchObject({ overflow: 130, words: "10 points better than it felt." });
    expect(beats.at(-1)!.words).toBe("The biggest gap: Run, 30 points below how it felt.");
  });

  it("can keep the listed order, stop at the areas, and skip the summary", () => {
    const beats = revealBeats(scores, felt, { ...REVEAL, areaOrder: "as-listed", goals: false, summary: false });
    expect(beats.map((b) => b.name)).toEqual(["Overall", "Health", "Work", "Home"]);
  });

  it("shows an area with no goals as watched, not as a missing or bad score (ADR-0020)", () => {
    const beats = revealBeats(scores, felt);
    expect(beats.find((b) => b.name === "Home")).toMatchObject({ kind: "area", felt: 50, tracked: null, gap: null, words: WATCHED_WORDS });
    expect(WATCHED_WORDS).toBe("Watched, with no goals: nothing to track, and that's fine.");
    // Every area only watched: the overall line says so, and nothing is NaN.
    const watched: TrackedScores = { overall: null, areas: [{ id: "home", name: "Home", tracked: null, tasks: null, goals: [] }] };
    const only = revealBeats(watched, felt);
    expect(only.map((b) => b.kind)).toEqual(["overall", "area"]);
    expect(only[0]).toMatchObject({ tracked: null, gap: null, words: ALL_WATCHED_WORDS });
    expect(only.flatMap((b) => [b.felt, b.tracked, b.gap]).some((n) => Number.isNaN(n))).toBe(false);
  });

  it("says plainly when a score is missing", () => {
    expect(gapWords(50, null)).toMatch(/Nothing was logged/);
    expect(gapWords(null, 50)).toMatch(/No felt score/);
    expect(gapWords(50, 51)).toBe("Close to how it felt.");
    expect(gapWords(40, 51)).toBe("11 points better than it felt.");
  });
});
