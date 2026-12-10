/**
 * The load check before the first stone (ADR-0018): a gentle word when the
 * plan looks like more than one quarter can hold alongside real life. It
 * never blocks; "Keep them all" carries on. Pure: no DOM.
 *
 * Every number that decides when it speaks up is in `LOAD`, to tune.
 */
import type { Level } from "../data/types.ts";

export interface LoadWeights {
  readonly levelWeight: Readonly<Record<Level, number>>;
  readonly taskWeight: number;
  readonly aLot: number;
  readonly perArea: number;
  readonly light: number;
}

export const LOAD: LoadWeights = {
  /** A goal weighs more in an area that matters more: it gets more attention. */
  levelWeight: { Core: 1.25, Important: 1, Light: 0.75 },
  /** A one-off task weighs less than a goal that runs all quarter. */
  taskWeight: 0.5,
  /** At or above this weighted total, the plan is a lot. 12 is a dozen Important goals. */
  aLot: 12,
  /** More goals than this in one area is a lot for that area. */
  perArea: 4,
  /** More goals than this in a Light area is more than Light. */
  light: 2,
};

export interface AreaLoad {
  readonly name: string;
  readonly level: Level;
  readonly goals: number;
  readonly tasks: number;
}

export interface LoadCheck {
  readonly goals: number;
  readonly tasks: number;
  readonly areas: number;
  /** The weighted total compared with `LOAD.aLot`. */
  readonly load: number;
  /** Whether to suggest trimming. */
  readonly heavy: boolean;
  /** The one-sentence summary. */
  readonly headline: string;
  /** Particular areas worth a look, one sentence each. */
  readonly notes: readonly string[];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function loadCheck(areas: readonly AreaLoad[], weights: LoadWeights = LOAD): LoadCheck {
  const goals = areas.reduce((n, a) => n + a.goals, 0);
  const tasks = areas.reduce((n, a) => n + a.tasks, 0);
  const load = areas.reduce((n, a) => n + weights.levelWeight[a.level] * (a.goals + weights.taskWeight * a.tasks), 0);
  const notes = areas.flatMap((a) => {
    if (a.goals > weights.perArea) return [`${a.name} has ${a.goals} goals. One area rarely holds more than ${weights.perArea} well.`];
    if (a.level === "Light" && a.goals > weights.light) return [`${a.name} is Light but has ${a.goals} goals. Light areas usually carry one or two.`];
    return [];
  });
  const heavy = load >= weights.aLot || notes.length > 0;
  const set = `${plural(goals, "goal")}${tasks > 0 ? ` and ${plural(tasks, "one-off task")}` : ""} across ${plural(areas.length, "area")}`;
  const headline =
    load >= weights.aLot
      ? `You've set ${set}. That's a lot for one quarter alongside real life. Want to trim any?`
      : notes.length > 0
        ? `You've set ${set}. Overall that's fair, but one area may be crowded. Want to trim any?`
        : `You've set ${set}. That looks like a quarter you can carry alongside real life.`;
  return { goals, tasks, areas: areas.length, load, heavy, headline, notes };
}
