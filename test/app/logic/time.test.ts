import { describe, expect, it } from "vitest";
import { copyFrom } from "../../../app/src/logic/copy.ts";
import { ACTIVE, aboutDuration, activeMinutes } from "../../../app/src/logic/time.ts";

const t = copyFrom("interface/shared.txt");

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
    expect(aboutDuration(3)).toBe(t("time.few-minutes"));
    expect(aboutDuration(23)).toBe(t("time.minutes", { minutes: 25 }));
    expect(aboutDuration(50)).toBe(t("time.an-hour"));
    expect(aboutDuration(95)).toBe(t("time.hours", { hours: "1½" }));
    expect(aboutDuration(150)).toBe(t("time.hours", { hours: "2½" }));
    expect(aboutDuration(170)).toBe(t("time.hours", { hours: "3" }));
  });
});
