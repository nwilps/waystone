/**
 * The onboarding: the first meeting, over two days (ADR-0012).
 *
 * Day one looks back: name, birthday and the faith preference (ADR-0021),
 * the opening, guided writing (one prompt per screen, the ones the preference
 * allows), Memories, one overall felt score, the send-off. Day two
 * looks forward: areas, how the year felt in each, their levels, the
 * trajectory from the 30-year vision down to the stepping stones, goals
 * (guided area by area), the first quarter's focus, a load check, and a
 * review of everything, whose last button lays the first stone (ADR-0018).
 * The path is revealed as the stone is laid. Throughout, it starts small
 * (ADR-0020): one goal an area is plenty, and an area can have none and
 * simply be watched for a quarter.
 *
 * Everything saves as it is entered, and every step reached is recorded, so
 * the onboarding reopens at the exact step it was left on (ADR-0014). The
 * step order and the resume rule live in `logic/onboarding.ts`.
 */
import { ArrowRight, Merge, Pause, Pencil, Plus, X } from "lucide";
import scriptText from "../../../content/onboarding/script.txt?raw";
import type { Client } from "../data/client.ts";
import type { Category, FaithPreference, FeltScore, Goal, Level, Meeting, Profile, Signal, StepReached, Task, TrajectoryItem } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { quarterKey } from "../logic/check-in.ts";
import { parseScript, type Prompt } from "../logic/content.ts";
import { AREA_BUCKET, GOAL_QUESTIONS, NO_GOAL_YET, WATCHING, areaProgress, areaPrompt, goalCountWords, whatHundredMeans } from "../logic/guided-goals.ts";
import { loadCheck } from "../logic/load.ts";
import { mergedName, planMerge } from "../logic/merge.ts";
import {
  dayOf,
  dayOneMinutes,
  formatDuration,
  goalsPageOf,
  goalsStep,
  onboardingSteps,
  onboardingYears,
  reflectIndex,
  resumeStep,
  type OnboardingYears,
} from "../logic/onboarding.ts";
import { describeConfig } from "../logic/styles.ts";
import { areaCountWords, suggestCategories } from "../logic/suggestions.ts";
import { localDay } from "../logic/today.ts";
import { latest } from "../logic/versions.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { feltScore, segmented } from "../ui/inputs.ts";
import { cairn } from "../ui/cairn.ts";
import { faithPicker } from "./faith-picker.ts";
import { goalForm, type GoalFormResult } from "./goal-form.ts";
import { onboardingPrompts, preferenceIn } from "./questions.ts";
import { finishWithReport } from "./report-writer.ts";
import { MARK_WORDS, currentText, memoriesStep, steppingStonesStep, trajectoryStep, writingStep, type Mark } from "./shared-steps.ts";
import { stoneLaid } from "./stone-laid.ts";
import { runSteps, type Page } from "./stepper.ts";

const LEVELS: readonly { value: Level; text: string }[] = [
  { value: "Core", text: "Core" },
  { value: "Important", text: "Important" },
  { value: "Light", text: "Light" },
];
/** Removing something while it is first being set up still leaves a dated record, with this as its reason. */
const SETUP_REMOVAL = "Removed while setting up the first meeting.";

interface Context {
  readonly client: Client;
  readonly meeting: Meeting;
  readonly years: OnboardingYears;
  readonly today: string;
  readonly onDone: () => void;
  readonly screen: () => HTMLElement;
  profile: Profile;
  /** Day one's prompts, as the faith preference allows (ADR-0021), and the steps they make. */
  prompts: Prompt[];
  steps: string[];
  reached: StepReached[];
  /** Set by an Edit link on the review: Continue goes back to it. */
  returnToReview: boolean;
  /** The goals page an Edit link asked for. */
  goalsPage: number | null;
}

