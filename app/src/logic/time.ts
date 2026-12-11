/**
 * How long a meeting took, as active time (ADR-0026): the gaps between the
 * steps reached, each counted up to a cap, so a night away or a laptop left
 * open doesn't count. Derived from the steps already recorded; nothing new
 * is stored. Pure: no DOM.
 */
import type { StepReached } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/shared.txt");

/** A gap between two steps longer than this counts as this. Tunable. */
export const ACTIVE = { gapCapMinutes: 20 } as const;

/**
 * Active minutes from the first step reached to the first time `until` was
 * reached, or to the last step reached when no `until` is given. Null if
 * `until` hasn't been reached.
 */
export function activeMinutes(reached: readonly StepReached[], until?: string): number | null {
  const end = until === undefined ? reached.length - 1 : reached.findIndex((r) => r.step === until);
  if (end < 0) return null;
  let ms = 0;
  for (let i = 1; i <= end; i++) {
    const gap = Date.parse(reached[i]!.reachedAt) - Date.parse(reached[i - 1]!.reachedAt);
    if (gap > 0) ms += Math.min(gap, ACTIVE.gapCapMinutes * 60_000);
  }
  return Math.round(ms / 60_000);
}

/** "about 25 minutes", "about an hour", "about 2½ hours": rounded, as a person would say it. */
export function aboutDuration(minutes: number): string {
  if (minutes < 8) return t("time.few-minutes");
  if (minutes < 45) return t("time.minutes", { minutes: Math.round(minutes / 5) * 5 });
  if (minutes < 75) return t("time.an-hour");
  const halves = Math.round(minutes / 30);
  const hours = Math.floor(halves / 2);
  return t("time.hours", { hours: `${hours}${halves % 2 === 1 ? "½" : ""}` });
}
