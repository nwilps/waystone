import { addDays, daysOf, type Day, type Span } from "./days.ts";
import type { GoalVersion, Versioned } from "./types.ts";

function later(a: Versioned, b: Versioned): boolean {
  if (a.effectiveOn !== b.effectiveOn) return a.effectiveOn > b.effectiveOn;
  if (a.recordedAt !== b.recordedAt) return a.recordedAt > b.recordedAt;
  return a.id > b.id;
}

/**
 * The version in effect on a day (ADR-0005): the latest `effectiveOn` on or
 * before it, two on one day ordered by `recordedAt`, then `id`. Undefined
 * before the first version.
 */
export function versionOn<V extends Versioned>(versions: readonly V[], day: Day): V | undefined {
  let best: V | undefined;
  for (const v of versions) if (v.effectiveOn <= day && (!best || later(v, best))) best = v;
  return best;
}

/** The days of a span on which the thing was active (had a version, not retired), with that version. */
export function activeDays<V extends Versioned>(versions: readonly V[], span: Span): { day: Day; version: V }[] {
  const out: { day: Day; version: V }[] = [];
  for (const day of daysOf(span)) {
    const version = versionOn(versions, day);
    if (version && !version.retired) out.push({ day, version });
  }
  return out;
}

/** The version that sets weights for a period: the one in effect on the last active day. */
export function weightingVersion<V extends Versioned>(versions: readonly V[], span: Span): V | undefined {
  return activeDays(versions, span).at(-1)?.version;
}

/** A run of active days scored under one tracking style and its settings. */
export interface Stretch {
  readonly days: Day[];
  readonly version: GoalVersion;
}

/** JSON with sorted keys, so two equal settings compare equal whatever their key order. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * The stretches of a period (ADR-0005): consecutive active days under the same
 * style and settings. A style switch mid-quarter gives two stretches, the old
 * style before the switch and the new one after. A change to the priority,
 * the category or the name does not split a stretch.
 */
export function stretches(versions: readonly GoalVersion[], span: Span): Stretch[] {
  const out: { days: Day[]; version: GoalVersion; key: string; lastDay: Day }[] = [];
  for (const { day, version } of activeDays(versions, span)) {
    const key = canonical(version.config);
    const current = out.at(-1);
    const continues = current && current.key === key && addDays(current.lastDay, 1) === day;
    if (continues) {
      current.days.push(day);
      current.lastDay = day;
      current.version = version;
    } else {
      out.push({ days: [day], version, key, lastDay: day });
    }
  }
  return out.map(({ days, version }) => ({ days, version }));
}
