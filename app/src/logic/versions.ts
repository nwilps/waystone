/**
 * The dashboard's view of dated history (ADR-0005): what each thing looked
 * like on a day, using the scoring engine's own rule.
 */
import type { Day } from "../../../src/scoring/days.ts";
import { versionOn } from "../../../src/scoring/history.ts";
import type { VersionStamp } from "../data/types.ts";

/** The version in effect on `day`, if the thing existed and wasn't retired. */
export function activeOn<V extends VersionStamp>(item: { readonly versions: readonly V[] }, day: Day): V | undefined {
  const version = versionOn(item.versions, day);
  return version && !version.retired ? version : undefined;
}

/** The newest version regardless of its date: what a settings screen edits. */
export function latest<V extends VersionStamp>(item: { readonly versions: readonly V[] }): V | undefined {
  return versionOn(item.versions, "9999-12-31");
}

/** Everything active on `day`, each with its version there. */
export function activeItems<I extends { readonly versions: readonly VersionStamp[] }>(
  items: readonly I[],
  day: Day,
): { item: I; version: I["versions"][number] }[] {
  return items.flatMap((item) => {
    const version = activeOn(item, day);
    return version ? [{ item, version }] : [];
  });
}