export async function renderOnboarding(root: HTMLElement, client: Client, onDone: () => void): Promise<void> {
  let state = await client.getOnboarding();
  if (!state.meeting) {
    const years = onboardingYears(localDay());
    state = await client.beginOnboarding(years.periodStart, years.periodEnd);
  }
  const meeting = state.meeting!;
  // The years come from the day the meeting began, so a day two that runs
  // past midnight on December 31 still plans the right year.
  const started = localDay(new Date(meeting.startedAt));
  const profile = await client.getProfile();
  const prompts = onboardingPrompts(preferenceIn(profile));
  const context: Context = {
    client,
    meeting,
    years: onboardingYears(started),
    today: localDay(),
    onDone,
    screen: () => screen,
    profile,
    prompts,
    steps: onboardingSteps(prompts.length),
    reached: [...state.steps],
    returnToReview: false,
    goalsPage: null,
  };

  const screen = h("main", { class: "onboarding" });
  root.replaceChildren(screen);
  await runSteps(
    {
      screen,
      client,
      meetingId: meeting.id,
      get steps() {
        return context.steps;
      },
      reached: context.reached,
      pageFor: async (step, _arrived, goTo) => {
        if (step === "review") context.returnToReview = false;
        const page = await pageFor(step, context, goTo);
        return context.returnToReview ? { ...page, nextStep: "review" } : page;
      },
      label: (step) => (dayOf(step) === 1 ? "Day one: looking back" : "Day two: looking forward"),
      // Everything is saved already: leaving only closes the screen.
      corner: () => h("div", { class: "corner" }, button("Leave for now", () => onDone(), { icon: Pause, className: "button quiet" })),
    },
    context.reached.length === 0 ? context.steps[0]! : resumeStep(context.steps, context.reached),
  );
}

function script(context: Context, section: string): string[] {
  const fill = {
    name: context.profile.name ?? "",
    year: context.years.reviewLabel,
    "next-year": String(context.years.planYear),
  };
  return parseScript(scriptText, fill).get(section) ?? [];
}

const live = (categories: readonly Category[]) => categories.filter((c) => latest(c) && !latest(c)!.retired);

async function pageFor(step: string, context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting } = context;
  const index = reflectIndex(step);
  if (index !== null) {
    const prompt = context.prompts[index]!;
    return writingStep(client, meeting.id, prompt, `${index + 1} of ${context.prompts.length}`, index === 0 ? script(context, "reflect") : []);
  }
  switch (step) {
    case "profile":
      return profilePage(context);
    case "opening":
      return { lines: script(context, "opening"), body: [cairn(1)], nextText: "Begin" };
    case "memories":
      return memoriesStep(client, meeting.id, script(context, "memories"));
    case "felt": {
      const scores = await client.listFeltScores(meeting.id);
      const overall = scores.find((s) => s.scope === "overall");
      return {
        lines: script(context, "felt"),
        body: [
          feltScore({
            label: "How the year felt",
            withWhy: false,
            locked: overall,
            onLock: async (score) => void (await client.enterFeltScore({ meetingId: meeting.id, scope: "overall", score })),
          }),
        ],
        ready: async () => ((await client.listFeltScores(meeting.id)).some((s) => s.scope === "overall") ? null : "Lock in a score to finish the day."),
      };
    }
    case "send-off": {
      const minutes = dayOneMinutes(context.reached);
      return {
        lines: script(context, "send-off"),
        body: [cairn(1), minutes === null ? null : h("p", { class: "duration" }, `Today took ${formatDuration(minutes)}.`)],
        nextText: "Start day two",
      };
    }
    case "day-two":
      return { lines: script(context, "day-two"), body: [], nextText: "Begin" };
    case "categories":
      return categoriesPage(context);
    case "category-felt":
      return categoryFeltPage(context);
    case "levels":
      return levelsPage(context);
    case "vision":
    case "ten-year":
    case "five-year":
      return trajectoryStep(client, step, { effectiveOn: context.today }, script(context, step), ageLine(context, step));
    case "stepping-stones":
      return steppingStonesStep(client, { effectiveOn: context.today, setupReason: SETUP_REMOVAL }, script(context, "stepping-stones"));
    case "goals":
      return goalsPage(context);
    case "focus":
      return focusPage(context);
    case "load":
      return loadPage(context);
    case "review":
      return reviewPage(context, goTo);
    default:
      return { body: [] };
  }
}

function profilePage(context: Context): Page {
  const name = h("input", { type: "text", class: "wide", "aria-label": "Your name", value: context.profile.name ?? "", autofocus: true });
  const birthday = h("input", { type: "date", "aria-label": "Your birthday", value: context.profile.birthday ?? "", max: context.today });
  let faith: FaithPreference | null = context.profile.faith === null ? null : preferenceIn(context.profile);
  return {
    heading: "First, who are you?",
    body: [h("label", { class: "field" }, "Your name ", name), h("label", { class: "field" }, "Your birthday ", birthday), faithPicker(faith, (picked) => (faith = picked))],
    ready: async () => {
      if (!name.value.trim()) return "Your name, please.";
      if (!birthday.value || birthday.value >= context.today) return "Your birthday, please: the whole date.";
      if (!faith) return "Pick one of the three for the reflections. You can change it any time in Settings.";
      await context.client.setProfile(name.value, birthday.value);
      context.profile = await context.client.setFaith(faith.faith, faith.tradition);
      // Day one's prompts follow the answer.
      context.prompts = onboardingPrompts(preferenceIn(context.profile));
      context.steps = onboardingSteps(context.prompts.length);
      return null;
    },
  };
}

