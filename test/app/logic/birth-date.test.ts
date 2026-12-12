import { describe, expect, it } from "vitest";
import { birthDateParts, parseBirthDate } from "../../../app/src/logic/birth-date.ts";
import { copyFrom } from "../../../app/src/logic/copy.ts";

const t = copyFrom("interface/onboarding.txt");

const TODAY = "2026-12-30";

describe("the typed birth date (ADR-0026)", () => {
  it("reads DD/MM/YYYY into a day", () => {
    expect(parseBirthDate("12", "04", "1990", TODAY)).toEqual({ day: "1990-04-12" });
    expect(parseBirthDate("1", "4", "1990", TODAY)).toEqual({ day: "1990-04-01" });
    expect(parseBirthDate("29", "02", "2000", TODAY)).toEqual({ day: "2000-02-29" });
  });

  it("says plainly what to check", () => {
    expect(parseBirthDate("", "04", "1990", TODAY)).toEqual({ problem: t("profile.date-missing") });
    expect(parseBirthDate("31", "04", "1990", TODAY)).toEqual({ problem: t("profile.date-not-real") });
    expect(parseBirthDate("29", "02", "2001", TODAY)).toEqual({ problem: t("profile.date-not-real") });
    expect(parseBirthDate("12", "13", "1990", TODAY)).toEqual({ problem: t("profile.date-not-real") });
    expect(parseBirthDate("12", "04", "90", TODAY)).toEqual({ problem: t("profile.date-not-numbers") });
    expect(parseBirthDate("31", "12", "2026", TODAY)).toEqual({ problem: t("profile.date-to-come") });
    expect(parseBirthDate("12", "04", "1850", TODAY)).toEqual({ problem: t("profile.date-too-long-ago") });
  });

  it("puts a saved birthday back into its boxes", () => {
    expect(birthDateParts("1990-04-12")).toEqual({ day: "12", month: "04", year: "1990" });
    expect(birthDateParts(null)).toEqual({ day: "", month: "", year: "" });
  });
});
