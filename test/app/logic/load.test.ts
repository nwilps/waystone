import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { LOAD, loadCheck, type AreaLoad } from "../../../app/src/logic/load.ts";

// The words are Noah's (content/interface/onboarding.txt): expected text is built from them, never pinned.
const t = copyFrom("interface/onboarding.txt");
const goals = (count: number) => (count === 1 ? t("common.goals-one", { count }) : t("common.goals-many", { count }));
const areas = (count: number) => (count === 1 ? t("common.areas-one", { count }) : t("common.areas-many", { count }));
const set = (g: number, a: number) => t("load.set", { goals: goals(g), areas: areas(a) });
const later = t("load.later");

const area = (name: string, level: AreaLoad["level"], goals: number, tasks = 0): AreaLoad => ({ name, level, goals, tasks });

describe("the load check before the first stone (ADR-0018, ADR-0020)", () => {
  it("suggests starting smaller at eight Important goals, and not below", () => {
    expect(LOAD.aLot).toBe(8);
    const seven = loadCheck(["A", "B", "C", "D", "E", "F", "G"].map((n) => area(n, "Important", 1)));
    expect(seven.load).toBe(7);
    expect(seven.heavy).toBe(false);
    expect(seven.headline).toBe(`${t("load.headline-good", { set: set(7, 7) })} ${later}`);
    const eight = loadCheck([area("A", "Important", 2), area("B", "Important", 2), area("C", "Important", 2), area("D", "Important", 2)]);
    expect(eight.heavy).toBe(true);
  });

  it("weights goals by their area's level", () => {
    // Seven goals in Core areas weigh 8.75: a lot to start with. Five in Light areas weigh 3.75.
    expect(loadCheck([area("A", "Core", 3), area("B", "Core", 3), area("C", "Core", 1)]).heavy).toBe(true);
    expect(loadCheck([area("A", "Core", 3), area("B", "Core", 3)]).heavy).toBe(false);
    expect(loadCheck(["A", "B", "C", "D", "E"].map((n) => area(n, "Light", 1))).load).toBe(3.75);
  });

  it("counts a one-off task as half a goal", () => {
    const check = loadCheck([area("Home", "Important", 2, 4)]);
    expect(check.load).toBe(4);
    const across = t("load.set-with-tasks", { goals: goals(2), tasks: t("load.tasks-many", { count: 4 }), areas: areas(1) });
    expect(check.headline).toBe(`${t("load.headline-good", { set: across })} ${later}`);
  });

  it("encourages starting small, and says more can come at each quarterly", () => {
    const check = loadCheck([
      area("Health", "Core", 3), area("Work", "Core", 3), area("Money", "Important", 2),
      area("People", "Important", 2), area("Home", "Light", 2), area("Learning", "Light", 2),
    ]);
    expect(check.goals).toBe(14);
    expect(check.headline).toBe(`${t("load.headline-a-lot", { set: set(14, 6) })} ${later}`);
  });

  it("is never a warning", () => {
    const words = [
      loadCheck([area("A", "Core", 9)]),
      loadCheck([area("A", "Light", 3)]),
      loadCheck([area("A", "Important", 1)]),
      loadCheck([area("A", "Important", 0)]),
    ].flatMap((c) => [c.headline, ...c.notes]).join(" ");
    expect(words).not.toMatch(/too (much|many)|warning|careful|crowded|\btrim\b/i);
  });

  it("notices one area fuller than a start needs, even when the total is fine", () => {
    const full = loadCheck([area("Health", "Important", 4)]);
    expect(full.heavy).toBe(true);
    expect(full.notes).toEqual([t("load.note-full", { area: "Health", count: 4 })]);
    expect(full.headline).toBe(`${t("load.headline-fuller", { set: set(4, 1) })} ${later}`);
    expect(loadCheck([area("Home", "Light", 2)]).notes).toEqual([t("load.note-light", { area: "Home", count: 2 })]);
    expect(loadCheck([area("Home", "Light", 1)]).heavy).toBe(false);
    expect(loadCheck([area("Health", "Important", 3)]).heavy).toBe(false);
  });

  it("takes an area with no goals as a fine start: watched for the quarter", () => {
    const some = loadCheck([area("Work", "Core", 1), area("Home", "Light", 0), area("People", "Important", 0)]);
    expect(some.heavy).toBe(false);
    expect(some.notes).toEqual([]);
    expect(some.headline).toBe(`${t("load.headline-good", { set: set(1, 3) })} ${t("load.watched", { who: t("load.watched-many", { count: 2 }) })} ${later}`);
    const none = loadCheck([area("Work", "Core", 0), area("Home", "Light", 0)]);
    expect(none.load).toBe(0);
    expect(none.heavy).toBe(false);
    expect(none.headline).toBe(t("load.headline-none", { areas: areas(2) }));
    expect(Number.isNaN(none.load)).toBe(false);
  });

  it("can be tuned", () => {
    expect(loadCheck([area("A", "Important", 3)], { ...LOAD, aLot: 3 }).heavy).toBe(true);
  });
});
