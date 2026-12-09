import type { Day } from "./days.ts";
import type { CheckIn, CheckInValue } from "./types.ts";

/**
 * Each day's value: the newest check-in for the day wins (by `loggedAt`, then
 * `id`, as the database's `check_ins_current` view orders them). A day whose
 * newest check-in is `null` was cleared, and is unknown like a day never logged.
 */
export function resolveCheckIns(checkIns: readonly CheckIn[]): Map<Day, NonNullable<CheckInValue>> {
  const newest = new Map<Day, CheckIn>();
  for (const entry of checkIns) {
    const held = newest.get(entry.day);
    if (!held || entry.loggedAt > held.loggedAt || (entry.loggedAt === held.loggedAt && entry.id > held.id)) {
      newest.set(entry.day, entry);
    }
  }
  const out = new Map<Day, NonNullable<CheckInValue>>();
  for (const [day, entry] of newest) if (entry.value !== null) out.set(day, entry.value);
  return out;
}
