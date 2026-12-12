import { describe, expect, it } from "vitest";
import { PRIORITY_ORDER, byPriority, elevatedOf, elevationChanges, shifted } from "../../../app/src/logic/order.ts";

const goal = (id: string, priority: "High" | "Medium" | "Low", elevated = false) => ({ id, priority, elevated });

describe("order what matters (ADR-0028)", () => {
  it("groups goals High, Medium, Low, keeping their order", () => {
    expect(PRIORITY_ORDER).toEqual(["High", "Medium", "Low"]);
    const groups = byPriority([goal("a", "Medium"), goal("b", "High"), goal("c", "Medium")]);
    expect(groups.High.map((g) => g.id)).toEqual(["b"]);
    expect(groups.Medium.map((g) => g.id)).toEqual(["a", "c"]);
    expect(groups.Low).toEqual([]);
  });

  it("moves a goal one group up or down with its buttons, and no further than the ends", () => {
    expect(shifted("Medium", "up")).toBe("High");
    expect(shifted("Medium", "down")).toBe("Low");
    expect(shifted("High", "up")).toBeNull();
    expect(shifted("Low", "down")).toBeNull();
  });
});

describe("elevate a goal, at most one (ADR-0028)", () => {
  it("elevates the chosen goal and lets any other go", () => {
    const goals = [goal("a", "Medium", true), goal("b", "Medium"), goal("c", "Low")];
    expect(elevationChanges(goals, "b").map((c) => [c.goal.id, c.elevated])).toEqual([["a", false], ["b", true]]);
    expect(elevationChanges(goals, "a")).toEqual([]);
  });

  it("elevates none when none is chosen", () => {
    expect(elevationChanges([goal("a", "High", true), goal("b", "Low", true)], null).map((c) => c.goal.id)).toEqual(["a", "b"]);
    expect(elevationChanges([goal("a", "High")], null)).toEqual([]);
  });

  it("reads which one is elevated", () => {
    expect(elevatedOf([goal("a", "High"), goal("b", "Low", true)])).toBe("b");
    expect(elevatedOf([goal("a", "High")])).toBeNull();
  });
});
