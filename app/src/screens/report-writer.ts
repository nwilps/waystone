/**
 * Gathers what a finished meeting's report needs (ADR-0013), builds it with
 * the pure `buildReport`, and hands it to the shell, which keeps Waystone's
 * copy and writes the file (ADR-0002).
 */
import { addDays, type Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, FeltScore, Goal, Meeting, ReportWrite, StepReached, Task } from "../data/types.ts";
import { ageOn } from "../logic/ages.ts";
import { currentTask } from "../logic/check-in.ts";
import { copyFrom } from "../logic/copy.ts";
import { quarterLabel, scoredUpTo, slotOf } from "../logic/meetings.ts";
import { activeMinutes } from "../logic/time.ts";
import { FIELD_ORDER } from "./questions.ts";
import { markText, stonesOf } from "../logic/trajectory.ts";
import { onboardingYears } from "../logic/onboarding.ts";
import { withTasksAreaIfUsed } from "../logic/tasks-area.ts";
import { asOf, isWatched, loggedBy, revealedAt, trackedScores, untracked, type TrackedScores } from "../logic/period-scores.ts";
import { buildReportParts, describeChanges, reportFileName, type ReportInput } from "../logic/report.ts";
import { retargetOf } from "../logic/report-suggestions.ts";
import type { RecordInput } from "../logic/full-record.ts";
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

