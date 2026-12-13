/**
 * Gathers what a finished meeting's report needs (ADR-0013), builds it with
 * the pure `buildReport`, and hands it to the shell, which keeps Waystone's
 * copy and writes the file (ADR-0002).
 */
import { addDays, type Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, Goal, Meeting, ReportWrite, StepReached, Task } from "../data/types.ts";
import { ageOn } from "../logic/ages.ts";
import { currentTask } from "../logic/check-in.ts";
import { copyFrom } from "../logic/copy.ts";
import { quarterLabel, scoredUpTo, slotOf } from "../logic/meetings.ts";
import { activeMinutes } from "../logic/time.ts";
import { FIELD_ORDER } from "./questions.ts";
import { markText, stonesOf, type Mark } from "../logic/trajectory.ts";
import { onboardingYears } from "../logic/onboarding.ts";
import { asOf, isWatched, loggedBy, revealedAt, trackedScores, untracked, type TrackedScores } from "../logic/period-scores.ts";
import { buildReport, describeChanges, reportFileName, type ReportInput } from "../logic/report.ts";
import { RATING_TARGET, growthWords, recentRatings } from "../logic/rating-goals.ts";
import { describeConfig } from "../logic/styles.ts";
import { currentDay, localDay } from "../logic/today.ts";
import { activeItems, latest } from "../logic/versions.ts";

const t = copyFrom("interface/shared.txt");

/** What a meeting reviews and plans, whether the onboarding or a later meeting. */
interface Frame {
  readonly first: boolean;
  readonly label: string;
  readonly planLabel: string;
  readonly planStart: Day;
  readonly planQuarter: string;
}

function frameOf(meeting: Meeting, all: readonly Meeting[]): Frame {
  const first = all.find((m) => m.kind === "yearly")?.id === meeting.id;
  if (first) {
    const years = onboardingYears(localDay(new Date(meeting.startedAt)));
    return { first, label: years.reviewLabel, planLabel: String(years.planYear), planStart: years.planStart, planQuarter: years.firstQuarter };
  }
  const slot = slotOf(meeting)!;
  return {
    first,
    label: slot.label,
    planLabel: slot.kind === "yearly" ? String(Number(slot.label) + 1) : quarterLabel(slot.planQuarter),
    planStart: slot.planStart,
    planQuarter: slot.planQuarter,
  };
}

type Plan = { readonly categories: readonly Category[]; readonly goals: readonly Goal[]; readonly tasks: readonly Task[] };

/**
 * A later meeting's tracked scores (ADR-0010): its period up to the meeting,
 * with the focus the period had. They are taken once, at the moment the
 * reveal was first shown, from the data as it stood then (`revealedAt`), so
 * the reveal and the report always show the same numbers. Before the reveal,
 * they are taken now.
 */
export async function trackedAt(client: Client, meeting: Meeting, steps: readonly StepReached[], data: Plan): Promise<TrackedScores> {
  const slot = slotOf(meeting)!;
  const at = revealedAt(steps);
  const day = at ? localDay(new Date(at)) : currentDay();
  const plan = at ? { categories: asOf(data.categories, at), goals: asOf(data.goals, at), tasks: asOf(data.tasks, at) } : data;
  const span = scoredUpTo(slot, day);
  if (!span) return untracked(plan.categories, plan.goals, slot.scored);
  const all = await client.listCheckIns(span.start, span.end);
  const checkIns = at ? loggedBy(all, at) : all;
  const reviewFocus = slot.kind === "quarterly" ? await client.getFocus(slot.reviewQuarters[0]!) : null;
  return trackedScores({ span, ...plan, checkIns, quarters: slot.reviewQuarters, focusCategoryId: reviewFocus?.categoryId ?? null });
}

