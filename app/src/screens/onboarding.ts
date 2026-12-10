/**
 * The onboarding: the first meeting, over two days (ADR-0012).
 *
 * Day one looks back: name and birthday, the opening, guided writing (one
 * prompt per screen), Memories, one overall felt score, the send-off. Day two
 * looks forward: areas, how the year felt in each, their levels, the
 * trajectory from the 30-year vision down to the stepping stones, goals, the
 * first quarter's focus, and the reveal.
 *
 * Everything saves as it is entered, and every step reached is recorded, so
 * the onboarding reopens at the exact step it was left on (ADR-0014). The
 * step order and the resume rule live in `logic/onboarding.ts`.
 */
import { Pause, Plus, X } from "lucide";
import promptsText from "../../../content/onboarding/day-one-prompts.txt?raw";
import scriptText from "../../../content/onboarding/script.txt?raw";
import type { Client } from "../data/client.ts";
import type { Category, Level, Meeting, Profile, StepReached } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { quarterKey } from "../logic/check-in.ts";
import { parsePrompts, parseScript } from "../logic/content.ts";
import {
  dayOf,
  dayOneMinutes,
  formatDuration,
  onboardingSteps,
  onboardingYears,
  reflectIndex,
  resumeStep,
  type OnboardingYears,
} from "../logic/onboarding.ts";
import { describeConfig } from "../logic/styles.ts";
import { suggestCategories } from "../logic/suggestions.ts";
import { localDay } from "../logic/today.ts";
import { latest } from "../logic/versions.ts";
import { button, fill, h, note } from "../ui/dom.ts";
import { feltScore, segmented } from "../ui/inputs.ts";
import { cairn } from "../ui/cairn.ts";
import { goalForm } from "./goal-form.ts";
import { finishWithReport } from "./report-writer.ts";
import { MARK_WORDS, currentText, memoriesStep, steppingStonesStep, trajectoryStep, writingStep, type Mark } from "./shared-steps.ts";
import { stoneLaid } from "./stone-laid.ts";
import { runSteps, type Page } from "./stepper.ts";

const PROMPTS = parsePrompts(promptsText);
const STEPS = onboardingSteps(PROMPTS.length);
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
  reached: StepReached[];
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
  const context: Context = {
    client,
    meeting,
    years: onboardingYears(started),
    today: localDay(),
    onDone,
    screen: () => screen,
    profile: await client.getProfile(),
    reached: [...state.steps],
  };

  const screen = h("main", { class: "onboarding" });
  root.replaceChildren(screen);
  await runSteps(
    {
      screen,
      client,
      meetingId: meeting.id,
      steps: STEPS,
      reached: context.reached,
      pageFor: (step) => pageFor(step, context),
      label: (step) => (dayOf(step) === 1 ? "Day one: looking back" : "Day two: looking forward"),
      // Everything is saved already: leaving only closes the screen.
      corner: () => h("div", { class: "corner" }, button("Leave for now", () => onDone(), { icon: Pause, className: "button quiet" })),
    },
    context.reached.length === 0 ? STEPS[0]! : resumeStep(STEPS, context.reached),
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

async function pageFor(step: string, context: Context): Promise<Page> {
  const { client, meeting } = context;
  const index = reflectIndex(step);
  if (index !== null) {
    const prompt = PROMPTS[index]!;
    return writingStep(client, meeting.id, prompt, `${index + 1} of ${PROMPTS.length}`, index === 0 ? script(context, "reflect") : []);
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
    case "reveal":
      return revealPage(context);
    default:
      return { body: [] };
  }
}

function profilePage(context: Context): Page {
  const name = h("input", { type: "text", class: "wide", "aria-label": "Your name", value: context.profile.name ?? "", autofocus: true });
  const birthday = h("input", { type: "date", "aria-label": "Your birthday", value: context.profile.birthday ?? "", max: context.today });
  return {
    heading: "First, who are you?",
    body: [h("label", { class: "field" }, "Your name ", name), h("label", { class: "field" }, "Your birthday ", birthday)],
    ready: async () => {
      if (!name.value.trim()) return "Your name, please.";
      if (!birthday.value || birthday.value >= context.today) return "Your birthday, please: the whole date.";
      context.profile = await context.client.setProfile(name.value, birthday.value);
      return null;
    },
  };
}

async function categoriesPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const answers = await client.listAnswers(meeting.id);
  const memories = await client.listMemories(meeting.id);
  const listed = h("ul", { class: "chosen" });
  const offers = h("div", { class: "suggestions" });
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
          button(`Remove ${v.name}`, async () => {
            await client.saveCategoryVersion({ categoryId: c.id, name: v.name, level: v.level, effectiveOn: context.today, retired: true, reason: SETUP_REMOVAL });
            await draw();
          }, { icon: X, iconOnly: true, className: "icon-button" }),
        );
      }),
    );
    const { fromWriting, plain } = suggestCategories([...answers.map((a) => a.answer), ...memories.map((m) => m.text)], names);
    const chip = (name: string) => button(name, () => void addCategory(name), { icon: Plus, className: "chip" });
    fill(
      offers,
      fromWriting.length > 0 ? h("div", { class: "chips" }, h("span", { class: "chips-label" }, "From what you wrote"), fromWriting.map(chip)) : null,
      plain.length > 0 ? h("div", { class: "chips" }, h("span", { class: "chips-label" }, fromWriting.length > 0 ? "Other ideas" : "Ideas"), plain.map(chip)) : null,
    );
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
    body: [listed, form, offers, problem.element],
    ready: async () => (live(await client.listCategories()).length > 0 ? null : "Add at least one area."),
  };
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

