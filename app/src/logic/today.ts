import type { Day } from "../../../src/scoring/days.ts";

/** The local calendar day of a moment: the day ends at local midnight, with no setting (ADR-0016). */
export function localDay(at: Date): Day {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/*
 * Preview a date (ADR-0031), dev mode only: Waystone can act, for a while, as
 * if today were another day, to see how the plan will look. The day is held
 * here, in memory only: never saved anywhere, and gone when Waystone is
 * closed. While it is set, the data client refuses every write
 * (`data/client.ts`).
 *
 * Only the dev tools set it (`app/src/dev/preview.ts`, drawn once the shell
 * says dev mode is on). In a build for real use `import.meta.env.DEV` is
 * false, so a preview can never be set and today is always the real day.
 */
let preview: Day | null = null;

/** Today, for every screen: the previewed day if there is one (dev mode only), else the real local day. The one clock. */
export function currentDay(): Day {
  return (import.meta.env.DEV ? preview : null) ?? localDay(new Date());
}

/** Previews `day`, or with null goes back to today. Anything that isn't a whole date is ignored, and so is everything outside a dev build. */
export function setPreviewDate(day: Day | null): void {
  if (!import.meta.env.DEV) return;
  if (day === null) preview = null;
  else if (isWholeDate(day)) preview = day;
}

function isWholeDate(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const at = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day;
}

export function previewDate(): Day | null {
  return import.meta.env.DEV ? preview : null;
}

export function isPreviewing(): boolean {
  return previewDate() !== null;
}
