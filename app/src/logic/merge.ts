/**
 * Merging two areas into one while setting up the first meeting (ADR-0018).
 * One of the two carries on under the combined name; the other is retired,
 * and its goals and tasks move across. Felt scores lock once entered
 * (ADR-0010), so the one that carries on is the one whose felt score is
 * kept: if only one has a score, that one; if both do, the user picks. Since
 * this is setup, no reason is asked for. Pure: no DOM.
 */
import type { Level } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/onboarding.txt");

export interface MergeSide {
  readonly id: string;
  readonly name: string;
  readonly level: Level;
  /** Its felt score so far, if it has one. */
  readonly felt: number | null;
}

export type MergePlan =
  /** Both have a felt score: say which to keep. */
  | { readonly needs: "felt-choice" }
  | { readonly needs: null; readonly keep: string; readonly retire: string; readonly name: string; readonly level: Level };

const RANK: Readonly<Record<Level, number>> = { Core: 3, Important: 2, Light: 1 };

/** "Health and Body". */
export const mergedName = (a: string, b: string) => t("categories.merged-name", { first: a.trim(), second: b.trim() });

/** The higher of two levels: a merged area matters as much as the more important part. */
export const higherLevel = (a: Level, b: Level): Level => (RANK[a] >= RANK[b] ? a : b);

export function planMerge(a: MergeSide, b: MergeSide, name: string, keepFeltOf?: string): MergePlan {
  let keep: MergeSide;
  if (a.felt !== null && b.felt !== null) {
    if (keepFeltOf !== a.id && keepFeltOf !== b.id) return { needs: "felt-choice" };
    keep = keepFeltOf === a.id ? a : b;
  } else {
    keep = b.felt !== null ? b : a;
  }
  const other = keep === a ? b : a;
  return { needs: null, keep: keep.id, retire: other.id, name: name.trim() || mergedName(a.name, b.name), level: higherLevel(a.level, b.level) };
}