/** "2027-03-27 09:58", in local time. */
function localMinute(at: string): string {
  const d = new Date(at);
  return `${localDay(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * A meeting's report: its file name, the whole Markdown the file holds, and
 * `preview`, everything above the full record, for the meeting's last slide
 * (ADR-0032). `felt` stands in for the kept felt scores while they are still
 * drafts (the onboarding's, before its stone is laid: ADR-0023).
 */
export async function reportFor(client: Client, meeting: Meeting, options: { felt?: readonly FeltScore[] } = {}): Promise<{ fileName: string; markdown: string; preview: string }> {
  const [all, state, profile, keptFelt, answers, memories, categories, goals, signals, tasks, trajectory, spots, draws] = await Promise.all([
    client.listMeetings(),
    client.getMeeting(meeting.id),
    client.getProfile(),
    client.listFeltScores(meeting.id),
    client.listAnswers(meeting.id),
    client.listMemories(meeting.id),
    client.listAllCategories(),
    client.listGoals(),
    client.listSignals(),
    client.listTasks(),
    client.listTrajectory(),
    client.listMemorySpots(meeting.id),
    client.listQuestionDraws(meeting.kind),
  ]);
  const felt = options.felt ?? keptFelt;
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
  let tracked: Awaited<ReturnType<typeof trackedAt>> | null = null;
  if (frame.first) {
    // An area merged away or removed after its felt score isn't part of the plan.
    const rated = categories.filter((c) => felt.some((f) => f.categoryId === c.id) && !latest(c)?.retired);
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: null },
      areas: rated.map((c) => ({ name: latest(c)!.name, felt: feltOf("category", c.id)?.score ?? null, tracked: null, note: feltOf("category", c.id)?.note ?? null, goals: [] })),
    };
  } else {
    const scored = await trackedAt(client, meeting, state.steps, { categories, goals, tasks });
    tracked = scored;
    const slot = slotOf(meeting)!;
    const periodEnd = scoredUpTo(slot, date)?.end ?? meeting.periodEnd;
    const signalsOf = (id: string) => {
      const goal = goals.find((g) => g.id === id);
      if (!goal) return {};
      const versions = [...goal.versions].sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1));
      const last = versions.at(-1)!;
      const stoppedOn = last.retired && last.effectiveOn >= meeting.periodStart && last.effectiveOn <= periodEnd ? last.effectiveOn : null;
      // A new target set in this meeting, against the one the period had.
      const before = versions.filter((v) => v.recordedAt < meeting.startedAt && !v.retired).at(-1);
      const after = versions.filter((v) => v.recordedAt >= meeting.startedAt && !v.retired).at(-1);
      return { stoppedOn, config: before?.config ?? last.config, retarget: before && after ? retargetOf(before.config, after.config) : null };
    };
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: scored.overall },
      areas: scored.areas.map((a) => ({
        name: a.name,
        felt: feltOf("category", a.id)?.score ?? null,
        tracked: a.tracked,
        watched: isWatched(a),
        note: feltOf("category", a.id)?.note ?? null,
        goals: a.goals.map((g) => ({
          name: g.name,
          felt: feltOf("goal", g.id)?.score ?? null,
          tracked: g.tracked,
          overflow: g.actual !== null && g.actual > 100 ? Math.round(g.actual) : null,
          consistency: g.consistency ?? null,
          volume: g.volume ?? null,
          unlogged: g.activeDays ? { missing: g.missingDays ?? 0, days: g.activeDays } : null,
          ...signalsOf(g.id),
        })),
      })),
    };
  }

  // Changes since the last meeting ended.
  const since = all
    .filter((m) => m.id !== meeting.id && m.finishedAt !== null && m.finishedAt < until)
    .map((m) => m.finishedAt!)
    .sort()
    .at(-1);
  const changes = frame.first || !since ? [] : describeChanges({ categories, goals, signals, tasks, trajectory }, since, until, meeting.startedAt);

  // The plan: the areas, goals and tasks in effect when the next period starts.
  const planGoals = activeItems(goals, frame.planStart);
  // A 1–10 goal with a starting rating says how far it has come (ADR-0028).
  const lately = planGoals.some((g) => g.version.config.style === "rating") ? await client.listCheckIns(addDays(date, -RATING_TARGET.latelyDays), date) : [];
  const planTasks = tasks.filter((t) => {
    const v = currentTask(t);
    return v.status === "open" && v.quarter === frame.planQuarter;
  });
  // The Tasks area only with a generic task in the plan (ADR-0038).
  const areas = activeItems(withTasksAreaIfUsed(categories, planTasks), frame.planStart).map(({ item, version }) => ({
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
  // The whole-life trajectory only: area marks are no longer part of the design (ADR-0032).
  const text = (kind: "vision" | "ten-year" | "five-year") => markText(trajectory, kind) || null;
  const stones = stonesOf(trajectory, "near").filter((i) => !i.categoryId).map((i) => latest(i)!.text);
  const farStones = stonesOf(trajectory, "far").filter((i) => !i.categoryId).map((i) => latest(i)!.text);

  // The full record (ADR-0032): everything as it stood at the meeting's end, and the days logged by then.
  const finishedAt = meeting.finishedAt ?? new Date().toISOString();
  const logSpan = frame.first ? null : scoredUpTo(slotOf(meeting)!, date);
  const [logged, ratings] = logSpan ? await Promise.all([client.listCheckIns(logSpan.start, logSpan.end), client.listSignalRatings(logSpan.start, logSpan.end)]) : [[], []];
  const drawn = draws.filter((d) => d.meetingId === meeting.id).sort((a, b) => a.position - b.position).map((d) => d.bucket);
  const record: RecordInput = {
    profile,
    meeting: {
      kind: meeting.kind,
      label: frame.label,
      periodStart: meeting.periodStart,
      periodEnd: logSpan?.end ?? meeting.periodEnd,
      started: localMinute(meeting.startedAt),
      finished: localMinute(finishedAt),
    },
    categories: asOf(withTasksAreaIfUsed(categories, asOf(tasks, until)), until),
    goals: asOf(goals, until),
    signals: asOf(signals, until),
    tasks: asOf(tasks, until),
    trajectory: asOf(trajectory, until),
    focus: focus ? { quarter: frame.planQuarter, categoryId: focus.categoryId } : null,
    felt,
    tracked,
    questions: [...new Set(drawn.length > 0 ? drawn : answers.map((a) => a.bucket))],
    nudges: [...spots].sort((a, b) => a.position - b.position).map((s) => ({ nudge: s.nudge, position: s.position })),
    log: logSpan ? { span: logSpan, checkIns: loggedBy(logged, finishedAt), ratings: ratings.filter((r) => r.loggedAt <= finishedAt) } : null,
  };

  const input: ReportInput = {
    kind: meeting.kind,
    first: frame.first,
    label: frame.label,
    date,
    age: profile.birthday ? ageOn(profile.birthday, date) : null,
    // Active time (ADR-0026). The review ends the onboarding (ADR-0018); before it, the reveal did.
    minutes: frame.first ? activeMinutes(state.steps, "review") ?? activeMinutes(state.steps, "reveal") : activeMinutes(state.steps, "close"),
    scores,
    trajectory: { vision: text("vision"), tenYear: text("ten-year"), fiveYear: text("five-year"), stones, farStones },
    // Each follow-up beside its question, in the order the content asks them.
    answers: inFieldOrder(answers).map((a) => ({ prompt: a.prompt, answer: a.answer })),
    // Each with its stored year, so a report written later says the same.
    memories: memories.map((m) => ({ text: m.text, year: m.year })),
    changes,
    plan: {
      label: frame.planLabel,
      focus: focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name ?? null : null,
      areas,
    },
    record,
  };
  const { body, record: full } = buildReportParts(input);
  return { fileName: reportFileName(input), markdown: body + full, preview: body };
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
