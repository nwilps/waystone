import { resolveCheckIns } from "./check-ins.ts";
import { ROLLUP_CAP } from "./constants.ts";
import type { Day, Span } from "./days.ts";
import { stretches } from "./history.ts";
import { scoreFrequency } from "./styles/frequency.ts";
import { scoreNegativeFrequency } from "./styles/negative-frequency.ts";
import { scoreConcrete, scoreVague } from "./styles/qualitative.ts";
import { scoreRating } from "./styles/rating.ts";
import type { StretchContext, StyleScore } from "./styles/shared.ts";
import type { GoalInput, StyleConfig } from "./types.ts";

/**
 * Each style is self-contained (ADR-0005): adding one is a new case here and a
 * new file in `styles/`, and touches nothing else.
 */
export function scoreStyle(config: StyleConfig, context: StretchContext): StyleScore {
  switch (config.style) {
    case "frequency":
      return scoreFrequency(config, context);
    case "negative-frequency":
      return scoreNegativeFrequency(config, context);
    case "qualitative":
      return config.kind === "concrete" ? scoreConcrete(config, context) : scoreVague(config, context);
    case "rating":
      return scoreRating(config, context);
  }
}

export interface StretchScore extends StyleScore {
  readonly days: readonly Day[];
  readonly config: StyleConfig;
  /** Days with a check-in, which weigh the stretch against the others. */
  readonly knownDays: number;
}

export interface GoalScore {
  /** For rollups: never above 100, and as low as the negative floor. Null when nothing was known. */
  readonly score: number | null;
  /** The real percentage, overflow kept (ADR-0007). */
  readonly actual: number | null;
  readonly stretches: readonly StretchScore[];
  /** Days left out because nothing was logged, for the user to backfill. */
  readonly missingDays: readonly Day[];
}

/**
 * A goal's tracked score for a period (ADR-0005): measured against the goal as
 * it was on each day. Each stretch under one style and its settings is scored
 * on its own, and the stretches are averaged, weighted by their known days.
 */
export function scoreGoal(goal: GoalInput, period: Span): GoalScore {
  const values = resolveCheckIns(goal.checkIns);
  const scored: StretchScore[] = stretches(goal.versions, period).map(({ days, version }) => {
    const result = scoreStyle(version.config, { days, values, quarter: period });
    return { ...result, days, config: version.config, knownDays: days.length - result.missingDays.length };
  });

  let score = 0;
  let actual = 0;
  let weight = 0;
  for (const stretch of scored) {
    if (stretch.score === null || stretch.actual === null || stretch.knownDays === 0) continue;
    score += stretch.score * stretch.knownDays;
    actual += stretch.actual * stretch.knownDays;
    weight += stretch.knownDays;
  }
  return {
    score: weight === 0 ? null : Math.min(score / weight, ROLLUP_CAP),
    actual: weight === 0 ? null : actual / weight,
    stretches: scored,
    missingDays: scored.flatMap((s) => s.missingDays),
  };
}
