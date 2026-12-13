import type { Day } from "../../../src/scoring/days.ts";

/** The local calendar day of a moment: the day ends at local midnight, with no setting (ADR-0016). */
export function localDay(at: Date): Day {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/*
 * Preview a date (ADR-0031): Waystone can act, for a while, as if today were
 * another day, to see how the plan will look. The day is held here, in
 * memory only: never saved anywhere, and gone when Waystone is closed.
 * While it is set, the data client refuses every write (`data/client.ts`).
 */
let preview: Day | null = null;

/** Today, for every screen: the previewed day if there is one, else the real local day. The one clock. */
export function currentDay(): Day {
  return preview ?? localDay(new Date());
}

/** Previews `day`, or with null goes back to today. Anything that isn't a whole date is ignored. */
export function setPreviewDate(day: Day | null): void {
  if (day === null) preview = null;
  else if (isWholeDate(day)) preview = day;
}

function isWholeDate(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const at = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day;
}

export function previewDate(): Day | null {
  return preview;
}

export function isPreviewing(): boolean {
  return preview !== null;
}
