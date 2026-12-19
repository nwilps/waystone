/**
 * The quarterly and yearly meetings, each on its own focused screen
 * (ADR-0010, ADR-0016).
 *
 * The questionnaire comes first, then the random questions drawn when the
 * meeting started, each with its follow-ups, and memory prompts at spots
 * drawn then too (ADR-0024). Then felt scores on the slider (overall, each
 * area, each area's goals), kept as drafts and changeable until a calm
 * screen sets them for good (ADR-0023). Only then does Waystone, as dungeon
 * master, reveal the tracked scores beside them (`logic/reveal.ts` holds the
 * staging). Then the open tasks carried forward or dropped (ADR-0011), at
 * a quarterly meeting a gentle check that each 1–10 goal's target still
 * fits (ADR-0028), changes with their reasons (ADR-0005), and the next quarter's focus
 * (ADR-0006).
 *
 * The yearly meeting runs in two halves like the onboarding (ADR-0012,
 * ADR-0026): the first looks back, the second looks forward and sharpens the
 * trajectory, by area and with stepping stones in two stages (ADR-0025).
 *
 * Everything saves as it is entered, and every step reached is recorded, so
 * a meeting reopens at the exact step it was left on (ADR-0014). The steps
 * and the resume rule live in `logic/meetings.ts`.
 */
import { ArrowRight, FastForward, Pause, X } from "lucide";
import type { Client } from "../data/client.ts";
import type { Category, FeltScore, Meeting, MeetingState, MemorySpot, Profile, StepReached } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { contentText } from "../logic/content-files.ts";
import { copyFrom } from "../logic/copy.ts";
import { nearDate } from "../logic/dates-format.ts";
import { headed, parseScript, type Prompt } from "../logic/content.ts";
import { DRAW, drawQuestions } from "../logic/draw.ts";
import { feltDraftText, feltKey, feltPrefix, feltToCommit, readFeltDraft, type FeltDraft } from "../logic/felt.ts";
import { meetingSteps, questionIndex, quarterLabel, resumeMeeting, slotOf, type MeetingSlot } from "../logic/meetings.ts";
import { drawMemorySpots, nudgeWords, spotsFor } from "../logic/memories.ts";
import { memoryIndex, nextStep } from "../logic/onboarding.ts";
import { aboutDuration, activeMinutes } from "../logic/time.ts";
import { reviewedAreas, type ReviewedArea } from "../logic/period-scores.ts";
import { overflowWords, revealBeats, type Beat } from "../logic/reveal.ts";
import { RATING_TARGET, growthWords, ratedGoalsAt, recentRatings, targetChange, targetChoices, retarget } from "../logic/rating-goals.ts";
import { allDecided, carryForward, dropTask, tasksToReview, type ReviewedTask } from "../logic/task-review.ts";
import { currentDay } from "../logic/today.ts";
import { addDays } from "../../../src/scoring/days.ts";
import { activeItems, latest } from "../logic/versions.ts";
import { cairn } from "../ui/cairn.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { feltGauge } from "../ui/felt-slider.ts";
import { segmented } from "../ui/inputs.ts";
import { reportPaper } from "../ui/markdown.ts";
import { allWords } from "../ui/term.ts";
import { pagedStep } from "./paged.ts";
import { planEditor } from "./plan-editor.ts";
import { finishWithReport, reportFor, trackedAt } from "./report-writer.ts";
import { NUDGES, asInContent, meetingQuestions, preferenceIn } from "./questions.ts";
import { memoryStep, stonesStep, trajectoryStep, writingStep, type AreaLine } from "./shared-steps.ts";
import { stoneLaid } from "./stone-laid.ts";
import { runSteps, type Page } from "./stepper.ts";
import { writingField } from "../ui/writing.ts";

const t = copyFrom("interface/meetings.txt");

/**
 * The meeting's random questions: drawn once, when it starts, from the
 * questions the faith preference allows (ADR-0021), and saved (ADR-0016), so
 * a meeting reopened later asks the same ones.
 */
async function questionDraw(client: Client, meeting: Meeting): Promise<Prompt[]> {
  const all = await client.listQuestionDraws(meeting.kind);
  let own = all.filter((d) => d.meetingId === meeting.id);
  if (own.length === 0) {
    const { pool } = meetingQuestions(meeting.kind, preferenceIn(await client.getProfile()));
    const picked = drawQuestions(pool, all, DRAW.count[meeting.kind]);
    own = await client.saveQuestionDraw(meeting.id, picked.map((p) => ({ bucket: p.bucket, prompt: p.text })));
  }
  // A drawn question brings its follow-ups, as the content has them now.
  return [...own].sort((a, b) => a.position - b.position).map((d) => asInContent(meeting.kind, d.bucket, d.prompt));
}

