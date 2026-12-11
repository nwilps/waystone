import { describe, expect, it } from "vitest";
import { birthDateParts, parseBirthDate } from "../../../app/src/logic/birth-date.ts";

const TODAY = "2026-12-30";

describe("the typed birth date (ADR-0026)", () => {
  it("reads DD/MM/YYYY into a day", () => {
    expect(parseBirthDate("12", "04", "1990", TODAY)).toEqual({ day: "1990-04-12" });
    expect(parseBirthDate("1", "4", "1990", TODAY)).toEqual({ day: "1990-04-01" });
    expect(parseBirthDate("29", "02", "2000", TODAY)).toEqual({ day: "2000-02-29" });
  });

  it("says plainly what to check", () => {
    expect(parseBirthDate("", "04", "1990", TODAY)).toEqual({ problem: "Your birth date, please: the day, the month and the year." });
    expect(parseBirthDate("31", "04", "1990", TODAY)).toEqual({ problem: "That date doesn't exist. Check the day and month?" });
    expect(parseBirthDate("29", "02", "2001", TODAY)).toEqual({ problem: "That date doesn't exist. Check the day and month?" });
    expect(parseBirthDate("12", "13", "1990", TODAY)).toEqual({ problem: "That date doesn't exist. Check the day and month?" });
    expect(parseBirthDate("12", "04", "90", TODAY)).toEqual({ problem: "The date as numbers, please: DD/MM/YYYY." });
    expect(parseBirthDate("31", "12", "2026", TODAY)).toEqual({ problem: "That date is still to come. Check the year?" });
    expect(parseBirthDate("12", "04", "1850", TODAY)).toEqual({ problem: "That's a long time ago. Check the year?" });
  });

  it("puts a saved birthday back into its boxes", () => {
    expect(birthDateParts("1990-04-12")).toEqual({ day: "12", month: "04", year: "1990" });
    expect(birthDateParts(null)).toEqual({ day: "", month: "", year: "" });
  });
});
