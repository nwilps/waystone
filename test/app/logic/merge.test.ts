import { describe, expect, it } from "vitest";
import { higherLevel, mergedName, planMerge, type MergeSide } from "../../../app/src/logic/merge.ts";

const side = (id: string, name: string, level: MergeSide["level"], felt: number | null = null): MergeSide => ({ id, name, level, felt });

describe("merging two areas during setup (ADR-0018)", () => {
  it("combines the names and keeps the higher level", () => {
    expect(mergedName(" Health ", "Body")).toBe("Health and Body");
    expect(higherLevel("Light", "Core")).toBe("Core");
    expect(planMerge(side("a", "Health", "Light"), side("b", "Body", "Important"), "")).toEqual({
      needs: null, keep: "a", retire: "b", name: "Health and Body", level: "Important",
    });
    expect(planMerge(side("a", "Health", "Light"), side("b", "Body", "Light"), " Body ")).toMatchObject({ name: "Body" });
  });

  it("keeps the one with a felt score", () => {
    expect(planMerge(side("a", "Health", "Core"), side("b", "Body", "Core", 60), "Health")).toMatchObject({ keep: "b", retire: "a" });
    expect(planMerge(side("a", "Health", "Core", 40), side("b", "Body", "Core"), "Health")).toMatchObject({ keep: "a", retire: "b" });
  });

  it("asks which felt score to keep when both have one", () => {
    const a = side("a", "Health", "Core", 40);
    const b = side("b", "Body", "Core", 60);
    expect(planMerge(a, b, "Health")).toEqual({ needs: "felt-choice" });
    expect(planMerge(a, b, "Health", "b")).toMatchObject({ keep: "b", retire: "a" });
    expect(planMerge(a, b, "Health", "a")).toMatchObject({ keep: "a", retire: "b" });
  });
});