async function categoriesPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const answers = await client.listAnswers(meeting.id);
  const memories = await client.listMemories(meeting.id);
  const listed = h("ul", { class: "chosen" });
  const count = h("p", { class: "quiet area-count" });
  const offers = h("div", { class: "suggestions" });
  const mergeSlot = h("div", { class: "form-slot" });
  const problem = note();
  const addCategory = async (name: string) => {
    await client.saveCategoryVersion({ categoryId: null, name, level: "Important", effectiveOn: context.today });
    await draw();
  };
  const draw = async () => {
    const categories = live(await client.listCategories());
    const names = categories.map((c) => latest(c)!.name);
    fill(
      listed,
      categories.map((c) => {
        const v = latest(c)!;
        return h(
          "li",
          {},
          h("span", {}, v.name),
          categories.length > 1
            ? button(`Merge ${v.name} with another area`, () => void openMerge(c, categories), { icon: Merge, iconOnly: true, className: "icon-button" })
            : null,
          button(`Remove ${v.name}`, async () => {
            await client.saveCategoryVersion({ categoryId: c.id, name: v.name, level: v.level, effectiveOn: context.today, retired: true, reason: SETUP_REMOVAL });
            await draw();
          }, { icon: X, iconOnly: true, className: "icon-button" }),
        );
      }),
    );
    count.textContent = areaCountWords(categories.length);
    const { fromWriting, common } = suggestCategories([...answers.map((a) => a.answer), ...memories.map((m) => m.text)], names);
    const chip = (name: string) => button(name, () => void addCategory(name), { icon: Plus, className: "chip" });
    fill(
      offers,
      fromWriting.length > 0 ? h("div", { class: "chips chips-writing" }, h("span", { class: "chips-label" }, "From what you wrote"), fromWriting.map(chip)) : null,
      common.length > 0 ? h("div", { class: "chips chips-common" }, h("span", { class: "chips-label" }, "Areas many people choose"), common.map(chip)) : null,
    );
  };

  /** Merging two areas into one (ADR-0018). Setup, so no reason is asked for. */
  const openMerge = async (first: Category, categories: readonly Category[]) => {
    const felt = await client.listFeltScores(meeting.id);
    const feltOf = (c: Category) => felt.find((f) => f.scope === "category" && f.categoryId === c.id)?.score ?? null;
    const others = categories.filter((c) => c.id !== first.id);
    const mergeProblem = note();
    const other = h("select", { "aria-label": "Merge with" }, others.map((c) => h("option", { value: c.id }, latest(c)!.name)));
    const name = h("input", { type: "text", class: "wide", "aria-label": "Name of the merged area", value: mergedName(latest(first)!.name, latest(others[0]!)!.name) });
    let named = false;
    name.addEventListener("input", () => (named = true));
    let keepFelt: string | undefined;
    const feltSlot = h("div", { class: "field" });
    const second = () => others.find((c) => c.id === other.value)!;
    const drawFelt = () => {
      keepFelt = undefined;
      const a = feltOf(first);
      const b = feltOf(second());
      fill(
        feltSlot,
        a !== null && b !== null
          ? [
              "Keep which felt score? ",
              segmented("Felt score to keep", [
                { value: first.id, text: `${latest(first)!.name}: ${a}` },
                { value: second().id, text: `${latest(second())!.name}: ${b}` },
              ], undefined, (id) => (keepFelt = id)),
            ]
          : null,
      );
    };
    other.addEventListener("change", () => {
      if (!named) name.value = mergedName(latest(first)!.name, latest(second())!.name);
      drawFelt();
    });
    drawFelt();
    const form = h(
      "form",
      { class: "goal-form merge-form" },
      h("p", {}, `Merge ${latest(first)!.name} with `, other),
      h("label", { class: "field" }, "Call it ", name),
      feltSlot,
      h("div", { class: "actions" }, button("Cancel", () => mergeSlot.replaceChildren(), { className: "button quiet" }), button("Merge", () => undefined, { icon: Merge, type: "submit" })),
      mergeProblem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = second();
      const side = (c: Category) => ({ id: c.id, name: latest(c)!.name, level: latest(c)!.level, felt: feltOf(c) });
      const plan = planMerge(side(first), side(b), name.value, keepFelt);
      if (plan.needs) return mergeProblem.say("Both have a felt score. Pick the one to keep.");
      try {
        await mergeAreas(context, plan.keep, plan.retire, plan.name, plan.level);
        mergeSlot.replaceChildren();
        await draw();
      } catch (error) {
        mergeProblem.say(String(error));
      }
    });
    mergeSlot.replaceChildren(form);
    name.focus();
  };

  const name = h("input", { type: "text", "aria-label": "A new area", placeholder: "Name an area", autofocus: true });
  const form = h("form", { class: "inline-form" }, name, button("Add", () => undefined, { icon: Plus, type: "submit" }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    try {
      await addCategory(name.value.trim());
      name.value = "";
      problem.say(null);
    } catch (error) {
      problem.say(String(error));
    }
  });
  await draw();
  return {
    lines: script(context, "categories"),
    body: [listed, count, mergeSlot, form, offers, problem.element],
    ready: async () => (live(await client.listCategories()).length > 0 ? null : "Add at least one area."),
  };
}

