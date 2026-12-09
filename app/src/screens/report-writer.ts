/**
 * Gathers what a finished meeting's report needs (ADR-0013), builds it with
 * the pure `buildReport`, and hands it to the shell, which keeps Waystone's
 * copy and writes the file (ADR-0002).
 */
import type { Day } from "../../../src/scoring/days.ts";
import type { Client } from "../data/client.ts";
import type { Category, Goal, Meeting, ReportWrite, Task } from "../data/types.ts";
import { ageOn } from "../logic/ages.ts";
import { currentTask } from "../logic/check-in.ts";
import { meetingMinutes, quarterLabel, scoredUpTo, slotOf } from "../logic/meetings.ts";
import { onboardingYears } from "../logic/onboarding.ts";
import { trackedScores, untracked, type TrackedScores } from "../logic/period-scores.ts";
import { buildReport, describeChanges, reportFileName, type ReportInput } from "../logic/report.ts";
import { describeConfig } from "../logic/styles.ts";
import { localDay } from "../logic/today.ts";
import { activeItems, latest } from "../logic/versions.ts";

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

/**
 * A later meeting's tracked scores, as of `day` (ADR-0010): its period up to
 * the meeting, with the focus the period had.
 */
export async function trackedAt(
  client: Client,
  meeting: Meeting,
  day: Day,
  data: { readonly categories: readonly Category[]; readonly goals: readonly Goal[]; readonly tasks: readonly Task[] },
): Promise<TrackedScores> {
  const slot = slotOf(meeting)!;
  const span = scoredUpTo(slot, day);
  if (!span) return untracked(data.categories, data.goals, slot.scored);
  const checkIns = await client.listCheckIns(span.start, span.end);
  const reviewFocus = slot.kind === "quarterly" ? await client.getFocus(slot.reviewQuarters[0]!) : null;
  return trackedScores({ span, ...data, checkIns, quarters: slot.reviewQuarters, focusCategoryId: reviewFocus?.categoryId ?? null });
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
  const date = localDay(new Date(meeting.finishedAt ?? Date.now()));
  const until = meeting.finishedAt ?? new Date().toISOString();
  const focus = await client.getFocus(frame.planQuarter);

  // Scores: felt beside tracked, or felt only at the first meeting.
  const feltOf = (scope: string, id: string | null) =>
    felt.find((f) => f.scope === scope && (scope === "overall" || f.categoryId === id || f.goalId === id)) ?? null;
  let scores: ReportInput["scores"];
  if (frame.first) {
    const rated = categories.filter((c) => felt.some((f) => f.categoryId === c.id));
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: null },
      areas: rated.map((c) => ({ name: latest(c)!.name, felt: feltOf("category", c.id)?.score ?? null, tracked: null, note: feltOf("category", c.id)?.note ?? null, goals: [] })),
    };
  } else {
    const tracked = await trackedAt(client, meeting, date, { categories, goals, tasks });
    scores = {
      overall: { felt: feltOf("overall", null)?.score ?? null, tracked: tracked.overall },
      areas: tracked.areas.map((a) => ({
        name: a.name,
        felt: feltOf("category", a.id)?.score ?? null,
        tracked: a.tracked,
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
  const planTasks = tasks.filter((t) => {
    const v = currentTask(t);
    return v.status === "open" && v.quarter === frame.planQuarter;
  });
  const areas = activeItems(categories, frame.planStart).map(({ item, version }) => ({
    name: version.name,
    level: focus?.categoryId === item.id ? `${version.level}, the focus` : version.level,
    goals: planGoals
      .filter((g) => g.version.categoryId === item.id)
      .map((g) => ({ name: g.version.name, target: describeConfig(g.version.config), priority: g.version.priority, elevated: g.version.elevated })),
    tasks: planTasks
      .filter((t) => currentTask(t).categoryId === item.id)
      .map((t) => {
        const v = currentTask(t);
        const carried = t.versions.some((x) => x.meetingId === meeting.id) && t.plannedAt !== meeting.id;
        return { title: v.title, dueOn: v.dueOn, carried, addedOn: !carried && t.plannedAt === null ? t.addedOn : null };
      }),
  }));
  const text = (kind: "vision" | "ten-year" | "five-year") => {
    const item = trajectory.find((i) => i.kind === kind);
    const v = item ? latest(item) : undefined;
    return v && !v.retired ? v.text : null;
  };
  const stones = trajectory
    .filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired)
    .sort((a, b) => latest(a)!.position - latest(b)!.position)
    .map((i) => latest(i)!.text);

  const input: ReportInput = {
    kind: meeting.kind,
    first: frame.first,
    label: frame.label,
    date,
    age: profile.birthday ? ageOn(profile.birthday, date) : null,
    minutes:
      frame.first
        ? meetingMinutes(state.steps, "reveal", { dayOneEnd: "send-off", dayTwoStart: "day-two" })
        : meeting.kind === "yearly"
          ? meetingMinutes(state.steps, "close", { dayOneEnd: "send-off", dayTwoStart: "day-two" })
          : meetingMinutes(state.steps, "close"),
    scores,
    answers: answers.map((a) => ({ prompt: a.prompt, answer: a.answer })),
    memories: memories.map((m) => m.text),
    changes,
    plan: {
      label: frame.planLabel,
      focus: focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name ?? null : null,
      areas,
      trajectory: { vision: text("vision"), tenYear: text("ten-year"), fiveYear: text("five-year"), stones },
    },
  };
  return { fileName: reportFileName(input), markdown: buildReport(input) };
}

/** Builds a finished meeting's report, keeps Waystone's copy and writes the file. */
export async function writeMeetingReport(client: Client, meeting: Meeting): Promise<ReportWrite> {
  const { fileName, markdown } = await reportFor(client, meeting);
  return client.saveReport(meeting.id, fileName, markdown);
}