/** Where the meeting's memory prompts fall, drawn once with the questions and kept (ADR-0024). */
async function memorySpots(client: Client, meeting: Meeting, questions: number): Promise<MemorySpot[]> {
  const saved = await client.listMemorySpots(meeting.id);
  if (saved.length > 0) return saved;
  return client.saveMemorySpots(meeting.id, drawMemorySpots(questions, NUDGES));
}

/** Starts a meeting (or finds the one already started) and saves its draw and its memory prompts. */
export async function startMeeting(client: Client, slot: MeetingSlot): Promise<MeetingState> {
  const state = await client.beginMeeting(slot.kind, slot.periodStart, slot.periodEnd);
  const [drawn, profile] = await Promise.all([questionDraw(client, state.meeting), client.getProfile()]);
  await memorySpots(client, state.meeting, meetingQuestions(slot.kind, preferenceIn(profile)).questionnaire.length + drawn.length);
  return state;
}

interface Context {
  readonly client: Client;
  readonly meeting: Meeting;
  readonly slot: MeetingSlot;
  readonly today: string;
  readonly profile: Profile;
  readonly questions: readonly Prompt[];
  readonly spots: readonly MemorySpot[];
  readonly steps: readonly string[];
  readonly reached: StepReached[];
  readonly onDone: () => void;
  readonly screen: HTMLElement;
}

