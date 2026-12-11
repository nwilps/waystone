import { describe, expect, it } from "vitest";
import type { TrajectoryItem } from "../../../app/src/data/types.ts";
import { STONES_PER_STAGE, areaLineShown, markText, nearestStone, stonesOf } from "../../../app/src/logic/trajectory.ts";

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

  it("opens a Core area's line, lightens an Important one's, folds a Light one's", () => {
    expect(areaLineShown("Core")).toBe("open");
    expect(areaLineShown("Important")).toBe("lighter");
    expect(areaLineShown("Light")).toBe("folded");
  });
});