async function goalsPage(context: Context): Promise<Page> {
  const { client, meeting, years } = context;
  const container = h("div", { class: "goals" });
  const slot = h("div", { class: "form-slot" });
  const draw = async () => {
    const [categories, goals, tasks, signals] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks(), client.listSignals()]);
    const areas = live(categories);
    const removeButton = (what: string, remove: () => Promise<unknown>) =>
      button(`Remove ${what}`, async () => (await remove(), draw()), { icon: X, iconOnly: true, className: "icon-button" });
    const area = (c: Category) => {
      const own = goals.filter((g) => latest(g) && !latest(g)!.retired && latest(g)!.categoryId === c.id);
      const ownTasks = tasks.filter((t) => t.plannedAt === meeting.id && t.versions.at(-1)!.status === "open" && t.versions.at(-1)!.categoryId === c.id);
      return h(
        "section",
        { class: "area" },
        h("h3", {}, latest(c)!.name),
        h(
          "ul",
          { class: "plan-list" },
          own.map((g) => {
            const v = latest(g)!;
            return h("li", { class: "plan-item" }, h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}, ${v.priority.toLowerCase()} priority`)), removeButton(v.name, () => client.saveGoalVersion({ ...v, goalId: g.id, effectiveOn: years.planStart, retired: true, reason: SETUP_REMOVAL, meetingId: null })));
          }),
          ownTasks.map((t) => {
            const v = t.versions.at(-1)!;
            return h("li", { class: "plan-item" }, h("span", {}, v.title, h("span", { class: "entry-detail" }, ` one-off${v.dueOn ? `, due ${v.dueOn}` : ""}`)), removeButton(v.title, () => client.saveTaskVersion({ ...v, taskId: t.id, status: "dropped", doneOn: null, reason: SETUP_REMOVAL, meetingId: null })));
          }),
        ),
        button(`Add a goal to ${latest(c)!.name}`, () => openForm(areas, c.id, ["frequency", "negative-frequency", "concrete", "vague", "rating", "task"]), { icon: Plus, className: "button quiet" }),
      );
    };
    const liveSignals = signals.filter((s) => latest(s) && !latest(s)!.retired);
    fill(
      container,
      areas.map(area),
      h(
        "section",
        { class: "area" },
        h("h3", {}, "Signals"),
        h("ul", { class: "plan-list" }, liveSignals.map((s) => h("li", { class: "plan-item" }, h("span", {}, latest(s)!.name), removeButton(latest(s)!.name, () => client.saveSignalVersion({ signalId: s.id, name: latest(s)!.name, effectiveOn: years.planStart, retired: true, reason: SETUP_REMOVAL }))))),
        button("Add a Signal", () => openForm(areas, undefined, ["signal"]), { icon: Plus, className: "button quiet" }),
      ),
    );
  };
  const openForm = (areas: Category[], categoryId: string | undefined, choices: Parameters<typeof goalForm>[0]["choices"]) => {
    slot.replaceChildren(
      goalForm({
        categories: areas,
        categoryId,
        choices,
        submitText: "Add",
        onCancel: () => slot.replaceChildren(),
        onSubmit: async (r) => {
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
              style: r.config!.style,
              config: r.config!,
              effectiveOn: years.planStart,
            });
          }
          slot.replaceChildren();
          await draw();
        },
      }),
    );
    slot.scrollIntoView({ block: "nearest" });
  };
  await draw();
  return { lines: script(context, "goals"), body: [container, slot] };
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

async function revealPage(context: Context): Promise<Page> {
  const { client, meeting, years } = context;
  const [items, categories, goals, focus] = await Promise.all([
    client.listTrajectory(),
    client.listCategories(),
    client.listGoals(),
    client.getFocus(years.firstQuarter),
  ]);
  const stones = items
    .filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired)
    .sort((a, b) => latest(b)!.position - latest(a)!.position);
  const mark = (kind: Mark) => {
    const text = currentText(items, kind);
    return h("li", { class: "path-mark" }, h("span", { class: "chips-label" }, `${MARK_WORDS[kind]}${ageLine(context, kind) ? ` · ${ageLine(context, kind)}` : ""}`), h("p", {}, text || "Still to come."));
  };
  const liveGoals = goals.filter((g) => latest(g) && !latest(g)!.retired);
  const areas = live(categories);
  const focusName = focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name : null;
  return {
    lines: script(context, "reveal"),
    body: [
      h(
        "ol",
        { class: "path", reversed: true },
        mark("vision"),
        mark("ten-year"),
        mark("five-year"),
        stones.map((s) => h("li", { class: "path-stone" }, h("p", {}, latest(s)!.text))),
        h(
          "li",
          { class: "path-mark" },
          h("span", { class: "chips-label" }, String(years.planYear)),
          h("p", {}, `${liveGoals.length} goal${liveGoals.length === 1 ? "" : "s"} across ${areas.length} area${areas.length === 1 ? "" : "s"}${focusName ? `, leading with ${focusName}` : ""}.`),
        ),
      ),
      cairn(1),
    ],
    nextText: "Set the first stone",
    finish: async () => {
      // The onboarding lays the first stone, and writes it out (ADR-0002):
      // the report is built first, and kept as the meeting finishes.
      const finished = await finishWithReport(client, meeting);
      stoneLaid(context.screen(), client, finished.meeting.id, finished.report, "Your first stone is laid.", context.onDone);
    },
  };
}