export async function renderMeeting(root: HTMLElement, client: Client, meeting: Meeting, onDone: () => void): Promise<void> {
  const slot = slotOf(meeting);
  if (!slot) throw new Error(t("common.no-slot"));
  const [questions, state, profile] = await Promise.all([questionDraw(client, meeting), client.getMeeting(meeting.id), client.getProfile()]);
  const all = [...meetingQuestions(meeting.kind, preferenceIn(profile)).questionnaire, ...questions];
  const spots = spotsFor(await memorySpots(client, meeting, all.length), all.length);
  const rated = ratedGoalsAt(await client.listGoals(), slot.planStart, meeting.id).length > 0;
  const steps = meetingSteps(meeting.kind, all.length, spots.map((s) => s.position), rated);
  const screen = h("main", { class: "onboarding meeting" });
  root.replaceChildren(screen);
  const context: Context = { client, meeting, slot, today: currentDay(), profile, questions: all, spots, steps, reached: [...state.steps], onDone, screen };
  await runSteps(
    {
      screen,
      client,
      meetingId: meeting.id,
      kind: meeting.kind,
      steps,
      reached: context.reached,
      pageFor: (step, _arrived, goTo) => pageFor(step, context, goTo),
      // Every Waystone word was taught at the onboarding (ADR-0026).
      words: allWords,
      // Everything is saved already: leaving only closes the screen.
      leave: { label: t("common.leave"), run: onDone },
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
  return parseScript(contentText(`meetings/${slot.kind}-script.txt`), fill).get(section) ?? [];
}

/** A moment's words for its page, its `= ` line as the heading if it has one. */
function scripted(context: Context, section: string): { heading?: string; lines: string[] } {
  const { heading, lines } = headed(script(context, section));
  return heading === undefined ? { lines } : { heading, lines };
}

async function pageFor(step: string, context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting, slot } = context;
  const index = questionIndex(step);
  if (index !== null) {
    const prompt = context.questions[index]!;
    return writingStep(client, meeting.id, prompt, t("question.progress", { number: index + 1, count: context.questions.length }), index === 0 ? script(context, "questions") : []);
  }
  const spotAt = memoryIndex(step);
  if (spotAt !== null) {
    const { heading, lines } = headed(script(context, "memory"));
    const spot = context.spots.find((s) => s.position === spotAt)!;
    return memoryStep(client, meeting.id, spot, heading, [...lines, nudgeWords(spot.nudge)].filter(Boolean));
  }
  const where = { effectiveOn: slot.planStart, meetingId: meeting.id };
  const onward = (name: string) => () => goTo(nextStep(context.steps, name) ?? name);
  switch (step) {
    case "opening":
      return { ...scripted(context, "opening"), body: [cairn(slot.kind === "yearly" ? 3 : 1)], nextText: t("common.begin") };
    case "felt-overall":
      return feltOverallPage(context);
    case "felt-categories":
      return feltAreasPage(context, onward(step));
    case "felt-goals":
      return feltGoalsPage(context, onward(step));
    case "commit":
      return commitPage(context);
    case "reveal":
      return revealPage(context);
    case "send-off": {
      const { heading, lines } = headed(script(context, "send-off"));
      const minutes = activeMinutes(context.reached, "send-off");
      return {
        heading,
        lines,
        body: [cairn(1), minutes === null ? null : h("p", { class: "duration" }, t("send-off.so-far", { duration: aboutDuration(minutes) }))],
        nextText: t("send-off.carry-on"),
        quietNext: true,
        aside: button(t("send-off.stop"),() => context.onDone(), { icon: Pause, className: "button quiet" }),
      };
    }
    case "day-two":
      return { ...scripted(context, "day-two"), body: [], nextText: t("common.begin") };
    case "tasks":
      return tasksPage(context);
    case "targets":
      return targetsPage(context);
    case "changes":
      return { ...scripted(context, "changes"), body: [planEditor({ client, today: context.today, meeting: { id: meeting.id, planStart: slot.planStart, planQuarter: slot.planQuarter } })] };
    case "vision":
    case "ten-year":
    case "five-year": {
      const areas: AreaLine[] = activeItems(await client.listCategories(), slot.planStart).map(({ item, version }) => ({ id: item.id, name: version.name, level: version.level }));
      const { heading, lines } = headed(script(context, step));
      return trajectoryStep(client, step, where, heading, lines, ageLine(context, step), areas);
    }
    case "stones-far":
    case "stones-near": {
      const { heading, lines } = headed(script(context, step));
      return stonesStep(client, step === "stones-far" ? "far" : "near", where, heading, lines, null);
    }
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
  return t("common.age-line", { year: mark.year, age: mark.age });
}

// ---------------------------------------------------------------- felt scores

const setFor = (scores: readonly FeltScore[], scope: FeltScore["scope"], id: string | null) =>
  scores.find((s) => s.scope === scope && (scope === "overall" || s.categoryId === id || s.goalId === id));

async function areasUnderReview(context: Context): Promise<ReviewedArea[]> {
  const [categories, goals] = await Promise.all([context.client.listCategories(), context.client.listGoals()]);
  return reviewedAreas(categories, goals, context.slot.scored);
}

/** The meeting's felt scores: the drafts, and the ones set for good. */
async function feltState(context: Context): Promise<{ drafts: Map<string, FeltDraft>; set: FeltScore[] }> {
  const { client, meeting } = context;
  const [drafts, set] = await Promise.all([client.listDrafts(feltPrefix(meeting.id)), client.listFeltScores(meeting.id)]);
  return { drafts: new Map(drafts.flatMap((d) => (readFeltDraft(d.text) ? [[d.key, readFeltDraft(d.text)!] as const] : []))), set };
}

/**
 * One felt score on the hundred-bar gauge: a draft until the commit screen sets it,
 * with a line on why if asked for. Once set, it shows where it was set.
 */
function feltField(context: Context, state: Awaited<ReturnType<typeof feltState>>, scope: FeltScore["scope"], id: string | null, label: string, withWhy: boolean) {
  const key = feltKey(context.meeting.id, scope, id);
  const set = setFor(state.set, scope, id);
  const draft = state.drafts.get(key);
  let score = set?.score ?? draft?.score ?? null;
  const why = withWhy ? writingField({ "aria-label": t("felt-categories.why-label", { name: label }), placeholder: t("felt-categories.why-placeholder"), value: set?.note ?? draft?.note ?? "", disabled: !!set }) : null;
  const save = autosave(() => (score === null || set ? Promise.resolve() : context.client.saveDraft(key, feltDraftText({ score, note: why?.value.trim() || null }))));
  const clear = () => {
    score = null;
    void save.flush().then(() => context.client.saveDraft(key, null));
  };
  const slider = feltGauge({ label, value: score, fixed: !!set, onChange: (s) => ((score = s), save.change(undefined)), onClear: clear });
  why?.addEventListener("input", () => save.change(undefined));
  // A score still waiting on a pause in the keys is kept before it is read or saved.
  return { element: h("div", { class: "felt-field" }, slider.element, why), value: () => (slider.flush(), slider.value()), save: () => (slider.flush(), save.flush()) };
}

async function feltOverallPage(context: Context): Promise<Page> {
  const field = feltField(context, await feltState(context), "overall", null, t("common.how-felt", { name: context.slot.label }), false);
  return {
    ...scripted(context, "felt-overall"),
    body: [field.element],
    save: field.save,
    ready: async () => (field.value() === null ? t("common.move-slider") : null),
  };
}

/** Each area on its own page (ADR-0026). */
async function feltAreasPage(context: Context, onward: () => Promise<void>): Promise<Page> {
  let areas = await areasUnderReview(context);
  const page = await pagedStep({
    client: context.client,
    meetingId: context.meeting.id,
    name: "felt-categories",
    steps: context.steps,
    reached: context.reached,
    start: null,
    count: async () => (areas = await areasUnderReview(context)).length,
    render: async (index) => {
      const area = areas[index];
      if (!area) return { body: [h("p", { class: "quiet" }, t("felt-categories.none"))] };
      const field = feltField(context, await feltState(context), "category", area.id, t("common.how-felt", { name: area.name }), true);
      return {
        body: [h("p", { class: "progress" }, t("common.area-progress", { number: index + 1, count: areas.length })), h("h2", { "data-own": true }, area.name), field.element],
        save: field.save,
        ready: async () => (field.value() === null ? t("common.move-slider") : null),
      };
    },
    onward,
  });
  return { ...page, ...scripted(context, "felt-categories") };
}

/** Each area's goals on its page. */
async function feltGoalsPage(context: Context, onward: () => Promise<void>): Promise<Page> {
  let areas = (await areasUnderReview(context)).filter((a) => a.goals.length > 0);
  const page = await pagedStep({
    client: context.client,
    meetingId: context.meeting.id,
    name: "felt-goals",
    steps: context.steps,
    reached: context.reached,
    start: null,
    count: async () => (areas = (await areasUnderReview(context)).filter((a) => a.goals.length > 0)).length,
    render: async (index) => {
      const area = areas[index];
      if (!area) return { body: [h("p", { class: "quiet" }, t("felt-goals.none"))] };
      const state = await feltState(context);
      const fields = area.goals.map((g) => ({ name: g.name, field: feltField(context, state, "goal", g.id, t("common.how-felt", { name: g.name }), false) }));
      return {
        body: [
          h("p", { class: "progress" }, t("common.area-progress", { number: index + 1, count: areas.length })),
          h("h2", { "data-own": true }, area.name),
          h("ul", { class: "felt-list" }, fields.map((f) => h("li", {}, h("span", { class: "felt-name", "data-own": true }, f.name), f.field.element))),
        ],
        save: async () => void (await Promise.all(fields.map((f) => f.field.save()))),
        ready: async () => (fields.every((f) => f.field.value() !== null) ? null : t("felt-goals.move-sliders")),
      };
    },
    onward,
  });
  return { ...page, ...scripted(context, "felt-goals") };
}

/**
 * The calm screen before the reveal (ADR-0023): the only point where the
 * felt scores are set for good. Until here they can be changed; going on
 * sets every one still a draft, together, and then the reveal plays.
 */
async function commitPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const { heading, lines } = headed(script(context, "commit"));
  const areas = await areasUnderReview(context);
  const state = await feltState(context);
  const has = (scope: FeltScore["scope"], id: string | null) => !!setFor(state.set, scope, id) || state.drafts.has(feltKey(meeting.id, scope, id));
  const done = setFor(state.set, "overall", null) && areas.every((a) => setFor(state.set, "category", a.id)) && state.drafts.size === 0;
  return {
    heading,
    lines: done ? [t("commit.set")] : lines,
    body: [],
    nextText: done ? t("commit.continue") : t("commit.show"),
    ready: async () => {
      if (done) return null;
      if (!has("overall", null)) return t("commit.missing-overall");
      const missing = areas.find((a) => !has("category", a.id)) ?? null;
      if (missing) return t("commit.missing", { name: missing.name });
      const goal = areas.flatMap((a) => a.goals).find((g) => !has("goal", g.id));
      if (goal) return t("commit.missing", { name: goal.name });
      const drafts = await client.listDrafts(feltPrefix(meeting.id));
      await client.commitFeltScores(
        meeting.id,
        feltToCommit(meeting.id, drafts, await client.listFeltScores(meeting.id), { areas: new Set(areas.map((a) => a.id)), goals: new Set(areas.flatMap((a) => a.goals.map((g) => g.id))) }),
      );
      return null;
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
    h("span", { class: "reveal-name", "data-own": true }, beat.kind === "goal" && beat.area ? h("span", { class: "entry-detail" }, `${beat.area} · `) : null, beat.name),
    h("span", { class: "reveal-felt" }, h("span", { class: "chips-label" }, t("reveal.felt")), shown(beat.felt)),
    h("span", { class: "reveal-tracked" }, h("span", { class: "chips-label" }, t("reveal.tracked")), shown(beat.tracked)),
    h("span", { class: "reveal-words" }, beat.words),
    beat.overflow !== null ? h("span", { class: "reveal-overflow" }, overflowWords(beat.overflow)) : null,
  );
}

async function revealPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const [categories, goals, tasks, felt] = await Promise.all([client.listAllCategories(), client.listGoals(), client.listTasks(), client.listFeltScores(meeting.id)]);
  const tracked = await trackedAt(client, meeting, context.reached, { categories, goals, tasks });
  const beats = revealBeats(tracked, {
    overall: setFor(felt, "overall", null)?.score ?? null,
    area: (id) => setFor(felt, "category", id)?.score ?? null,
    goal: (id) => setFor(felt, "goal", id)?.score ?? null,
  });
  const list = h("ol", { class: "reveal" });
  // Played once, the first time it is reached; after that it is all there.
  const seen = context.reached.filter((r) => r.step === "reveal").length > 1;
  let next = seen ? beats.length : 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rest = button(t("reveal.show-rest"), () => {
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
    ...scripted(context, "reveal"),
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
    const [tasks, categories] = await Promise.all([client.listTasks(), client.listAllCategories()]);
    const review = tasksToReview(tasks, slot.reviewQuarters, meeting.id);
    fill(list, review.length === 0 ? h("li", { class: "quiet" }, t("tasks.none")) : review.map((r) => taskRow(r, categories)));
  };
  const taskRow = (r: ReviewedTask, categories: readonly Category[]) => {
    const problem = note();
    const area = categories.find((c) => c.id === r.version.categoryId);
    const reason = h("input", { type: "text", class: "wide", "aria-label": t("tasks.why-label", { title: r.version.title }), placeholder: t("common.why-in-report"), value: r.decision ? r.version.reason ?? "" : "" });
    const decide = async (how: "carried" | "dropped") => {
      if (!reason.value.trim()) return problem.say(t("common.say-why"));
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
    const decided = r.decision === "carried" ? t("tasks.carried", { quarter: quarterLabel(slot.planQuarter) }) : r.decision === "dropped" ? t("tasks.dropped") : null;
    return h(
      "li",
      { class: "task-decision" },
      h(
        "span",
        { "data-own": true },
        r.version.title,
        h("span", { class: "entry-detail" }, ` ${area ? latest(area)?.name ?? "" : ""}${r.version.dueOn ? t("tasks.due", { date: nearDate(r.version.dueOn, currentDay()) }) : ""}`),
      ),
      decided ? h("span", { class: "felt-locked" }, decided) : null,
      reason,
      h(
        "div",
        { class: "actions" },
        button(t("tasks.carry"), () => void decide("carried"), { icon: ArrowRight, className: r.decision === "carried" ? "button" : "button quiet" }),
        button(t("tasks.drop"),() => void decide("dropped"), { icon: X, className: r.decision === "dropped" ? "button" : "button quiet" }),
      ),
      problem.element,
    );
  };
  await draw();
  return {
    ...scripted(context, "tasks"),
    body: [list],
    ready: async () => (allDecided(tasksToReview(await client.listTasks(), slot.reviewQuarters, meeting.id)) ? null : t("tasks.undecided")),
  };
}

// ---------------------------------------------------------------- targets

/** A target set back, at the same meeting, to where it began: the reason the record keeps. */
const BACK_AGAIN = "Set back to where it was, at the same meeting.";

/**
 * Does each target still fit? (ADR-0028) For every goal rated 1 to 10: how
 * far it has come since it was set, and keep the target, or move it one up
 * or down. A change is a new goal version from the next period, with the
 * reason a meeting asks of every change (ADR-0005); keeping it records
 * nothing.
 */
async function targetsPage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const { heading, lines } = headed(script(context, "targets"));
  const [goals, checkIns] = await Promise.all([client.listGoals(), client.listCheckIns(addDays(context.today, -RATING_TARGET.latelyDays), context.today)]);
  const rated = ratedGoalsAt(goals, slot.planStart, meeting.id);
  const picks = rated.map((r) => {
    let target = r.config.target;
    const choice = targetChoices(r.before);
    const options = [
      { value: choice.keep, text: t("targets.keep", { target: choice.keep }) },
      ...(choice.raise === null ? [] : [{ value: choice.raise, text: t("targets.raise", { target: choice.raise }) }]),
      ...(choice.lower === null ? [] : [{ value: choice.lower, text: t("targets.lower", { target: choice.lower }) }]),
    ];
    const why = h("input", { type: "text", class: "wide", "aria-label": t("targets.why-label", { name: r.version.name }), placeholder: t("common.why-in-report"), value: target !== r.before ? r.version.reason ?? "" : "" });
    const decided = h("p", { class: "quiet", "aria-live": "polite" });
    const say = () => {
      const change = targetChange(r.before, target);
      decided.textContent = change === "raised" ? t("targets.raised", { from: r.before, to: target }) : change === "lowered" ? t("targets.lowered", { from: r.before, to: target }) : "";
      why.hidden = change === "kept";
    };
    say();
    const growth = growthWords(r.config, recentRatings(checkIns, r.goal.id, context.today));
    const element = h(
      "section",
      { class: "review-section" },
      h("h3", { "data-own": true }, r.version.name),
      growth ? h("p", {}, growth) : null,
      h("p", { class: "quiet" }, t("targets.aiming", { target: r.before })),
      h("div", { class: "field stacked" }, h("span", {}, t("targets.question", { target: r.before })), segmented(t("targets.question", { target: r.before }), options, target, (picked) => ((target = picked), say()))),
      decided,
      why,
    );
    return { r, element, why, target: () => target };
  });
  return {
    heading,
    lines,
    body: picks.map((p) => p.element),
    ready: async () => (picks.some((p) => p.target() !== p.r.before && !p.why.value.trim()) ? t("targets.why-missing") : null),
    save: async () => {
      for (const p of picks) {
        if (p.target() === p.r.config.target) continue;
        const reason = p.why.value.trim();
        // Moved back to where it began: that is a change too, back again.
        if (!reason && p.target() !== p.r.before) continue;
        await client.saveGoalVersion({ ...p.r.version, goalId: p.r.goal.id, config: retarget(p.r.config, p.target()), effectiveOn: slot.planStart, meetingId: meeting.id, reason: reason || BACK_AGAIN });
      }
    },
  };
}

// ---------------------------------------------------------------- focus

async function focusPage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const [categories, chosen] = await Promise.all([client.listCategories(), client.getFocus(slot.planQuarter)]);
  const areas = activeItems(categories, slot.planStart);
  const options = [...areas.map(({ item, version }) => ({ value: item.id, text: version.name })), { value: "", text: t("focus.none") }];
  let picked: string | undefined = chosen ? chosen.categoryId ?? "" : undefined;
  const why = h("input", { type: "text", class: "wide", "aria-label": t("focus.why-label"), placeholder: t("focus.why-placeholder"), value: chosen?.reason ?? "" });
  return {
    ...scripted(context, "focus"),
    body: [segmented(t("focus.label", { quarter: quarterLabel(slot.planQuarter) }), options, picked, (id) => (picked = id)), h("label", { class: "field" }, t("common.why") + " ", why)],
    save: async () => {
      if (picked === undefined || (picked && !why.value.trim())) return;
      if (chosen && (chosen.categoryId ?? "") === picked && (chosen.reason ?? "") === why.value.trim()) return;
      await client.chooseFocus(slot.planQuarter, picked || null, why.value.trim() || null, meeting.id);
    },
    ready: async () => {
      if (picked === undefined) return t("focus.unpicked");
      return picked && !why.value.trim() ? t("focus.say-why") : null;
    },
  };
}

// ---------------------------------------------------------------- the close

/**
 * The Meeting report (ADR-0032): the report drawn exactly as its file will
 * look, above its full record, with nothing to change here. Laying the stone
 * keeps it and writes it out.
 */
async function closePage(context: Context): Promise<Page> {
  const { client, meeting, slot } = context;
  const yearly = slot.kind === "yearly";
  const { heading, lines } = headed(script(context, "close"));
  const { preview } = await reportFor(client, meeting);
  return {
    heading,
    lines,
    body: [reportPaper(preview)],
    finish: async () => {
      const finished = await finishWithReport(client, meeting);
      const minutes = activeMinutes(context.reached);
      const took = minutes === null ? null : h("p", { class: "duration" }, t("close.took", { duration: aboutDuration(minutes) }));
      stoneLaid(context.screen, client, finished.meeting.id, finished.report, yearly ? t("close.laid-yearly") : t("close.laid"),context.onDone, yearly, took);
    },
  };
}