/** One area carries on under the merged name; the other is retired, and its goals and tasks move across. */
async function mergeAreas(context: Context, keep: string, retire: string, name: string, level: Level): Promise<void> {
  const { client, meeting, years } = context;
  const [categories, goals, tasks] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks()]);
  const gone = latest(categories.find((c) => c.id === retire)!)!;
  const reason = `Merged into ${name} while setting up the first meeting.`;
  await client.saveCategoryVersion({ categoryId: keep, name, level, effectiveOn: context.today });
  await client.saveCategoryVersion({ categoryId: retire, name: gone.name, level: gone.level, effectiveOn: context.today, retired: true, reason });
  for (const g of goals) {
    const v = latest(g);
    if (v && !v.retired && v.categoryId === retire) {
      await client.saveGoalVersion({ ...v, goalId: g.id, categoryId: keep, effectiveOn: years.planStart, reason, meetingId: null });
    }
  }
  for (const t of tasks) {
    const v = t.versions.at(-1)!;
    if (t.plannedAt === meeting.id && v.status === "open" && v.categoryId === retire) {
      await client.saveTaskVersion({ ...v, taskId: t.id, categoryId: keep, reason, meetingId: null });
    }
  }
}

async function categoryFeltPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const categories = live(await client.listCategories());
  const scores = await client.listFeltScores(meeting.id);
  return {
    lines: script(context, "category-felt"),
    body: [
      h(
        "ul",
        { class: "felt-list" },
        categories.map((c) =>
          h(
            "li",
            {},
            h("span", { class: "felt-name" }, latest(c)!.name),
            feltScore({
              label: `How ${latest(c)!.name} felt`,
              withWhy: true,
              locked: scores.find((s) => s.scope === "category" && s.categoryId === c.id),
              onLock: async (score, why) =>
                void (await client.enterFeltScore({ meetingId: meeting.id, scope: "category", categoryId: c.id, score, note: why || null })),
            }),
          ),
        ),
      ),
    ],
    ready: async () => {
      const locked = new Set((await client.listFeltScores(meeting.id)).map((s) => s.categoryId));
      return categories.every((c) => locked.has(c.id)) ? null : "Lock in a score for each area.";
    },
  };
}

async function levelsPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const categories = live(await client.listCategories());
  const scores = await client.listFeltScores(meeting.id);
  const problem = note();
  return {
    lines: script(context, "levels"),
    body: [
      h(
        "ul",
        { class: "levels" },
        categories.map((c) => {
          const v = latest(c)!;
          const felt = scores.find((s) => s.categoryId === c.id);
          return h(
            "li",
            {},
            h("span", { class: "felt-name" }, v.name),
            h("span", { class: "entry-detail" }, felt ? `felt ${felt.score}` : ""),
            segmented(`Level of ${v.name}`, LEVELS, v.level, (level) =>
              void client
                .saveCategoryVersion({ categoryId: c.id, name: v.name, level, effectiveOn: context.today })
                .then(() => problem.say(null), (e) => problem.say(String(e))),
            ),
          );
        }),
      ),
      problem.element,
    ],
  };
}

