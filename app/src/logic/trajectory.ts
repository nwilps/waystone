/**
 * The trajectory by area, and stepping stones in two stages (ADR-0025): the
 * vision and each mark have one whole-life line and an optional line per
 * area; stepping stones are set from five to ten years, then from now to
 * five, three a stage at most. Pure: no DOM.
 */
import type { Level, StoneStage, TrajectoryItem, TrajectoryKind } from "../data/types.ts";
import { latest } from "./versions.ts";

export type Mark = Exclude<TrajectoryKind, "stepping-stone">;

/** A stage holds this many live stepping stones at most; fewer is fine. The database holds to it too. */
export const STONES_PER_STAGE = 3;

const areaOf = (item: TrajectoryItem) => item.categoryId ?? null;

/** The current words of a vision or mark: the whole-life line, or an area's. Empty if none. */
export function markText(items: readonly TrajectoryItem[], kind: Mark, categoryId: string | null = null): string {
  const item = items.find((i) => i.kind === kind && areaOf(i) === categoryId);
  const v = item ? latest(item) : undefined;
  return v && !v.retired ? v.text : "";
}

/** The live stepping stones of a stage, in order along the path: nearest to now first. */
export function stonesOf(items: readonly TrajectoryItem[], stage: StoneStage): TrajectoryItem[] {
  return items
    .filter((i) => i.kind === "stepping-stone" && (i.stage ?? "near") === stage && latest(i) && !latest(i)!.retired)
    .sort((a, b) => latest(a)!.position - latest(b)!.position);
}

/** The stepping stone nearest to now: the first of the near stage, or of the far one if that is empty. */
export function nearestStone(items: readonly TrajectoryItem[]): string | null {
  const stone = stonesOf(items, "near")[0] ?? stonesOf(items, "far")[0];
  return stone ? latest(stone)!.text : null;
}

/**
 * How an area's line is offered under the whole-life one: a Core area's
 * field shows, an Important one's shows with a lighter prompt, and a Light
 * one's is folded until asked for. None is required.
 */
export function areaLineShown(level: Level): "open" | "lighter" | "folded" {
  return level === "Core" ? "open" : level === "Important" ? "lighter" : "folded";
}

/** The mark each step works back from (ADR-0012). */
export const ABOVE: Readonly<Partial<Record<Mark, Mark>>> = { "ten-year": "vision", "five-year": "ten-year" };

/** The two marks a stage of stepping stones lies between: from the nearer, to the further. */
export const STAGE_ENDS: Readonly<Record<StoneStage, { readonly from: Mark | null; readonly to: Mark }>> = {
  near: { from: null, to: "five-year" },
  far: { from: "five-year", to: "ten-year" },
};
