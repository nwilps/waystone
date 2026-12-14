/**
 * The trajectory, and stepping stones in two stages (ADR-0025): the vision
 * and each mark are one piece of writing (since 2026-12-14; before then, a
 * whole-life line and an optional line per area, still read); stepping stones are set from five to ten years, then from now to
 * five, three a stage at most. Pure: no DOM.
 */
import type { StoneStage, TrajectoryItem, TrajectoryKind } from "../data/types.ts";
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
 * A vision or mark as the one field shows it (Noah, 2026-12-14): the
 * whole-life words (`whole`, a draft if one is kept), then a line for each
 * area that had its own before then, worded by `line`, so nothing written is
 * lost. `folded` is those areas' lines: set aside once the field's words
 * are changed, the field then holding all of it. Only `areas` are read, in
 * their order; a retired area's line stays as it was.
 */
export function wholeMark(
  items: readonly TrajectoryItem[],
  kind: Mark,
  areas: readonly { readonly id: string; readonly name: string }[],
  line: (area: string, text: string) => string,
  whole: string = markText(items, kind),
): { text: string; folded: TrajectoryItem[] } {
  const own = areas.flatMap((area) => {
    const item = items.find((i) => i.kind === kind && areaOf(i) === area.id);
    const text = markText(items, kind, area.id);
    return item && text ? [{ item, words: line(area.name, text) }] : [];
  });
  return { text: [whole.trim(), ...own.map((o) => o.words)].filter(Boolean).join("\n"), folded: own.map((o) => o.item) };
}

/** The mark each step works back from (ADR-0012). */
export const ABOVE: Readonly<Partial<Record<Mark, Mark>>> = { "ten-year": "vision", "five-year": "ten-year" };

/** The two marks a stage of stepping stones lies between: from the nearer, to the further. */
export const STAGE_ENDS: Readonly<Record<StoneStage, { readonly from: Mark | null; readonly to: Mark }>> = {
  near: { from: null, to: "five-year" },
  far: { from: "five-year", to: "ten-year" },
};
