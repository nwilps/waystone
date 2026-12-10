/**
 * The load check before the first stone (ADR-0018), framed as encouragement
 * to start small (ADR-0020): a plan that starts small and builds at each
 * quarterly meeting tends to last. It never blocks; "Keep them all" carries
 * on. An area with no goals is fine: it is watched for the quarter. Pure: no
 * DOM.
 *
 * Every number that decides when it suggests starting smaller is in `LOAD`,
 * to tune.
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

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const LATER = "You can add more at each quarterly meeting.";

export function loadCheck(areas: readonly AreaLoad[], weights: LoadWeights = LOAD): LoadCheck {
  const goals = areas.reduce((n, a) => n + a.goals, 0);
  const tasks = areas.reduce((n, a) => n + a.tasks, 0);
  const load = areas.reduce((n, a) => n + weights.levelWeight[a.level] * (a.goals + weights.taskWeight * a.tasks), 0);
  const notes = areas.flatMap((a) => {
    if (a.goals > weights.perArea) return [`${a.name} has ${a.goals} goals. One or two is plenty to start there; the rest can wait for a quarterly.`];
    if (a.level === "Light" && a.goals > weights.light) return [`${a.name} is Light and has ${a.goals} goals. One is plenty for a Light area to start.`];
    return [];
  });
  const heavy = load >= weights.aLot || notes.length > 0;
  const watched = areas.filter((a) => a.goals + a.tasks === 0).length;
  const set = `${plural(goals, "goal")}${tasks > 0 ? ` and ${plural(tasks, "one-off task")}` : ""} across ${plural(areas.length, "area")}`;
  const watching = watched === 0 ? "" : ` ${watched === areas.length ? "Every area" : watched === 1 ? "One area" : `${watched} areas`} will simply be watched this quarter, and that's fine.`;
  const headline =
    goals + tasks === 0
      ? `No goals yet, across ${plural(areas.length, "area")}. That's a real start: watch how this quarter goes, and add goals at the next quarterly meeting.`
      : load >= weights.aLot
        ? `You've set ${set}. That's a lot to start with. Plans that start small tend to last: you could keep the few that matter most now. ${LATER}`
        : notes.length > 0
          ? `You've set ${set}. A good start, with one area fuller than it needs to be. ${LATER}`
          : `You've set ${set}. That's a good size to start with: let it build over time.${watching} ${LATER}`;
  return { goals, tasks, areas: areas.length, load, heavy, headline, notes };
}