function ageLine(context: Context, kind: keyof typeof MARKS): string | null {
  const birthday = context.profile.birthday;
  if (!birthday) return null;
  const mark = markAge(birthday, context.years.planYear, MARKS[kind]);
  return `By the end of ${mark.year} you'll be ${mark.age}.`;
}

/** Adds what the goal form gave: a Signal, a one-off task, or a goal. */
async function addFromForm(context: Context, r: GoalFormResult): Promise<void> {
  const { client, meeting, years } = context;
  if (r.choice === "signal") {
    await client.saveSignalVersion({ signalId: null, name: r.name, effectiveOn: years.planStart });
  } else if (r.choice === "task") {
    const due = r.dueOn ? quarterKey(r.dueOn) : years.firstQuarter;
    await client.saveTaskVersion({
      taskId: null,
      addedOn: context.today,
      plannedAt: meeting.id,
      title: r.name,
      categoryId: r.categoryId,
      priority: r.priority,
      quarter: due > years.firstQuarter ? due : years.firstQuarter,
      dueOn: r.dueOn ?? null,
      status: "open",
    });
  } else {
    await client.saveGoalVersion({
      goalId: null,
      categoryId: r.categoryId,
      name: r.name,
      priority: r.priority,
      elevated: r.elevated,
      style: r.config!.style,
      config: r.config!,
      effectiveOn: years.planStart,
    });
  }
}

const liveGoals = (goals: readonly Goal[]) => goals.filter((g) => latest(g) && !latest(g)!.retired);
const plannedTasks = (tasks: readonly Task[], meetingId: string) =>
  tasks.filter((t) => t.plannedAt === meetingId && t.versions.at(-1)!.status === "open");
const liveSignals = (signals: readonly Signal[]) => signals.filter((s) => latest(s) && !latest(s)!.retired);

function removeGoal(context: Context, g: Goal): Promise<unknown> {
  const v = latest(g)!;
  return context.client.saveGoalVersion({ ...v, goalId: g.id, effectiveOn: context.years.planStart, retired: true, reason: SETUP_REMOVAL, meetingId: null });
}

function removeTask(context: Context, t: Task): Promise<unknown> {
  const v = t.versions.at(-1)!;
  return context.client.saveTaskVersion({ ...v, taskId: t.id, status: "dropped", doneOn: null, reason: SETUP_REMOVAL, meetingId: null });
}

/**
 * The goals, guided (ADR-0018): one area per page, starting with a short
 * free-write, then a goal pulled out of it, picked by a plain question; one
 * is plenty, and "No goal here yet" moves on with none, the area watched for
 * a quarter (ADR-0020). The last page holds the Signals. Back and Continue
 * move between the areas; each page shown is recorded, so it reopens there.
 */