/** Answers in the content's own order; any the content no longer asks keep their place after. */
function inFieldOrder<A extends { readonly prompt: string }>(answers: readonly A[]): A[] {
  const at = (a: A) => {
    const i = FIELD_ORDER.indexOf(a.prompt);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return answers.map((a, i) => ({ a, i })).sort((x, y) => at(x.a) - at(y.a) || x.i - y.i).map((x) => x.a);
}

export async function reportFor(client: Client, meeting: Meeting): Promise<{ fileName: string; markdown: string }> {
  const [all, state, profile, felt, answers, memories, categories, goals, signals, tasks, trajectory] = await Promise.all([
    client.listMeetings(),
    client.getMeeting(meeting.id),
    client.getProfile(),
    client.listFeltScores(meeting.id),
    client.listAnswers(meeting.id),
    client.listMemories(meeting.id),
    client.listCategories(),
    client.listGoals(),
    client.listSignals(),
    client.listTasks(),
    client.listTrajectory(),
  ]);
  const frame = frameOf(meeting, all);
  const date = meeting.finishedAt ? localDay(new Date(meeting.finishedAt)) : currentDay();
  // The report is built just before the meeting is marked finished: until
  // then, everything recorded so far belongs to it.
  const until = meeting.finishedAt ?? "9999-12-31T23:59:59.999Z";
  const focus = await client.getFocus(frame.planQuarter);

  // Scores: felt beside tracked, or felt only at the first meeting.
  const feltOf = (scope: string, id: string | null) =>
    felt.find((f) => f.scope === scope && (scope === "overall" || f.categoryId === id || f.goalId === id)) ?? null;
  let scores: ReportInput["scores"];
  if (frame.first) {
    // An area merged away or removed after its felt score isn't part of the plan.
    const rated = categories.filter((c) => felt.some((f) => f.categoryId === c.id) && !latest(c)?.retired);
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: null },
      areas: rated.map((c) => ({ name: latest(c)!.name, felt: feltOf("category", c.id)?.score ?? null, tracked: null, note: feltOf("category", c.id)?.note ?? null, goals: [] })),
    };
  } else {
    const tracked = await trackedAt(client, meeting, state.steps, { categories, goals, tasks });
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: tracked.overall },
      areas: tracked.areas.map((a) => ({
        name: a.name,
        felt: feltOf("category", a.id)?.score ?? null,
        tracked: a.tracked,
        watched: isWatched(a),
        note: feltOf("category", a.id)?.note ?? null,
        goals: a.goals.map((g) => ({ name: g.name, felt: feltOf("goal", g.id)?.score ?? null, tracked: g.tracked, overflow: g.actual !== null && g.actual > 100 ? Math.round(g.actual) : null })),
      })),
    };
  }

  // Changes since the last meeting ended.
  const since = all
    .filter((m) => m.id !== meeting.id && m.finishedAt !== null && m.finishedAt < until)
    .map((m) => m.finishedAt!)
    .sort()
    .at(-1);
  const changes = frame.first || !since ? [] : describeChanges({ categories, goals, signals, tasks, trajectory }, since, until);

  // The plan: the areas, goals and tasks in effect when the next period starts.
  const planGoals = activeItems(goals, frame.planStart);
  // A 1–10 goal with a starting rating says how far it has come (ADR-0028).
  const lately = planGoals.some((g) => g.version.config.style === "rating") ? await client.listCheckIns(addDays(date, -RATING_TARGET.latelyDays), date) : [];
  const planTasks = tasks.filter((t) => {
    const v = currentTask(t);
    return v.status === "open" && v.quarter === frame.planQuarter;
  });
  const areas = activeItems(categories, frame.planStart).map(({ item, version }) => ({
    name: version.name,
    level: focus?.categoryId === item.id ? t("report.focus-level", { level: version.level }) : version.level,
    goals: planGoals
      .filter((g) => g.version.categoryId === item.id)
      .map((g) => ({ name: g.version.name, target: describeConfig(g.version.config), priority: g.version.priority, elevated: g.version.elevated, growth: growthWords(g.version.config, recentRatings(lately, g.item.id, date)) })),
    tasks: planTasks
      .filter((t) => currentTask(t).categoryId === item.id)
      .map((t) => {
        const v = currentTask(t);
        const carried = t.versions.some((x) => x.meetingId === meeting.id) && t.plannedAt !== meeting.id;
        return { title: v.title, dueOn: v.dueOn, carried, addedOn: !carried && t.plannedAt === null ? t.addedOn : null };
      }),
  }));
  const text = (kind: Mark, categoryId: string | null = null) => markText(trajectory, kind, categoryId) || null;
  const stones = stonesOf(trajectory, "near").map((i) => latest(i)!.text);
  const farStones = stonesOf(trajectory, "far").map((i) => latest(i)!.text);
  const areaLines = activeItems(categories, frame.planStart)
    .map(({ item, version }) => ({ name: version.name, vision: text("vision", item.id), tenYear: text("ten-year", item.id), fiveYear: text("five-year", item.id) }))
    .filter((a) => a.vision || a.tenYear || a.fiveYear);

  const input: ReportInput = {
    kind: meeting.kind,
    first: frame.first,
    label: frame.label,
    date,
    age: profile.birthday ? ageOn(profile.birthday, date) : null,
    // Active time (ADR-0026). The review ends the onboarding (ADR-0018); before it, the reveal did.
    minutes: frame.first ? activeMinutes(state.steps, "review") ?? activeMinutes(state.steps, "reveal") : activeMinutes(state.steps, "close"),
    scores,
    // Each follow-up beside its question, in the order the content asks them.
    answers: inFieldOrder(answers).map((a) => ({ prompt: a.prompt, answer: a.answer })),
    // Each with its stored year, so a report written later says the same.
    memories: memories.map((m) => ({ text: m.text, year: m.year })),
    changes,
    plan: {
      label: frame.planLabel,
      focus: focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name ?? null : null,
      areas,
      trajectory: { vision: text("vision"), tenYear: text("ten-year"), fiveYear: text("five-year"), stones, farStones, areas: areaLines },
    },
  };
  return { fileName: reportFileName(input), markdown: buildReport(input) };
}

/**
 * Lays a meeting's stone: builds its report first, then marks the meeting
 * finished and keeps Waystone's copy in one step, then writes the file
 * (ADR-0002). If the report can't be built, the meeting stays open and the
 * button can be pressed again; if only the file can't be written, the copy
 * is kept and the returned write says why.
 */
export async function finishWithReport(client: Client, meeting: Meeting): Promise<{ meeting: Meeting; report: ReportWrite }> {
  const { fileName, markdown } = await reportFor(client, meeting);
  return client.finishMeetingWithReport(meeting.id, fileName, markdown);
}

/** Builds and keeps the report of a meeting that was finished without one, and writes the file. */
export async function writeMissingReport(client: Client, meeting: Meeting): Promise<ReportWrite> {
  const { fileName, markdown } = await reportFor(client, meeting);
  return client.saveReport(meeting.id, fileName, markdown);
}
