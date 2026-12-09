/**
 * The quarterly and yearly meetings, each on its own focused screen
 * (ADR-0010, ADR-0016).
 *
 * The questionnaire comes first, then the random questions drawn when the
 * meeting started, then felt scores (overall, each area, each goal), which
 * lock once entered. Only then does Waystone, as dungeon master, reveal the
 * tracked scores beside them (`logic/reveal.ts` holds the staging). Then
 * Memories, the open tasks carried forward or dropped (ADR-0011), changes
 * with their reasons (ADR-0005), and the next quarter's focus (ADR-0006).
 *
 * The yearly meeting runs over two days like the onboarding (ADR-0012): day
 * one looks back, day two looks forward and sharpens the trajectory, with the
 * onboarding's own steps.
 *
 * Everything saves as it is entered, and every step reached is recorded, so
 * a meeting reopens at the exact step it was left on (ADR-0014). The steps
 * and the resume rule live in `logic/meetings.ts`.
 */
import { ArrowRight, FastForward, Pause, X } from "lucide";
import quarterlyPool from "../../../content/meetings/quarterly-pool.txt?raw";
import quarterlyQuestionnaire from "../../../content/meetings/quarterly-questionnaire.txt?raw";
import quarterlyScript from "../../../content/meetings/quarterly-script.txt?raw";
import yearlyPool from "../../../content/meetings/yearly-pool.txt?raw";
import yearlyQuestionnaire from "../../../content/meetings/yearly-questionnaire.txt?raw";
import yearlyScript from "../../../content/meetings/yearly-script.txt?raw";
import type { Client } from "../data/client.ts";
import type { Category, FeltScore, Meeting, MeetingState, Profile, StepReached } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { parsePrompts, parseScript, type Prompt } from "../logic/content.ts";
import { DRAW, drawQuestions } from "../logic/draw.ts";
import {
  meetingDayOf,
  meetingMinutes,
  meetingSteps,
  questionIndex,
  quarterLabel,
  resumeMeeting,
  slotOf,
  type MeetingKind,
  type MeetingSlot,
} from "../logic/meetings.ts";
import { formatDuration } from "../logic/onboarding.ts";
import { reviewedAreas, type ReviewedArea } from "../logic/period-scores.ts";
import { overflowWords, revealBeats, type Beat } from "../logic/reveal.ts";
import { allDecided, carryForward, dropTask, tasksToReview, type ReviewedTask } from "../logic/task-review.ts";
import { localDay } from "../logic/today.ts";
import { activeItems, latest } from "../logic/versions.ts";
import { cairn } from "../ui/cairn.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { feltScore, segmented } from "../ui/inputs.ts";
import { planEditor } from "./plan-editor.ts";
import { trackedAt, writeMeetingReport } from "./report-writer.ts";
import { memoriesStep, steppingStonesStep, trajectoryStep, writingStep } from "./shared-steps.ts";
import { stoneLaid } from "./stone-laid.ts";
import { runSteps, type Page } from "./stepper.ts";

const CONTENT: Readonly<Record<MeetingKind, { script: string; questionnaire: Prompt[]; pool: Prompt[] }>> = {
  quarterly: { script: quarterlyScript, questionnaire: parsePrompts(quarterlyQuestionnaire), pool: parsePrompts(quarterlyPool) },
  yearly: { script: yearlyScript, questionnaire: parsePrompts(yearlyQuestionnaire), pool: parsePrompts(yearlyPool) },
};

/**
 * The meeting's random questions: drawn once, when it starts, and saved
 * (ADR-0016), so a meeting reopened later asks the same ones.
 */
async function questionDraw(client: Client, meeting: Meeting): Promise<Prompt[]> {
  const all = await client.listQuestionDraws(meeting.kind);
  let own = all.filter((d) => d.meetingId === meeting.id);
  if (own.length === 0) {
    const picked = drawQuestions(CONTENT[meeting.kind].pool, all, DRAW.count[meeting.kind]);
    own = await client.saveQuestionDraw(meeting.id, picked.map((p) => ({ bucket: p.bucket, prompt: p.text })));
  }
  return [...own].sort((a, b) => a.position - b.position).map((d) => ({ bucket: d.bucket, text: d.prompt }));
}

/** Starts a meeting (or finds the one already started) and saves its draw. */
export async function startMeeting(client: Client, slot: MeetingSlot): Promise<MeetingState> {
  const state = await client.beginMeeting(slot.kind, slot.periodStart, slot.periodEnd);
  await questionDraw(client, state.meeting);
  return state;
}

interface Context {
  readonly client: Client;
  readonly meeting: Meeting;
  readonly slot: MeetingSlot;
  readonly today: string;
  readonly profile: Profile;
  readonly questions: readonly Prompt[];
  readonly reached: StepReached[];
  readonly onDone: () => void;
  readonly screen: HTMLElement;
}

