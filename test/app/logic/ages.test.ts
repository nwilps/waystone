import { describe, expect, it } from "vitest";
import { ageOn, markAge } from "../../../app/src/logic/ages.ts";

describe("ages (ADR-0016)", () => {
  it("count whole years, turning on the birthday", () => {
    expect(ageOn("1990-04-12", "2026-04-11")).toBe(35);
    expect(ageOn("1990-04-12", "2026-04-12")).toBe(36);
    expect(ageOn("1992-02-29", "2027-02-28")).toBe(34);
    expect(ageOn("1992-02-29", "2027-03-01")).toBe(35);
  });

  it("at the 5-, 10- and 30-year marks, by the end of each mark's year", () => {
    expect(markAge("1990-04-12", 2027, 5)).toEqual({ years: 5, year: 2031, age: 41 });
    expect(markAge("1990-04-12", 2027, 10)).toEqual({ years: 10, year: 2036, age: 46 });
    expect(markAge("1990-04-12", 2027, 30)).toEqual({ years: 30, year: 2056, age: 66 });
  });
});
