import type { Day } from "../../../src/scoring/days.ts";

/** The local calendar day: the day ends at local midnight, with no setting (ADR-0016). */
export function localDay(at: Date = new Date()): Day {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}
