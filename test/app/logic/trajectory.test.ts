import { describe, expect, it } from "vitest";
import type { TrajectoryItem } from "../../../app/src/data/types.ts";
import { STONES_PER_STAGE, markText, nearestStone, stonesOf, wholeMark } from "../../../app/src/logic/trajectory.ts";

// Invented example data only.
const version = (text: string, position = 0, retired = false) => ({ id: `${text}-v`, effectiveOn: "2026-12-31", retired, recordedAt: "2026-12-31T10:00:00.000Z", text, position });
const item = (id: string, kind: TrajectoryItem["kind"], text: string, extra: Partial<TrajectoryItem> = {}, position = 0, retired = false): TrajectoryItem => ({
  id, kind, categoryId: null, stage: kind === "stepping-stone" ? "near" : null, createdAt: "2026-12-31T10:00:00.000Z", versions: [version(text, position, retired)], ...extra,
});

describe("the trajectory by area, and stones by stage (ADR-0025)", () => {
  const items = [
    item("v", "vision", "A quiet house by the sea"),
    item("vh", "vision", "Strong enough to hike every summer", { categoryId: "health" }),
    item("s2", "stepping-stone", "Buy a small boat", {}, 1),
    item("s1", "stepping-stone", "Learn to sail", {}, 0),
    item("s3", "stepping-stone", "A sailing course", {}, 2, true),
    item("f1", "stepping-stone", "Move to the coast", { stage: "far" }),
  ];

  it("keeps a whole-life line and a line per area apart", () => {
    expect(markText(items, "vision")).toBe("A quiet house by the sea");
    expect(markText(items, "vision", "health")).toBe("Strong enough to hike every summer");
    expect(markText(items, "ten-year")).toBe("");
  });

  it("lists each stage's live stones nearest first, and finds the nearest", () => {
    expect(stonesOf(items, "near").map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(stonesOf(items, "far").map((s) => s.id)).toEqual(["f1"]);
    expect(nearestStone(items)).toBe("Learn to sail");
    expect(nearestStone(items.filter((i) => i.stage !== "near"))).toBe("Move to the coast");
    expect(nearestStone([])).toBeNull();
    expect(STONES_PER_STAGE).toBe(3);
  });

});

describe("a mark as one piece of writing (2026-12-14)", () => {
  const line = (area: string, text: string) => `${area} | ${text}`;
  const areas = [
    { id: "craft", name: "Craft" },
    { id: "health", name: "Health" },
  ];

  it("is the whole-life words alone when no area has its own line", () => {
    const items = [item("v", "vision", "A quiet house by the sea")];
    expect(wholeMark(items, "vision", areas, line)).toEqual({ text: "A quiet house by the sea", folded: [] });
    expect(wholeMark([], "ten-year", areas, line)).toEqual({ text: "", folded: [] });
  });

  it("keeps the old lines by area, under the whole-life words in the areas' order, each worded by `line`", () => {
    const items = [
      item("v", "vision", "A quiet house by the sea"),
      item("vh", "vision", "Strong enough to hike every summer", { categoryId: "health" }),
      item("vc", "vision", "Work I'm proud of", { categoryId: "craft" }),
      item("th", "ten-year", "Ten", { categoryId: "health" }),
    ];
    const vision = wholeMark(items, "vision", areas, line);
    expect(vision.text.split("\n")).toEqual(["A quiet house by the sea", line("Craft", "Work I'm proud of"), line("Health", "Strong enough to hike every summer")]);
    expect(vision.folded.map((i) => i.id)).toEqual(["vc", "vh"]);
    // An area's line with no whole-life words above it still shows, alone.
    expect(wholeMark(items, "ten-year", areas, line)).toEqual({ text: line("Health", "Ten"), folded: [items[3]] });
  });

  it("leaves out a set-aside line, and a retired area's, which stays as it was", () => {
    const items = [
      item("v", "vision", "A quiet house by the sea"),
      item("vh", "vision", "Old words", { categoryId: "health" }, 0, true),
      item("vg", "vision", "A garden", { categoryId: "garden" }),
    ];
    expect(wholeMark(items, "vision", areas, line)).toEqual({ text: "A quiet house by the sea", folded: [] });
  });

  it("puts a draft of the whole-life words in their place, keeping the areas' lines", () => {
    const items = [item("v", "vision", "A quiet house"), item("vh", "vision", "Hiking", { categoryId: "health" })];
    expect(wholeMark(items, "vision", areas, line, " A quiet house by the sea ").text).toBe(`A quiet house by the sea\n${line("Health", "Hiking")}`);
  });
});
