/**
 * The reveal (ADR-0010): Waystone as dungeon master. Once the felt scores are
 * locked, the tracked scores appear beside them one beat at a time: overall
 * first, then each area, then each goal, with the gaps called out, and the
 * biggest surprise last.
 *
 * The staging is tentative until it is seen built (ADR-0012), so all of it is
 * the one `REVEAL` object below: change a pause or an order here and nothing
 * else. Pure: the screen plays the beats; this only decides them.
 */
import { copyFrom } from "./copy.ts";
import { isWatched, type TrackedScores } from "./period-scores.ts";

const t = copyFrom("interface/meetings.txt");

export const REVEAL = {
  /** Milliseconds of quiet before each kind of beat. */
  pause: { overall: 1800, area: 1400, goal: 700, summary: 1600 },
  /** "as-listed", or "largest-gap-last" to keep the biggest surprise for the end of its row. */
  areaOrder: "largest-gap-last" as "as-listed" | "largest-gap-last",
  /** Goals within an area follow the same rule. */
  goalOrder: "as-listed" as "as-listed" | "largest-gap-last",
  /** Within this many points, felt and tracked agree. */
  closeGap: 10,
  /** Show every goal, or stop at the areas. */
  goals: true,
  /** End on the single biggest gap, if there is one worth calling out. */
  summary: true,
} as const;

export type RevealConfig = {
  readonly pause: { readonly overall: number; readonly area: number; readonly goal: number; readonly summary: number };
  readonly areaOrder: "as-listed" | "largest-gap-last";
  readonly goalOrder: "as-listed" | "largest-gap-last";
  readonly closeGap: number;
  readonly goals: boolean;
  readonly summary: boolean;
};

export interface Beat {
  readonly kind: "overall" | "area" | "goal" | "summary";
  /** The area or goal; none for overall and the summary. */
  readonly id: string | null;
  readonly name: string;
  /** The area a goal belongs to. */
  readonly area?: string;
  readonly felt: number | null;
  /** Rounded, 0–100. */
  readonly tracked: number | null;
  /** Tracked minus felt, when both are known. */
  readonly gap: number | null;
  /** The gap in words. */
  readonly words: string;
  /** A goal over 100 (ADR-0007): its real percentage, rounded. */
  readonly overflow: number | null;
  /** Quiet before this beat, in milliseconds. */
  readonly pause: number;
}

export interface FeltLookup {
  readonly overall: number | null;
  readonly area: (id: string) => number | null;
  readonly goal: (id: string) => number | null;
}

const round = (n: number | null) => (n === null ? null : Math.round(n));

/** An area with no goals, in place of its gap (ADR-0020). */
export const watchedWords = () => t("reveal.watched");
/** The overall line when every area was only watched. */
export const allWatchedWords = () => t("reveal.all-watched");
/** The same two, as the words stood when this module loaded. */
export const WATCHED_WORDS = watchedWords();
export const ALL_WATCHED_WORDS = allWatchedWords();

/** "Close to how it felt.", "12 points better than it felt.", "12 points below how it felt." */
export function gapWords(felt: number | null, tracked: number | null, closeGap: number = REVEAL.closeGap): string {
  if (tracked === null) return t("reveal.nothing-logged");
  if (felt === null) return t("reveal.no-felt");
  const gap = tracked - felt;
  if (Math.abs(gap) < closeGap) return t("reveal.close");
  const points = Math.abs(gap) === 1 ? t("reveal.point", { count: Math.abs(gap) }) : t("reveal.points", { count: Math.abs(gap) });
  return gap > 0 ? t("reveal.better", { points }) : t("reveal.below", { points });
}

function beat(kind: Beat["kind"], id: string | null, name: string, felt: number | null, trackedRaw: number | null, config: RevealConfig, extra: Partial<Beat> = {}): Beat {
  const tracked = round(trackedRaw);
  return {
    kind,
    id,
    name,
    felt,
    tracked,
    gap: felt === null || tracked === null ? null : tracked - felt,
    words: gapWords(felt, tracked, config.closeGap),
    overflow: null,
    pause: kind === "summary" ? config.pause.summary : config.pause[kind],
    ...extra,
  };
}

function ordered<T extends { gap: number | null }>(items: readonly T[], order: RevealConfig["areaOrder"]): T[] {
  if (order === "as-listed") return [...items];
  // Stable: smaller gaps first, unknown gaps first of all, the largest last.
  return [...items].sort((a, b) => (a.gap === null ? -1 : Math.abs(a.gap)) - (b.gap === null ? -1 : Math.abs(b.gap)));
}

/** The beats of the reveal, in order. */
export function revealBeats(scores: TrackedScores, felt: FeltLookup, config: RevealConfig = REVEAL): Beat[] {
  const areas = scores.areas.map((a) => ({ source: a, ...beat("area", a.id, a.name, felt.area(a.id), a.tracked, config, isWatched(a) ? { words: watchedWords() } : {}) }));
  const allWatched = scores.areas.length > 0 && scores.areas.every(isWatched);
  const beats: Beat[] = [beat("overall", null, t("reveal.overall"), felt.overall, scores.overall, config, allWatched ? { words: allWatchedWords() } : {})];
  const areaOrder = ordered(areas, config.areaOrder);
  beats.push(...areaOrder.map(({ source: _, ...b }) => b));
  if (config.goals) {
    for (const { source: area } of areaOrder) {
      const goals = area.goals.map((g) => {
        const overflow = g.actual !== null && g.actual > 100 ? Math.round(g.actual) : null;
        return beat("goal", g.id, g.name, felt.goal(g.id), g.tracked, config, { area: area.name, overflow });
      });
      beats.push(...ordered(goals, config.goalOrder));
    }
  }
  if (config.summary) {
    const biggest = beats
      .filter((b) => b.gap !== null && Math.abs(b.gap) >= config.closeGap)
      .reduce<Beat | null>((best, b) => (best === null || Math.abs(b.gap!) > Math.abs(best.gap!) ? b : best), null);
    if (biggest) {
      beats.push({
        ...biggest,
        kind: "summary",
        pause: config.pause.summary,
        words: t("reveal.biggest", { name: biggest.name, gap: `${biggest.words.charAt(0).toLowerCase()}${biggest.words.slice(1)}` }),
        overflow: null,
      });
    }
  }
  return beats;
}

/** "Over the top: 130. It counts as 100 in the scores." */
export function overflowWords(overflow: number): string {
  return t("reveal.overflow", { overflow });
}
