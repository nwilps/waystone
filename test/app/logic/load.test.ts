import { describe, expect, it } from "vitest";
import { LOAD, loadCheck, type AreaLoad } from "../../../app/src/logic/load.ts";

const area = (name: string, level: AreaLoad["level"], goals: number, tasks = 0): AreaLoad => ({ name, level, goals, tasks });

describe("the load check before the first stone (ADR-0018)", () => {
  it("speaks up at a dozen Important goals, and not below", () => {
    expect(LOAD.aLot).toBe(12);
    const eleven = loadCheck([area("A", "Important", 3), area("B", "Important", 3), area("C", "Important", 3), area("D", "Important", 2)]);
    expect(eleven.load).toBe(11);
    expect(eleven.heavy).toBe(false);
    expect(eleven.headline).toBe("You've set 11 goals across 4 areas. That looks like a quarter you can carry alongside real life.");
    const twelve = loadCheck([area("A", "Important", 3), area("B", "Important", 3), area("C", "Important", 3), area("D", "Important", 3)]);
    expect(twelve.heavy).toBe(true);
  });

  it("weights goals by their area's level", () => {
    // Ten goals in Core areas weigh 12.5: a lot. Ten in Light areas weigh 7.5.
    expect(loadCheck([area("A", "Core", 4), area("B", "Core", 3), area("C", "Core", 3)]).heavy).toBe(true);
    expect(loadCheck([area("A", "Light", 2), area("B", "Light", 2), area("C", "Light", 2), area("D", "Light", 2), area("E", "Light", 2)]).load).toBe(7.5);
  });

  it("counts a one-off task as half a goal", () => {
    const check = loadCheck([area("Home", "Important", 2, 4)]);
    expect(check.load).toBe(4);
    expect(check.headline).toMatch(/^You've set 2 goals and 4 one-off tasks across 1 area\./);
  });

  it("says the example in plain words", () => {
    const check = loadCheck([
      area("Health", "Core", 3), area("Work", "Core", 3), area("Money", "Important", 2),
      area("People", "Important", 2), area("Home", "Light", 2), area("Learning", "Light", 2),
    ]);
    expect(check.goals).toBe(14);
    expect(check.headline).toBe("You've set 14 goals across 6 areas. That's a lot for one quarter alongside real life. Want to trim any?");
  });

  it("notices a crowded area even when the total is fine", () => {
    const crowded = loadCheck([area("Health", "Important", 5)]);
    expect(crowded.heavy).toBe(true);
    expect(crowded.notes).toEqual(["Health has 5 goals. One area rarely holds more than 4 well."]);
    expect(crowded.headline).toMatch(/one area may be crowded/);
    expect(loadCheck([area("Home", "Light", 3)]).notes).toEqual(["Home is Light but has 3 goals. Light areas usually carry one or two."]);
    expect(loadCheck([area("Home", "Light", 2)]).heavy).toBe(false);
  });

  it("can be tuned", () => {
    expect(loadCheck([area("A", "Important", 3)], { ...LOAD, aLot: 3 }).heavy).toBe(true);
  });
});
