/**
 * The birth date, typed as DD/MM/YYYY with no picker (ADR-0026): what the
 * three boxes make, or a plain sentence saying what to check. Pure: no DOM.
 */
import type { Day } from "../data/types.ts";

/** The oldest anyone is taken to be. */
const OLDEST = 130;

export type BirthDate = { readonly day: Day } | { readonly problem: string };

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** A day, a month and a year as typed (digits only), checked against today. */
export function parseBirthDate(day: string, month: string, year: string, today: Day): BirthDate {
  const [d, m, y] = [day, month, year].map((s) => s.trim());
  if (!d || !m || !y) return { problem: "Your birth date, please: the day, the month and the year." };
  if (![d, m, y].every((s) => /^\d+$/.test(s)) || y.length !== 4) return { problem: "The date as numbers, please: DD/MM/YYYY." };
  const [dn, mn, yn] = [Number(d), Number(m), Number(y)];
  const date = new Date(Date.UTC(yn, mn - 1, dn));
  if (mn < 1 || mn > 12 || dn < 1 || date.getUTCDate() !== dn || date.getUTCMonth() !== mn - 1) {
    return { problem: "That date doesn't exist. Check the day and month?" };
  }
  const iso = `${pad(yn, 4)}-${pad(mn, 2)}-${pad(dn, 2)}`;
  if (iso >= today) return { problem: "That date is still to come. Check the year?" };
  if (yn < Number(today.slice(0, 4)) - OLDEST) return { problem: "That's a long time ago. Check the year?" };
  return { day: iso };
}

/** A saved birthday back into its three boxes. */
export function birthDateParts(day: Day | null): { day: string; month: string; year: string } {
  if (!day) return { day: "", month: "", year: "" };
  return { day: day.slice(8, 10), month: day.slice(5, 7), year: day.slice(0, 4) };
}
