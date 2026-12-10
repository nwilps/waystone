import { describe, expect, it } from "vitest";
import { LOAD, loadCheck, type AreaLoad } from "../../../app/src/logic/load.ts";

const area = (name: string, level: AreaLoad["level"], goals: number, tasks = 0): AreaLoad => ({ name, level, goals, tasks });

describe("the load check before the first stone (ADR-0018, ADR-0020)", () => {
  it("suggests starting smaller at eight Important goals, and not below", () => {
    expect(LOAD.aLot).toBe(8);
    const seven = loadCheck(["A", "B", "C", "D", "E", "F", "G"].map((n) => area(n, "Important", 1)));
    expect(seven.load).toBe(7);
    expect(seven.heavy).toBe(false);
    expect(seven.headline).toBe("You've set 7 goals across 7 areas. That's a good size to start with: let it build over time. You can add more at each quarterly meeting.");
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
    expect(check.headline).toMatch(/^You've set 2 goals and 4 one-off tasks across 1 area\./);
  });

  it("encourages starting small, and says more can come at each quarterly", () => {
    const check = loadCheck([
      area("Health", "Core", 3), area("Work", "Core", 3), area("Money", "Important", 2),
      area("People", "Important", 2), area("Home", "Light", 2), area("Learning", "Light", 2),
    ]);
    expect(check.goals).toBe(14);
    expect(check.headline).toBe(
      "You've set 14 goals across 6 areas. That's a lot to start with. Plans that start small tend to last: you could keep the few that matter most now. You can add more at each quarterly meeting.",
    );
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
    expect(full.notes).toEqual(["Health has 4 goals. One or two is plenty to start there; the rest can wait for a quarterly."]);
    expect(full.headline).toBe("You've set 4 goals across 1 area. A good start, with one area fuller than it needs to be. You can add more at each quarterly meeting.");
    expect(loadCheck([area("Home", "Light", 2)]).notes).toEqual(["Home is Light and has 2 goals. One is plenty for a Light area to start."]);
    expect(loadCheck([area("Home", "Light", 1)]).heavy).toBe(false);
    expect(loadCheck([area("Health", "Important", 3)]).heavy).toBe(false);
  });

  it("takes an area with no goals as a fine start: watched for the quarter", () => {
    const some = loadCheck([area("Work", "Core", 1), area("Home", "Light", 0), area("People", "Important", 0)]);
    expect(some.heavy).toBe(false);
    expect(some.notes).toEqual([]);
    expect(some.headline).toBe(
      "You've set 1 goal across 3 areas. That's a good size to start with: let it build over time. 2 areas will simply be watched this quarter, and that's fine. You can add more at each quarterly meeting.",
    );
    const none = loadCheck([area("Work", "Core", 0), area("Home", "Light", 0)]);
    expect(none.load).toBe(0);
    expect(none.heavy).toBe(false);
    expect(none.headline).toBe("No goals yet, across 2 areas. That's a real start: watch how this quarter goes, and add goals at the next quarterly meeting.");
    expect(Number.isNaN(none.load)).toBe(false);
  });

  it("can be tuned", () => {
    expect(loadCheck([area("A", "Important", 3)], { ...LOAD, aLot: 3 }).heavy).toBe(true);
  });
});
