/**
 * Dates typed as DD/MM/YYYY with no picker: the birth date (ADR-0026), and a
 * one-off goal's due date in the onboarding (ADR-0028, 2026-12-14). What the
 * three boxes make, or a plain sentence saying what to check, from
 * `content/interface/onboarding.txt`. Pure: no DOM.
 */
import type { Day } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/onboarding.txt");

/** The oldest anyone is taken to be. */
const OLDEST = 130;

export type BirthDate = { readonly day: Day } | { readonly problem: string };

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** Three filled boxes as a real day, or what to check. */
function realDay(d: string, m: string, y: string): BirthDate {
  if (![d, m, y].every((s) => /^\d+$/.test(s)) || y.length !== 4) return { problem: t("profile.date-not-numbers") };
  const [dn, mn, yn] = [Number(d), Number(m), Number(y)];
  const date = new Date(Date.UTC(yn, mn - 1, dn));
  if (mn < 1 || mn > 12 || dn < 1 || date.getUTCDate() !== dn || date.getUTCMonth() !== mn - 1) {
    return { problem: t("profile.date-not-real") };
  }
  return { day: `${pad(yn, 4)}-${pad(mn, 2)}-${pad(dn, 2)}` };
}

/** A day, a month and a year as typed (digits only), checked against today. */
export function parseBirthDate(day: string, month: string, year: string, today: Day): BirthDate {
  const [d, m, y] = [day, month, year].map((s) => s.trim());
  if (!d || !m || !y) return { problem: t("profile.date-missing") };
  const real = realDay(d, m, y);
  if ("problem" in real) return real;
  if (real.day >= today) return { problem: t("profile.date-to-come") };
  if (Number(y) < Number(today.slice(0, 4)) - OLDEST) return { problem: t("profile.date-too-long-ago") };
  return real;
}

/** A due date as typed: all three boxes empty is none (the quarter's end); some empty, or a day that doesn't exist, is said. */
export function parseDueDate(day: string, month: string, year: string): { readonly day: Day | null } | { readonly problem: string } {
  const [d, m, y] = [day, month, year].map((s) => s.trim());
  if (!d && !m && !y) return { day: null };
  if (!d || !m || !y) return { problem: t("area-goals.done-incomplete") };
  return realDay(d, m, y);
}

/** A saved date back into its three boxes. */
export function birthDateParts(day: Day | null): { day: string; month: string; year: string } {
  if (!day) return { day: "", month: "", year: "" };
  return { day: day.slice(8, 10), month: day.slice(5, 7), year: day.slice(0, 4) };
}