export async function renderMeeting(root: HTMLElement, client: Client, meeting: Meeting, onDone: () => void): Promise<void> {
  const slot = slotOf(meeting);
  if (!slot) throw new Error("Waystone doesn't know when that meeting belongs.");
  const [questions, state, profile] = await Promise.all([questionDraw(client, meeting), client.getMeeting(meeting.id), client.getProfile()]);
  const all = [...CONTENT[meeting.kind].questionnaire, ...questions];
  const steps = meetingSteps(meeting.kind, all.length);
  const screen = h("main", { class: "onboarding meeting" });
  root.replaceChildren(screen);
  const context: Context = { client, meeting, slot, today: localDay(), profile, questions: all, reached: [...state.steps], onDone, screen };
  await runSteps(
    {
      screen,
      client,
      meetingId: meeting.id,
      steps,
      reached: context.reached,
      pageFor: (step) => pageFor(step, context),
      label: (step) => {
        const day = meetingDayOf(meeting.kind, step);
        if (day === null) return `The ${slot.label} meeting`;
        return day === 1 ? `${slot.label}, day one: looking back` : `${slot.label}, day two: looking forward`;
      },
      // Everything is saved already: leaving only closes the screen.
      corner: () => h("div", { class: "corner" }, button("Leave for now", () => onDone(), { icon: Pause, className: "button quiet" })),
    },
    context.reached.length === 0 ? steps[0]! : resumeMeeting(steps, context.reached),
  );
}

function script(context: Context, section: string): string[] {
  const { slot } = context;
  const yearly = slot.kind === "yearly";
  const fill = {
    name: context.profile.name ?? "",
    quarter: slot.label,
    "next-quarter": quarterLabel(slot.planQuarter),
    year: slot.label,
    "next-year": yearly ? String(Number(slot.label) + 1) : slot.planQuarter.slice(0, 4),
  };
  return parseScript(CONTENT[slot.kind].script, fill).get(section) ?? [];
}

async function pageFor(step: string, context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const index = questionIndex(step);
  if (index !== null) {
    const prompt = context.questions[index]!;
    return writingStep(client, meeting.id, prompt, `${index + 1} of ${context.questions.length}`, index === 0 ? script(context, "questions") : []);
  }
  const where = { effectiveOn: slot.planStart, meetingId: meeting.id };
  switch (step) {
    case "opening":
      return { lines: script(context, "opening"), body: [cairn(slot.kind === "yearly" ? 3 : 1)], nextText: "Begin" };
    case "felt-overall":
      return feltOverallPage(context);
    case "felt-categories":
      return feltAreasPage(context);
    case "felt-goals":
      return feltGoalsPage(context);
    case "reveal":
      return revealPage(context);
    case "memories":
      return memoriesStep(client, meeting.id, script(context, "memories"));
    case "send-off": {
      const minutes = meetingMinutes(context.reached, "send-off");
      return {
        lines: script(context, "send-off"),
        body: [cairn(1), minutes === null ? null : h("p", { class: "duration" }, `Today took ${formatDuration(minutes)}.`)],
        nextText: "Start day two",
      };
    }
    case "day-two":
      return { lines: script(context, "day-two"), body: [], nextText: "Begin" };
    case "tasks":
      return tasksPage(context);
    case "changes":
      return { lines: script(context, "changes"), body: [planEditor({ client, today: context.today, meeting: { id: meeting.id, planStart: slot.planStart, planQuarter: slot.planQuarter } })] };
    case "vision":
    case "ten-year":
    case "five-year":
      return trajectoryStep(client, step, where, script(context, step), ageLine(context, step));
    case "stepping-stones":
      return steppingStonesStep(client, where, script(context, "stepping-stones"));
    case "focus":
      return focusPage(context);
    case "close":
      return closePage(context);
    default:
      return { body: [] };
  }
}

function ageLine(context: Context, kind: keyof typeof MARKS): string | null {
  const birthday = context.profile.birthday;
  if (!birthday) return null;
  const mark = markAge(birthday, Number(context.slot.label) + 1, MARKS[kind]);
  return `By the end of ${mark.year} you'll be ${mark.age}.`;
}

// ---------------------------------------------------------------- felt scores

const lockedFor = (scores: readonly FeltScore[], scope: FeltScore["scope"], id: string | null) =>
  scores.find((s) => s.scope === scope && (scope === "overall" || s.categoryId === id || s.goalId === id));

async function areasUnderReview(context: Context): Promise<ReviewedArea[]> {
  const [categories, goals] = await Promise.all([context.client.listCategories(), context.client.listGoals()]);
  return reviewedAreas(categories, goals, context.slot.scored);
}

