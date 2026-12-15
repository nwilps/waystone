/**
 * The report's Suggestions column (ADR-0032). A cell stays empty unless there
 * is a real signal: a gap of 10 points or more between felt and tracked,
 * going over target, a goal stopped in the period, consistency far from
 * volume (ADR-0007, ADR-0008), or many days not logged. Felt above tracked
 * points toward a lower target or more consistency, unless the days simply
 * weren't logged; felt below tracked toward raising or stretching. Never "close
 * to how it felt": a small gap says nothing.
 *
 * Pure. Every threshold is a named constant here, to tune after the dry run.
 * The words are in `content/interface/meetings.txt`.
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { StyleConfig } from "../data/types.ts";
import { copyFrom } from "./copy.ts";
import { describeConfig } from "./styles.ts";

const t = copyFrom("interface/meetings.txt");

/** A gap of this many points or more is worth a word, said gently. */
export const GAP_GENTLE = 10;
/** A gap of this many points or more is said more strongly. */
export const GAP_STRONG = 20;
/** When this share of a goal's active days or more had nothing logged, the log may be short of what happened. */
export const UNLOGGED_SHARE = 0.25;
/** Fewer active days than this, and unlogged days aren't worth a word. */
export const UNLOGGED_MIN_DAYS = 7;
/** Consistency and volume this many points apart or more: bursts, or thin weeks. */
export const MIX_GAP = 20;
/** At most this many signals in one cell. */
export const MAX_SIGNALS = 2;

export interface SuggestionSignals {
  /** The real percentage when above 100 (ADR-0007), else null. */
  readonly overflow?: number | null;
  /** The day the goal was stopped, if it was stopped in the period. */
  readonly stoppedOn?: Day | null;
  /** The goal's consistency and volume over the period (frequency and concrete goals), if known. */
  readonly consistency?: number | null;
  readonly volume?: number | null;
  /** Days with nothing logged, of the days the goal was active. */
  readonly unlogged?: { readonly missing: number; readonly days: number } | null;
  /** The goal's target as it was in the period, for a lower one to suggest. */
  readonly config?: StyleConfig | null;
  /** A new target set in this meeting, and which way it moved. */
  readonly retarget?: { readonly direction: "up" | "down" | "other"; readonly target: string } | null;
}

export interface SuggestionRow extends SuggestionSignals {
  readonly felt: number | null;
  readonly tracked: number | null;
}

/** Tracked minus felt, in whole points: plus means it went better than it felt. Null without both. */
export function gapOf(felt: number | null, tracked: number | null): number | null {
  return felt === null || tracked === null ? null : Math.round(tracked) - felt;
}

/** "+4", "−11" (a true minus sign), "0"; empty without both scores. */
export function gapText(felt: number | null, tracked: number | null): string {
  const gap = gapOf(felt, tracked);
  if (gap === null) return "";
  return gap > 0 ? `+${gap}` : gap < 0 ? `−${-gap}` : "0";
}

/**
 * One fewer a day, a week or a month, for a frequency goal that asks for more
 * than one. Both targets are said whole, with their period ("twice a month"),
 * never a bare number.
 */
function lowerTarget(config: StyleConfig | null | undefined): { lower: string; current: string } | null {
  if (!config || config.style !== "frequency" || config.times < 2) return null;
  return { lower: describeConfig({ ...config, times: config.times - 1 }), current: describeConfig(config) };
}

/** Many active days with nothing logged. Not for a goal rated weekly or monthly: most of its days have nothing, rightly. */
function unloggedMany(row: SuggestionSignals): boolean {
  const u = row.unlogged;
  if (row.config?.style === "rating" && row.config.cadence !== "daily") return false;
  return !!u && u.days >= UNLOGGED_MIN_DAYS && u.missing / u.days >= UNLOGGED_SHARE;
}

