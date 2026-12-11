import { describe, expect, it } from "vitest";
import { ACTIVE, aboutDuration, activeMinutes } from "../../../app/src/logic/time.ts";

const at = (step: string, time: string) => ({ step, reachedAt: `2026-12-30T${time}:00.000Z` });

describe("active time (ADR-0026)", () => {
  it("adds the gaps between the steps reached", () => {
    expect(activeMinutes([at("profile", "09:00"), at("faith", "09:05"), at("cairn", "09:12")])).toBe(12);
  });

  it(`caps each gap at ${ACTIVE.gapCapMinutes} minutes, so a break or an idle hour doesn't count`, () => {
    const reached = [at("profile", "09:00"), at("reflect:0", "09:10"), at("reflect:1", "13:10"), at("halfway", "13:20")];
    expect(activeMinutes(reached)).toBe(10 + ACTIVE.gapCapMinutes + 10);
  });

  it("runs to the first time a step was reached, or says it wasn't", () => {
    const reached = [at("profile", "09:00"), at("halfway", "10:00"), at("second-half", "10:05"), at("halfway", "10:10")];
    expect(activeMinutes(reached, "halfway")).toBe(ACTIVE.gapCapMinutes);
    expect(activeMinutes(reached, "review")).toBeNull();
    // Nothing reached yet: no time to say.
    expect(activeMinutes([])).toBeNull();
  });

  it("over two days, leaves out the night", () => {
    const reached = [at("profile", "09:00"), at("halfway", "09:15"), { step: "second-half", reachedAt: "2026-12-31T09:00:00.000Z" }, { step: "review", reachedAt: "2026-12-31T09:10:00.000Z" }];
    expect(activeMinutes(reached)).toBe(15 + ACTIVE.gapCapMinutes + 10);
  });

  it("reads as a person would say it, rounded", () => {
    expect(aboutDuration(3)).toBe("a few minutes");
    expect(aboutDuration(23)).toBe("about 25 minutes");
    expect(aboutDuration(50)).toBe("about an hour");
    expect(aboutDuration(95)).toBe("about 1½ hours");
    expect(aboutDuration(150)).toBe("about 2½ hours");
    expect(aboutDuration(170)).toBe("about 3 hours");
  });
});