async function feltOverallPage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const scores = await client.listFeltScores(meeting.id);
  return {
    lines: script(context, "felt-overall"),
    body: [
      feltScore({
        label: `How ${slot.label} felt`,
        withWhy: false,
        locked: lockedFor(scores, "overall", null),
        onLock: async (score) => void (await client.enterFeltScore({ meetingId: meeting.id, scope: "overall", score })),
      }),
    ],
    ready: async () => ((await client.listFeltScores(meeting.id)).some((s) => s.scope === "overall") ? null : "Lock in a score first."),
  };
}

async function feltAreasPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const areas = await areasUnderReview(context);
  const scores = await client.listFeltScores(meeting.id);
  return {
    lines: script(context, "felt-categories"),
    body: [
      h(
        "ul",
        { class: "felt-list" },
        areas.map((a) =>
          h(
            "li",
            {},
            h("span", { class: "felt-name" }, a.name),
            feltScore({
              label: `How ${a.name} felt`,
              withWhy: true,
              locked: lockedFor(scores, "category", a.id),
              onLock: async (score, why) => void (await client.enterFeltScore({ meetingId: meeting.id, scope: "category", categoryId: a.id, score, note: why || null })),
            }),
          ),
        ),
      ),
    ],
    ready: async () => {
      const locked = new Set((await client.listFeltScores(meeting.id)).filter((s) => s.scope === "category").map((s) => s.categoryId));
      return areas.every((a) => locked.has(a.id)) ? null : "Lock in a score for each area.";
    },
  };
}

async function feltGoalsPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const areas = (await areasUnderReview(context)).filter((a) => a.goals.length > 0);
  const scores = await client.listFeltScores(meeting.id);
  return {
    lines: script(context, "felt-goals"),
    body: [
      areas.length === 0 ? h("p", { class: "quiet" }, "No goals were tracked in this stretch.") : null,
      ...areas.map((a) =>
        h(
          "section",
          { class: "area" },
          h("h3", {}, a.name),
          h(
            "ul",
            { class: "felt-list" },
            a.goals.map((g) =>
              h(
                "li",
                {},
                h("span", { class: "felt-name" }, g.name),
                feltScore({
                  label: `How ${g.name} felt`,
                  withWhy: false,
                  locked: lockedFor(scores, "goal", g.id),
                  onLock: async (score) => void (await client.enterFeltScore({ meetingId: meeting.id, scope: "goal", goalId: g.id, score })),
                }),
              ),
            ),
          ),
        ),
      ),
    ],
    ready: async () => {
      const locked = new Set((await client.listFeltScores(meeting.id)).filter((s) => s.scope === "goal").map((s) => s.goalId));
      return areas.every((a) => a.goals.every((g) => locked.has(g.id))) ? null : "Lock in a score for each goal.";
    },
  };
}

// ---------------------------------------------------------------- the reveal

const shown = (n: number | null) => (n === null ? "–" : String(n));

function beatRow(beat: Beat): HTMLElement {
  if (beat.kind === "summary") return h("li", { class: "reveal-summary" }, beat.words);
  return h(
    "li",
    { class: `reveal-row reveal-${beat.kind}` },
    h("span", { class: "reveal-name" }, beat.kind === "goal" && beat.area ? h("span", { class: "entry-detail" }, `${beat.area} · `) : null, beat.name),
    h("span", { class: "reveal-felt" }, h("span", { class: "chips-label" }, "felt"), shown(beat.felt)),
    h("span", { class: "reveal-tracked" }, h("span", { class: "chips-label" }, "tracked"), shown(beat.tracked)),
    h("span", { class: "reveal-words" }, beat.words),
    beat.overflow !== null ? h("span", { class: "reveal-overflow" }, overflowWords(beat.overflow)) : null,
  );
}

async function revealPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const [categories, goals, tasks, felt] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks(), client.listFeltScores(meeting.id)]);
  const tracked = await trackedAt(client, meeting, context.today, { categories, goals, tasks });
  const beats = revealBeats(tracked, {
    overall: lockedFor(felt, "overall", null)?.score ?? null,
    area: (id) => lockedFor(felt, "category", id)?.score ?? null,
    goal: (id) => lockedFor(felt, "goal", id)?.score ?? null,
  });
  const list = h("ol", { class: "reveal" });
  // Played once, the first time it is reached; after that it is all there.
  const seen = context.reached.filter((r) => r.step === "reveal").length > 1;
  let next = seen ? beats.length : 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rest = button("Show the rest", () => {
    clearTimeout(timer);
    while (next < beats.length) list.append(beatRow(beats[next++]!));
    rest.remove();
  }, { icon: FastForward, className: "button quiet" });
  const play = () => {
    if (!list.isConnected) return;
    if (next >= beats.length) return rest.remove();
    list.append(beatRow(beats[next++]!));
    timer = setTimeout(play, beats[next]?.pause ?? 0);
  };
  if (seen) for (const beat of beats) list.append(beatRow(beat));
  return {
    lines: script(context, "reveal"),
    body: [list, seen ? null : rest],
    shown: () => {
      if (!seen) timer = setTimeout(play, beats[0]?.pause ?? 0);
    },
    save: async () => clearTimeout(timer),
  };
}

