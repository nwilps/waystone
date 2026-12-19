import { describe, expect, it } from "vitest";
import type { MemorySpot } from "../../../app/src/data/types.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { MEMORY, byYear, drawMemorySpots, inTheRotation, memoryCount, memoryOfTheDay, memoryText, memoryYear, nudgeWords, shownMemories, spotsFor } from "../../../app/src/logic/memories.ts";

const t = copyFrom("interface/shared.txt");

// Invented example data only.
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const NUDGES = ["a small one", "a hard one", "one that made you laugh", "a quiet one"];

describe("memory prompts (ADR-0024)", () => {
  it("fall at three spots at least, never before the first question, each with its own nudge", () => {
    for (let seed = 1; seed < 40; seed++) {
      const spots = drawMemorySpots(13, NUDGES, seeded(seed));
      expect(spots.length).toBeGreaterThanOrEqual(MEMORY.least);
      expect(spots.length).toBeLessThanOrEqual(MEMORY.most);
      const positions = spots.map((s) => s.position);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
      expect(new Set(positions).size).toBe(positions.length);
      for (const p of positions) expect(p >= 0 && p < 13).toBe(true);
      expect(new Set(spots.map((s) => s.nudge)).size).toBe(Math.min(spots.length, NUDGES.length));
    }
  });

  it("are drawn the same from the same random source, so a test or a map can rely on them", () => {
    expect(drawMemorySpots(10, NUDGES, seeded(3))).toEqual(drawMemorySpots(10, NUDGES, seeded(3)));
  });

  it("sometimes add a few more by chance, up to the most", () => {
    const counts = Array.from({ length: 60 }, (_, seed) => drawMemorySpots(13, NUDGES, seeded(seed + 1)).length);
    expect(counts.some((n) => n > MEMORY.least)).toBe(true);
  });

  it("fit a meeting with fewer questions, and none with none", () => {
    expect(drawMemorySpots(2, NUDGES, seeded(1)).map((s) => s.position)).toEqual([0, 1]);
    expect(drawMemorySpots(0, NUDGES)).toEqual([]);
  });

  it("move a saved spot past the last question to after it, keeping one per place", () => {
    const spot = (id: string, position: number): MemorySpot => ({ id, meetingId: "m", position, nudge: "a small one", drawnAt: "t" });
    expect(spotsFor([spot("a", 2), spot("b", 9), spot("c", 12)], 10).map((s) => [s.id, s.position])).toEqual([["a", 2], ["b", 9]]);
    expect(spotsFor([spot("a", 0)], 0)).toEqual([]);
  });

  it("say their nudge gently", () => {
    expect(nudgeWords("a small one")).toBe(t("memory.perhaps", { nudge: "a small one" }));
    expect(nudgeWords(" a small one. ")).toBe(t("memory.perhaps", { nudge: "a small one" }));
    expect(nudgeWords("")).toBe("");
  });
});

describe("a memory's words", () => {
  it("are one line, no longer than a sentence, corrected quietly", () => {
    expect(memoryText("  Swimming in\nthe  lake ")).toBe("Swimming in the lake");
    expect(memoryText("x".repeat(300))).toHaveLength(MEMORY.maxLength);
  });

  it("are counted against the real limit, always shown, never past it", () => {
    expect(memoryCount(0)).toBe(t("memory.count", { count: 0, limit: MEMORY.maxLength }));
    expect(memoryCount(42)).toBe(t("memory.count", { count: 42, limit: MEMORY.maxLength }));
    expect(memoryCount(MEMORY.maxLength + 5)).toBe(t("memory.count", { count: MEMORY.maxLength, limit: MEMORY.maxLength }));
  });

  it("take a typed year, or quietly the year it would be", () => {
    expect(memoryYear("2019", 2027)).toBe(2019);
    expect(memoryYear("20", 2027)).toBe(2027);
    expect(memoryYear("2999", 2027)).toBe(2028);
    expect(memoryYear("", 2027)).toBe(2027);
  });
});

describe("the dashboard's memory of the day (ADR-0024)", () => {
  const memories = ["a", "b", "c", "d", "e"].map((id) => ({ id, onDashboard: id !== "c" }));

  it("stays the same all day, and changes with the day", () => {
    const today = memoryOfTheDay(memories, "2027-02-03");
    expect(memoryOfTheDay([...memories].reverse(), "2027-02-03")).toEqual(today);
    const days = new Set(Array.from({ length: 20 }, (_, i) => memoryOfTheDay(memories, `2027-02-${String(i + 1).padStart(2, "0")}`)!.id));
    expect(days.size).toBeGreaterThan(1);
  });

  it("draws from every memory it is given, and nothing with none", () => {
    const shown = new Set(Array.from({ length: 60 }, (_, d) => memoryOfTheDay(memories, `2027-${String(1 + Math.floor(d / 28)).padStart(2, "0")}-${String(1 + (d % 28)).padStart(2, "0")}`)!.id));
    expect(shown).toEqual(new Set(["a", "b", "c", "d", "e"]));
    expect(memoryOfTheDay([], "2027-02-03")).toBeNull();
  });
});

describe("memories in Settings (ADR-0038)", () => {
  const memories = [
    { id: "a", year: 2025, onDashboard: true, retired: false },
    { id: "b", year: 2027, onDashboard: false, retired: false },
    { id: "c", year: 2025, onDashboard: true, retired: true },
    { id: "d", year: 2026, onDashboard: true, retired: false },
    { id: "e", year: 2025, onDashboard: true, retired: false },
  ];

  it("leave a retired memory out everywhere, and one kept out of the rotation out of the memory of the day only", () => {
    expect(shownMemories(memories).map((m) => m.id)).toEqual(["a", "b", "d", "e"]);
    expect(inTheRotation(memories).map((m) => m.id)).toEqual(["a", "d", "e"]);
    for (let day = 1; day <= 28; day++) expect(["a", "d", "e"]).toContain(memoryOfTheDay(inTheRotation(memories), `2027-02-${String(day).padStart(2, "0")}`)!.id);
  });

  it("are listed by year, the newest year first, each year's in the order given", () => {
    expect(byYear(shownMemories(memories)).map(({ year, memories: m }) => [year, m.map((x) => x.id)])).toEqual([
      [2027, ["b"]],
      [2026, ["d"]],
      [2025, ["a", "e"]],
    ]);
    expect(byYear([])).toEqual([]);
  });
});