/** The size of a target, to say whether a change raised or lowered it; null when the two can't be compared. */
export function targetSize(config: StyleConfig): number | null {
  const perWeek = { day: 7, week: 1, month: 12 / 52, quarter: 4 / 52 } as const;
  switch (config.style) {
    case "frequency":
      return config.times * perWeek[config.per];
    case "qualitative":
      return config.kind === "vague" ? config.sessionsPerWeek : config.sessionsPerWeek ?? config.sessions?.count ?? config.target.amount;
    case "rating":
      return config.target;
    default:
      return null;
  }
}

/** Which way a target moved, for "You raised it to …". */
export function retargetOf(before: StyleConfig, after: StyleConfig): { direction: "up" | "down" | "other"; target: string } | null {
  const target = describeConfig(after);
  if (target === describeConfig(before)) return null;
  const a = before.style === after.style ? targetSize(before) : null;
  const b = before.style === after.style ? targetSize(after) : null;
  return { direction: a === null || b === null || a === b ? "other" : b > a ? "up" : "down", target };
}

/** A goal row's signals, most telling first, at most `MAX_SIGNALS`. */
export function goalSuggestions(row: SuggestionRow): string[] {
  const out: string[] = [];
  const stopped = !!row.stoppedOn;
  const over = row.overflow !== null && row.overflow !== undefined && row.overflow > 100;
  const gap = gapOf(row.felt, row.tracked);
  const unlogged = unloggedMany(row);
  // Felt above tracked with many days unlogged: said together, in the gap's words.
  const feltAbove = gap !== null && gap <= -GAP_GENTLE;
  if (stopped) out.push(t("suggest.stopped", { date: shortDate(row.stoppedOn!) }));
  // With most days unlogged, the scores say little: that comes before anything they say.
  if (unlogged && !feltAbove) out.push(t("suggest.unlogged", { count: row.unlogged!.missing, days: row.unlogged!.days }));
  if (over) {
    const r = row.retarget;
    const after = !r ? "" : r.direction === "up" ? t("suggest.raised", { target: r.target }) : r.direction === "down" ? t("suggest.lowered", { target: r.target }) : t("suggest.changed", { target: r.target });
    out.push([t("suggest.over-target", { actual: Math.round(row.overflow!) }), after].filter(Boolean).join(" "));
  }
  if (gap !== null && Math.abs(gap) >= GAP_GENTLE) {
    const strong = Math.abs(gap) >= GAP_STRONG;
    if (gap < 0) {
      // Felt above tracked: unlogged days first, then a lower target or more consistency.
      let advice = "";
      if (unlogged) advice = t("suggest.unlogged", { count: row.unlogged!.missing, days: row.unlogged!.days });
      else if (!stopped) {
        const lower = lowerTarget(row.config);
        advice = strong ? t("suggest.lower-or-steady") : lower ? t("suggest.lower-to", lower) : t("suggest.steadier");
      }
      out.push([strong ? t("suggest.felt-well-above") : t("suggest.felt-above"), advice].filter(Boolean).join(" "));
    } else {
      // Tracked above felt: room to stretch, unless going over target already said so.
      const advice = over || stopped ? "" : strong ? t("suggest.raise") : t("suggest.stretch");
      out.push([strong ? t("suggest.felt-well-below") : t("suggest.felt-below"), advice].filter(Boolean).join(" "));
    }
  }
  const c = row.consistency;
  const v = row.volume;
  if (c !== null && c !== undefined && v !== null && v !== undefined && Math.abs(v - c) >= MIX_GAP) out.push(v > c ? t("suggest.bursts") : t("suggest.thin"));
  return out.slice(0, MAX_SIGNALS);
}

/** An area row's signal: only a gap, said without advice on targets (its goals carry that). */
export function areaSuggestions(row: Pick<SuggestionRow, "felt" | "tracked">): string[] {
  const gap = gapOf(row.felt, row.tracked);
  if (gap === null || Math.abs(gap) < GAP_GENTLE) return [];
  const strong = Math.abs(gap) >= GAP_STRONG;
  if (gap < 0) return [strong ? t("suggest.felt-well-above") : t("suggest.felt-above")];
  return [strong ? t("suggest.felt-well-below") : t("suggest.felt-below")];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1 Mar". */
const shortDate = (day: Day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