async function goalsPage(context: Context): Promise<Page> {
  const { client, meeting, years } = context;
  const container = h("div", { class: "goals guided" });
  let areas = live(await client.listCategories());
  const pages = () => areas.length + 1;
  let index = Math.min(context.goalsPage ?? goalsPageOf(context.reached, pages()), pages() - 1);
  context.goalsPage = null;
  let saver: { flush: () => Promise<void> } | null = null;

  const record = async () => void context.reached.push(await client.reachStep(meeting.id, goalsStep(index)));

  const draw = async () => {
    const [categories, goals, tasks, signals, answers] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks(), client.listSignals(), client.listAnswers(meeting.id)]);
    areas = live(categories);
    const slot = h("div", { class: "form-slot" });
    const removeButton = (what: string, remove: () => Promise<unknown>) =>
      button(`Remove ${what}`, async () => (await remove(), draw()), { icon: X, iconOnly: true, className: "icon-button" });
    const openForm = (categoryId: string | undefined, choices: GoalFormResult["choice"][]) => {
      slot.replaceChildren(
        goalForm({
          categories: areas,
          categoryId,
          choices,
          fixedCategory: true,
          showMeaning: true,
          submitText: "Add",
          onCancel: () => slot.replaceChildren(),
          onSubmit: async (r) => {
            await addFromForm(context, r);
            await draw();
          },
        }),
      );
      slot.scrollIntoView({ block: "nearest" });
    };

    if (index >= areas.length) {
      saver = null;
      fill(
        container,
        h("p", { class: "progress" }, "Last: Signals"),
        h("h2", {}, "Signals"),
        h("p", { class: "script" }, "Signals are what you rate each day, 1 to 10, to see how life is going: energy, mood, sleep. They are never scored. One or two is plenty, or none."),
        h("ul", { class: "plan-list" }, liveSignals(signals).map((s) => h("li", { class: "plan-item" }, h("span", {}, latest(s)!.name), removeButton(latest(s)!.name, () => client.saveSignalVersion({ signalId: s.id, name: latest(s)!.name, effectiveOn: years.planStart, retired: true, reason: SETUP_REMOVAL }))))),
        button("Add a Signal", () => openForm(undefined, ["signal"]), { icon: Plus, className: "button quiet" }),
        slot,
      );
      return;
    }

    const area = areas[index]!;
    const name = latest(area)!.name;
    const prompt = areaPrompt(name, years.planYear);
    const text = h("textarea", { class: "writing short", rows: 5, "aria-label": prompt, value: answers.find((a) => a.prompt === prompt)?.answer ?? "" });
    const save = autosave((value: string) => client.saveAnswer(meeting.id, AREA_BUCKET, prompt, value));
    text.addEventListener("input", () => save.change(text.value));
    text.addEventListener("blur", () => void save.flush());
    saver = save;
    const own = liveGoals(goals).filter((g) => latest(g)!.categoryId === area.id);
    const ownTasks = plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === area.id);
    const questions = h(
      "div",
      { class: "goal-questions", hidden: true },
      h("p", {}, "What kind of goal is it?"),
      h("div", { class: "chips" }, GOAL_QUESTIONS.map((q) => button(q.question, () => (questions.hidden = true, openForm(area.id, [...q.choices])), { className: "chip" }))),
    );
    fill(
      container,
      h("p", { class: "progress" }, areaProgress(index, areas.length)),
      h("h2", {}, name),
      h("label", { class: "field stacked" }, prompt, text),
      h(
        "ul",
        { class: "plan-list" },
        own.map((g) => {
          const v = latest(g)!;
          return h(
            "li",
            { class: "plan-item" },
            h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}`), h("span", { class: "meaning" }, whatHundredMeans(v.name, { config: v.config }))),
            removeButton(v.name, () => removeGoal(context, g)),
          );
        }),
        ownTasks.map((t) => {
          const v = t.versions.at(-1)!;
          return h(
            "li",
            { class: "plan-item" },
            h("span", {}, v.title, h("span", { class: "entry-detail" }, ` one-off${v.dueOn ? `, due ${v.dueOn}` : ""}`), h("span", { class: "meaning" }, whatHundredMeans(v.title, { task: { dueOn: v.dueOn } }))),
            removeButton(v.title, () => removeTask(context, t)),
          );
        }),
      ),
      h("p", { class: "quiet goal-count" }, goalCountWords(own.length + ownTasks.length)),
      h(
        "div",
        { class: "actions" },
        button(`Add a goal to ${name}`, () => {
          slot.replaceChildren();
          questions.hidden = false;
        }, { icon: Plus, className: "button quiet" }),
        // Moves on with none, the way Continue would, and says nothing more about it.
        own.length + ownTasks.length === 0 ? button(NO_GOAL_YET, () => void move(index + 1), { icon: ArrowRight, className: "button quiet" }) : null,
      ),
      questions,
      slot,
    );
  };

  const move = async (to: number) => {
    await saver?.flush();
    index = to;
    await record();
    await draw();
    container.scrollIntoView?.({ block: "start" });
    container.querySelector<HTMLElement>("textarea")?.focus();
  };
  await record();
  await draw();
  return {
    lines: script(context, "goals"),
    body: [container],
    save: async () => void (await saver?.flush()),
    advance: async () => (index + 1 < pages() ? (await move(index + 1), true) : false),
    retreat: async () => (index > 0 ? (await move(index - 1), true) : false),
  };
}

async function focusPage(context: Context): Promise<Page> {
  const { client, meeting, years } = context;
  const categories = live(await client.listCategories());
  const chosen = await client.getFocus(years.firstQuarter);
  const options = [...categories.map((c) => ({ value: c.id, text: latest(c)!.name })), { value: "", text: "No single focus" }];
  const problem = note();
  return {
    lines: script(context, "focus"),
    body: [
      segmented("The first quarter's focus", options, chosen ? chosen.categoryId ?? "" : undefined, (id) =>
        void client.chooseFocus(years.firstQuarter, id || null, null, meeting.id).then(() => problem.say(null), (e) => problem.say(String(e))),
      ),
      problem.element,
    ],
  };
}

/** Counts each area's goals and tasks, by level, for the load check. */
function areaLoads(areas: readonly Category[], goals: readonly Goal[], tasks: readonly Task[], meetingId: string) {
  return areas.map((c) => ({
    name: latest(c)!.name,
    level: latest(c)!.level,
    goals: liveGoals(goals).filter((g) => latest(g)!.categoryId === c.id).length,
    tasks: plannedTasks(tasks, meetingId).filter((t) => t.versions.at(-1)!.categoryId === c.id).length,
  }));
}

/**
 * A look at how much the plan holds (ADR-0018), as encouragement to start
 * small (ADR-0020). It never blocks: "Keep them all" carries on, and any
 * goal can be trimmed right here.
 */
async function loadPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const container = h("div", { class: "load-check" });
  let heavy = false;
  const draw = async () => {
    const [categories, goals, tasks] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks()]);
    const areas = live(categories);
    const check = loadCheck(areaLoads(areas, goals, tasks, meeting.id));
    heavy = check.heavy;
    const trim = (what: string, remove: () => Promise<unknown>) =>
      button(`Trim ${what}`, async () => (await remove(), draw()), { icon: X, iconOnly: true, className: "icon-button" });
    fill(
      container,
      h("p", { class: "load-headline" }, check.headline),
      check.notes.map((n) => h("p", { class: "quiet" }, n)),
      check.heavy
        ? areas.map((c) =>
            h(
              "section",
              { class: "area" },
              h("h3", {}, `${latest(c)!.name} `, h("span", { class: "entry-detail" }, latest(c)!.level)),
              h(
                "ul",
                { class: "plan-list" },
                liveGoals(goals).filter((g) => latest(g)!.categoryId === c.id).map((g) => h("li", { class: "plan-item" }, h("span", {}, latest(g)!.name), trim(latest(g)!.name, () => removeGoal(context, g)))),
                plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === c.id).map((t) => h("li", { class: "plan-item" }, h("span", {}, t.versions.at(-1)!.title, h("span", { class: "entry-detail" }, " one-off")), trim(t.versions.at(-1)!.title, () => removeTask(context, t)))),
              ),
            ),
          )
        : null,
    );
  };
  await draw();
  return { lines: script(context, "load"), body: [container], nextText: heavy ? "Keep them all" : "Continue" };
}

/** The path from the 30-year vision down to the year ahead: shown as the first stone is laid. */
function pathOf(context: Context, items: readonly TrajectoryItem[], goals: number, areas: number, focusName: string | null): HTMLElement {
  const stones = items
    .filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired)
    .sort((a, b) => latest(b)!.position - latest(a)!.position);
  const mark = (kind: Mark) =>
    h("li", { class: "path-mark" }, h("span", { class: "chips-label" }, `${MARK_WORDS[kind]}${ageLine(context, kind) ? ` · ${ageLine(context, kind)}` : ""}`), h("p", {}, currentText(items, kind) || "Still to come."));
  return h(
    "ol",
    { class: "path", reversed: true },
    mark("vision"),
    mark("ten-year"),
    mark("five-year"),
    stones.map((s) => h("li", { class: "path-stone" }, h("p", {}, latest(s)!.text))),
    h(
      "li",
      { class: "path-mark" },
      h("span", { class: "chips-label" }, String(context.years.planYear)),
      h("p", {}, `${goals} goal${goals === 1 ? "" : "s"} across ${areas} area${areas === 1 ? "" : "s"}${focusName ? `, leading with ${focusName}` : ""}.`),
    ),
  );
}

/**
 * Everything on one page before the first stone is laid (ADR-0018). Each
 * section's Edit link goes to its step, whose Continue comes back here.
 */
async function reviewPage(context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting, years } = context;
  const [categories, goals, tasks, signals, items, felt, focus] = await Promise.all([
    client.listCategories(),
    client.listGoals(),
    client.listTasks(),
    client.listSignals(),
    client.listTrajectory(),
    client.listFeltScores(meeting.id),
    client.getFocus(years.firstQuarter),
  ]);
  const areas = live(categories);
  const edit = (what: string, step: string, goalsPage: number | null = null) =>
    button(`Edit ${what}`, () => {
      context.returnToReview = true;
      context.goalsPage = goalsPage;
      void goTo(step);
    }, { icon: Pencil, className: "button quiet edit-link" });
  const section = (title: string, editLink: HTMLElement | null, ...body: (Node | null | (Node | null)[])[]) =>
    h("section", { class: "review-section" }, h("header", { class: "review-header" }, h("h3", {}, title), editLink), ...body);
  const feltOf = (c: Category): FeltScore | undefined => felt.find((f) => f.scope === "category" && f.categoryId === c.id);
  const focusName = focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name ?? null : null;
  const markText = (kind: Mark) => h("p", {}, currentText(items, kind) || "Not written yet.", ageLine(context, kind) ? h("span", { class: "entry-detail" }, ` ${ageLine(context, kind)}`) : null);
  const stones = items.filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired).sort((a, b) => latest(a)!.position - latest(b)!.position);
  const signalsNow = liveSignals(signals);
  const goalCount = liveGoals(goals).length;
  return {
    lines: script(context, "review"),
    body: [
      section("You", edit("your name", "profile"), h("p", {}, context.profile.name ?? "")),
      section(
        "Areas",
        h("span", { class: "actions" }, edit("the areas", "categories"), edit("the levels", "levels")),
        h(
          "ul",
          { class: "plan-list" },
          areas.map((c) => {
            const v = latest(c)!;
            const f = feltOf(c);
            const watched = !liveGoals(goals).some((g) => latest(g)!.categoryId === c.id) && !plannedTasks(tasks, meeting.id).some((t) => t.versions.at(-1)!.categoryId === c.id);
            return h("li", { class: "plan-item" }, h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${v.level}${f ? `, felt ${f.score}` : ""}${focus?.categoryId === c.id ? ", the focus" : ""}${watched ? `, ${WATCHING.toLowerCase()}` : ""}`)));
          }),
        ),
      ),
      section(MARK_WORDS.vision, edit("the vision", "vision"), markText("vision")),
      section(MARK_WORDS["ten-year"], edit("the 10-year mark", "ten-year"), markText("ten-year")),
      section(MARK_WORDS["five-year"], edit("the 5-year mark", "five-year"), markText("five-year")),
      section(
        "Stepping stones",
        edit("the stepping stones", "stepping-stones"),
        stones.length === 0 ? h("p", { class: "quiet" }, "None yet.") : h("ul", { class: "plan-list" }, stones.map((s) => h("li", {}, latest(s)!.text))),
      ),
      section(
        `Goals for ${years.planYear}`,
        null,
        areas.map((c, i) => {
          const own = liveGoals(goals).filter((g) => latest(g)!.categoryId === c.id);
          const ownTasks = plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === c.id);
          return h(
            "div",
            { class: "review-area" },
            h("header", { class: "review-header" }, h("h4", {}, latest(c)!.name), edit(`the goals for ${latest(c)!.name}`, "goals", i)),
            own.length + ownTasks.length === 0
              ? h("p", { class: "quiet" }, `No goals yet: ${WATCHING.toLowerCase()}.`)
              : h(
                  "ul",
                  { class: "plan-list" },
                  own.map((g) => {
                    const v = latest(g)!;
                    return h("li", {}, h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}, ${v.priority.toLowerCase()} priority`)), h("span", { class: "meaning" }, whatHundredMeans(v.name, { config: v.config })));
                  }),
                  ownTasks.map((t) => {
                    const v = t.versions.at(-1)!;
                    return h("li", {}, h("span", {}, v.title, h("span", { class: "entry-detail" }, " one-off")), h("span", { class: "meaning" }, whatHundredMeans(v.title, { task: { dueOn: v.dueOn } })));
                  }),
                ),
          );
        }),
      ),
      section(
        "Signals",
        edit("the Signals", "goals", areas.length),
        signalsNow.length === 0 ? h("p", { class: "quiet" }, "None.") : h("ul", { class: "plan-list" }, signalsNow.map((s) => h("li", {}, latest(s)!.name))),
      ),
      section("The first quarter's focus", edit("the focus", "focus"), h("p", {}, focusName ?? (focus ? "No single focus." : "Not chosen yet."))),
    ],
    nextText: "Lay the first stone",
    finish: async () => {
      // The onboarding lays the first stone, and writes it out (ADR-0002):
      // the report is built first, and kept as the meeting finishes.
      const finished = await finishWithReport(client, meeting);
      // The path is revealed as the stone is laid.
      const reveal = h("div", { class: "reveal-path" }, script(context, "reveal").map((line) => h("p", { class: "script" }, line)), pathOf(context, items, goalCount, areas.length, focusName));
      stoneLaid(context.screen(), client, finished.meeting.id, finished.report, "Your first stone is laid.", context.onDone, true, reveal);
    },
  };
}