// ---------------------------------------------------------------- tasks

async function tasksPage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const list = h("ul", { class: "task-review" });
  const draw = async () => {
    const [tasks, categories] = await Promise.all([client.listTasks(), client.listCategories()]);
    const review = tasksToReview(tasks, slot.reviewQuarters, meeting.id);
    fill(list, review.length === 0 ? h("li", { class: "quiet" }, "No tasks were left open.") : review.map((r) => taskRow(r, categories)));
  };
  const taskRow = (r: ReviewedTask, categories: readonly Category[]) => {
    const problem = note();
    const area = categories.find((c) => c.id === r.version.categoryId);
    const reason = h("input", { type: "text", class: "wide", "aria-label": `Why, for ${r.version.title}`, placeholder: "Why? (it goes in the report)", value: r.decision ? r.version.reason ?? "" : "" });
    const decide = async (how: "carried" | "dropped") => {
      if (!reason.value.trim()) return problem.say("Say why, so the record shows it.");
      try {
        await client.saveTaskVersion(
          how === "carried"
            ? carryForward(r.task, r.version, slot.planQuarter, slot.planStart, reason.value, meeting.id)
            : dropTask(r.task, r.version, reason.value, meeting.id),
        );
        await draw();
      } catch (error) {
        problem.say(String(error));
      }
    };
    const decided = r.decision === "carried" ? `Carried into ${quarterLabel(slot.planQuarter)}.` : r.decision === "dropped" ? "Dropped." : null;
    return h(
      "li",
      { class: "task-decision" },
      h(
        "span",
        {},
        r.version.title,
        h("span", { class: "entry-detail" }, ` ${area ? latest(area)?.name ?? "" : ""}${r.version.dueOn ? `, due ${r.version.dueOn}` : ""}`),
      ),
      decided ? h("span", { class: "felt-locked" }, decided) : null,
      reason,
      h(
        "div",
        { class: "actions" },
        button("Carry forward", () => void decide("carried"), { icon: ArrowRight, className: r.decision === "carried" ? "button" : "button quiet" }),
        button("Drop", () => void decide("dropped"), { icon: X, className: r.decision === "dropped" ? "button" : "button quiet" }),
      ),
      problem.element,
    );
  };
  await draw();
  return {
    lines: script(context, "tasks"),
    body: [list],
    ready: async () => (allDecided(tasksToReview(await client.listTasks(), slot.reviewQuarters, meeting.id)) ? null : "Carry forward or drop each open task, with why."),
  };
}

// ---------------------------------------------------------------- focus

async function focusPage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const [categories, chosen] = await Promise.all([client.listCategories(), client.getFocus(slot.planQuarter)]);
  const areas = activeItems(categories, slot.planStart);
  const options = [...areas.map(({ item, version }) => ({ value: item.id, text: version.name })), { value: "", text: "No single focus" }];
  let picked: string | undefined = chosen ? chosen.categoryId ?? "" : undefined;
  const why = h("input", { type: "text", class: "wide", "aria-label": "Why this focus", placeholder: "Why this one? (it goes in the report)", value: chosen?.reason ?? "" });
  return {
    lines: script(context, "focus"),
    body: [segmented(`The focus for ${quarterLabel(slot.planQuarter)}`, options, picked, (id) => (picked = id)), h("label", { class: "field" }, "Why ", why)],
    save: async () => {
      if (picked === undefined || (picked && !why.value.trim())) return;
      if (chosen && (chosen.categoryId ?? "") === picked && (chosen.reason ?? "") === why.value.trim()) return;
      await client.chooseFocus(slot.planQuarter, picked || null, why.value.trim() || null, meeting.id);
    },
    ready: async () => {
      if (picked === undefined) return "Pick an area to lead, or no single focus.";
      return picked && !why.value.trim() ? "Say why this one, so the record shows it." : null;
    },
  };
}

// ---------------------------------------------------------------- the close

function closePage(context: Context): Page {
  const { client, meeting, slot } = context;
  const yearly = slot.kind === "yearly";
  return {
    lines: script(context, "close"),
    body: [cairn(yearly ? 3 : 1)],
    nextText: yearly ? "Lay this year's stone" : "Lay the stone",
    finish: async () => {
      const finished = await client.finishMeeting(meeting.id);
      const written = await writeMeetingReport(client, finished);
      stoneLaid(context.screen, client, finished.id, written, yearly ? "This year's stone is laid." : "A small stone is laid.", context.onDone, yearly);
    },
  };
}
