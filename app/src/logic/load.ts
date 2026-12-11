/**
 * The load check before the first stone (ADR-0018), framed as encouragement
 * to start small (ADR-0020): a plan that starts small and builds at each
 * quarterly meeting tends to last. It never blocks; "Keep them all" carries
 * on. An area with no goals is fine: it is watched for the quarter. Pure: no
 * DOM.
 *
 * Every number that decides when it suggests starting smaller is in `LOAD`,
 * to tune. The words are in `content/interface/onboarding.txt`.
 */
import type { Level } from "../data/types.ts";
import { copyFrom } from "./copy.ts";

const t = copyFrom("interface/onboarding.txt");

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
  /** At or above this weighted total, suggest starting smaller. 8 is eight Important goals: about two an area, where one is the suggestion. */
  aLot: 8,
  /** More goals than this in one area is more than a start needs there. */
  perArea: 3,
  /** More goals than this in a Light area is more than Light. */
  light: 1,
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
  /** Whether to suggest starting with fewer, and offer the trimming. */
  readonly heavy: boolean;
  /** The one-sentence summary, or two. */
  readonly headline: string;
  /** Particular areas worth a look, one sentence each. */
  readonly notes: readonly string[];
}

const goalCount = (count: number) => (count === 1 ? t("common.goals-one", { count }) : t("common.goals-many", { count }));
const taskCount = (count: number) => (count === 1 ? t("load.tasks-one", { count }) : t("load.tasks-many", { count }));
/** "1 area", "3 areas". */
export const areaCount = (count: number) => (count === 1 ? t("common.areas-one", { count }) : t("common.areas-many", { count }));

/** "4 goals and 1 one-off task across 3 areas". */
export function goalsAcross(goals: number, tasks: number, areas: number): string {
  const fill = { goals: goalCount(goals), tasks: taskCount(tasks), areas: areaCount(areas) };
  return tasks > 0 ? t("load.set-with-tasks", fill) : t("load.set", fill);
}

export function loadCheck(areas: readonly AreaLoad[], weights: LoadWeights = LOAD): LoadCheck {
  const goals = areas.reduce((n, a) => n + a.goals, 0);
  const tasks = areas.reduce((n, a) => n + a.tasks, 0);
  const load = areas.reduce((n, a) => n + weights.levelWeight[a.level] * (a.goals + weights.taskWeight * a.tasks), 0);
  const notes = areas.flatMap((a) => {
    if (a.goals > weights.perArea) return [t("load.note-full", { area: a.name, count: a.goals })];
    if (a.level === "Light" && a.goals > weights.light) return [t("load.note-light", { area: a.name, count: a.goals })];
    return [];
  });
  const heavy = load >= weights.aLot || notes.length > 0;
  const watched = areas.filter((a) => a.goals + a.tasks === 0).length;
  const set = goalsAcross(goals, tasks, areas.length);
  const who = watched === areas.length ? t("load.watched-every") : watched === 1 ? t("load.watched-one") : t("load.watched-many", { count: watched });
  const watching = watched === 0 ? "" : ` ${t("load.watched", { who })}`;
  const later = t("load.later");
  const headline =
    goals + tasks === 0
      ? t("load.headline-none", { areas: areaCount(areas.length) })
      : load >= weights.aLot
        ? `${t("load.headline-a-lot", { set })} ${later}`
        : notes.length > 0
          ? `${t("load.headline-fuller", { set })} ${later}`
          : `${t("load.headline-good", { set })}${watching} ${later}`;
  return { goals, tasks, areas: areas.length, load, heavy, headline, notes };
}
