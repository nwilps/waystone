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
import { ArrowLeft, ArrowRight, Plus, X } from "lucide";
import promptsText from "../../../content/onboarding/day-one-prompts.txt?raw";
import scriptText from "../../../content/onboarding/script.txt?raw";
import type { Client } from "../data/client.ts";
import type { Category, Level, Meeting, Profile, StepReached, TrajectoryItem, TrajectoryKind } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { quarterKey } from "../logic/check-in.ts";
import { parsePrompts, parseScript } from "../logic/content.ts";
import {
  dayOf,
  dayOneMinutes,
  formatDuration,
  nextStep,
  onboardingSteps,
  onboardingYears,
  previousStep,
  reflectIndex,
  resumeStep,
  type OnboardingYears,
} from "../logic/onboarding.ts";
import { describeConfig } from "../logic/styles.ts";
import { suggestCategories } from "../logic/suggestions.ts";
import { localDay } from "../logic/today.ts";
import { latest } from "../logic/versions.ts";
import { autosave, button, fill, h, note } from "../ui/dom.ts";
import { feltScore, segmented } from "../ui/inputs.ts";
import { cairn } from "../ui/cairn.ts";
import { goalForm } from "./goal-form.ts";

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
  profile: Profile;
  reached: StepReached[];
}

/** What a step gives the page: its content, and what happens on leaving it. */
interface Page {
  readonly heading?: string;
  readonly lines?: readonly string[];
  readonly body: (Node | null)[];
  readonly nextText?: string;
  /** Saves anything still pending. Runs on Back and on Continue. */
  readonly save?: () => Promise<void>;
  /** A sentence saying what's missing, or null to go on. Runs on Continue only. */
  readonly ready?: () => Promise<string | null>;
  /** Replaces moving to the next step (the reveal's last button). */
  readonly finish?: () => Promise<void>;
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
    profile: await client.getProfile(),
    reached: [...state.steps],
  };

  const screen = h("main", { class: "onboarding" });
  root.replaceChildren(screen);

  const go = async (step: string) => {
    context.reached.push(await client.reachStep(meeting.id, step));
    await draw(step);
  };

  const draw = async (step: string) => {
    const page = await pageFor(step, context);
    const problem = note();
    const back = previousStep(STEPS, step);
    const leave = async (target: string | null, check: boolean) => {
      try {
        await page.save?.();
        if (check) {
          const missing = (await page.ready?.()) ?? null;
          if (missing) return problem.say(missing);
        }
        if (target === null) {
          await page.finish?.();
          return;
        }
        await go(target);
      } catch (error) {
        problem.say(String(error));
      }
    };
    const next = nextStep(STEPS, step);
    fill(
      screen,
      h(
        "article",
        { class: `step step-${step.replace(/:.*/, "")}` },
        h("p", { class: "step-day" }, dayOf(step) === 1 ? "Day one: looking back" : "Day two: looking forward"),
        page.heading ? h("h1", {}, page.heading) : null,
        (page.lines ?? []).map((line) => h("p", { class: "script" }, line)),
        page.body,
        h(
          "footer",
          { class: "step-footer" },
          back ? button("Back", () => void leave(back, false), { icon: ArrowLeft, className: "button quiet" }) : h("span", {}),
          button(page.nextText ?? "Continue", () => void leave(next, true), { icon: ArrowRight }),
        ),
        problem.element,
      ),
    );
    screen.querySelector<HTMLElement>("[autofocus], textarea, input")?.focus();
  };

  if (context.reached.length === 0) await go(STEPS[0]!);
  else await draw(resumeStep(STEPS, context.reached));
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
  if (index !== null) return reflectPage(context, index);
  switch (step) {
    case "profile":
      return profilePage(context);
    case "opening":
      return { lines: script(context, "opening"), body: [cairn(1)], nextText: "Begin" };
    case "memories":
      return memoriesPage(context);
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
      return trajectoryPage(context, step);
    case "stepping-stones":
      return steppingStonesPage(context);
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

async function reflectPage(context: Context, index: number): Promise<Page> {
  const prompt = PROMPTS[index]!;
  const answers = await context.client.listAnswers(context.meeting.id);
  const text = h("textarea", { class: "writing", rows: 14, "aria-label": prompt.text, value: answers.find((a) => a.prompt === prompt.text)?.answer ?? "" });
  const saver = autosave((value: string) => context.client.saveAnswer(context.meeting.id, prompt.bucket, prompt.text, value));
  text.addEventListener("input", () => saver.change(text.value));
  text.addEventListener("blur", () => void saver.flush());
  return {
    heading: prompt.text,
    lines: index === 0 ? script(context, "reflect") : [],
    body: [h("p", { class: "progress" }, `${index + 1} of ${PROMPTS.length}`), text],
    save: saver.flush,
  };
}

async function memoriesPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const list = h("ul", { class: "memories" });
  const problem = note();
  const draw = async () => {
    const memories = await client.listMemories(meeting.id);
    fill(
      list,
      memories.map((m) => {
        const line = h("input", { type: "text", class: "wide", value: m.text, "aria-label": "A memory" });
        line.addEventListener("change", () => {
          if (line.value.trim()) void client.editMemory(m.id, line.value).catch((e) => problem.say(String(e)));
        });
        return h("li", {}, line, button("Remove", async () => (await client.removeMemory(m.id), draw()), { icon: X, iconOnly: true, className: "icon-button" }));
      }),
    );
  };
  const add = h("input", { type: "text", class: "wide", "aria-label": "A new memory", placeholder: "A moment, in one line", autofocus: true });
  const form = h("form", { class: "inline-form" }, add, button("Add", () => undefined, { icon: Plus, type: "submit" }));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!add.value.trim()) return;
    try {
      await client.addMemory(meeting.id, add.value);
      add.value = "";
      problem.say(null);
      await draw();
    } catch (error) {
      problem.say(String(error));
    }
  });
  await draw();
  return {
    lines: script(context, "memories"),
    body: [list, form, problem.element],
    // A line typed but not added yet is a memory too.
    save: async () => {
      if (add.value.trim()) {
        await client.addMemory(meeting.id, add.value);
        add.value = "";
      }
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

const MARK_WORDS: Readonly<Record<Exclude<TrajectoryKind, "stepping-stone">, string>> = {
  vision: "Your 30-year vision",
  "ten-year": "Your 10-year mark",
  "five-year": "Your 5-year mark",
};
const ABOVE: Partial<Record<TrajectoryKind, Exclude<TrajectoryKind, "stepping-stone">>> = {
  "ten-year": "vision",
  "five-year": "ten-year",
  "stepping-stone": "five-year",
};

const currentText = (items: readonly TrajectoryItem[], kind: TrajectoryKind) => {
  const item = items.find((i) => i.kind === kind);
  return item ? latest(item)?.text ?? "" : "";
};

function ageLine(context: Context, kind: keyof typeof MARKS): string | null {
  const birthday = context.profile.birthday;
  if (!birthday) return null;
  const mark = markAge(birthday, context.years.planYear, MARKS[kind]);
  return `By the end of ${mark.year} you'll be ${mark.age}.`;
}

/** What the step above said, so each step down works backward from it (ADR-0012). */
function aboveNote(context: Context, items: readonly TrajectoryItem[], kind: TrajectoryKind): HTMLElement | null {
  const above = ABOVE[kind];
  const text = above ? currentText(items, above) : "";
  return above && text ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, MARK_WORDS[above]), h("p", {}, text)) : null;
}

async function trajectoryPage(context: Context, kind: Exclude<TrajectoryKind, "stepping-stone">): Promise<Page> {
  const { client } = context;
  const items = await client.listTrajectory();
  const saved = currentText(items, kind);
  const key = `onboarding:${kind}`;
  const text = h("textarea", { class: "writing", rows: 8, "aria-label": MARK_WORDS[kind], value: (await client.getDraft(key)) ?? saved });
  // Typed text is kept as a draft; it becomes a dated version once settled (ADR-0014).
  const saver = autosave((value: string) => client.saveDraft(key, value));
  text.addEventListener("input", () => saver.change(text.value));
  const settle = async () => {
    await saver.flush();
    const value = text.value.trim();
    if (value && value !== saved) {
      await client.saveTrajectoryVersion({ itemId: null, kind, text: value, effectiveOn: context.today });
    }
    await client.saveDraft(key, null);
  };
  return {
    heading: MARK_WORDS[kind],
    lines: script(context, kind),
    body: [aboveNote(context, items, kind), (() => {
      const line = ageLine(context, kind);
      return line ? h("p", { class: "age" }, line) : null;
    })(), text],
    save: settle,
  };
}

async function steppingStonesPage(context: Context): Promise<Page> {
  const { client } = context;
  const items = await client.listTrajectory();
  const list = h("ol", { class: "stones" });
  const problem = note();
  const stones = async () =>
    (await client.listTrajectory())
      .filter((i) => i.kind === "stepping-stone" && latest(i) && !latest(i)!.retired)
      .sort((a, b) => latest(a)!.position - latest(b)!.position);
  const draw = async () => {
    fill(
      list,
      (await stones()).map((stone) => {
        const v = latest(stone)!;
        const line = h("input", { type: "text", class: "wide", value: v.text, "aria-label": "A stepping stone" });
        line.addEventListener("change", () => {
          if (line.value.trim() && line.value.trim() !== v.text) {
            void client
              .saveTrajectoryVersion({ itemId: stone.id, kind: "stepping-stone", text: line.value, position: v.position, effectiveOn: context.today })
              .catch((e) => problem.say(String(e)));
          }
        });
        return h(
          "li",
          {},
          line,
          button("Remove", async () => {
            await client.saveTrajectoryVersion({ itemId: stone.id, kind: "stepping-stone", text: v.text, position: v.position, effectiveOn: context.today, retired: true, reason: SETUP_REMOVAL });
            await draw();
          }, { icon: X, iconOnly: true, className: "icon-button" }),
        );
      }),
    );
  };
  const add = h("input", { type: "text", class: "wide", "aria-label": "A new stepping stone", placeholder: "A big thing to get done", autofocus: true });
  const addStone = async () => {
    if (!add.value.trim()) return;
    const position = (await stones()).reduce((max, s) => Math.max(max, latest(s)!.position + 1), 0);
    await client.saveTrajectoryVersion({ itemId: null, kind: "stepping-stone", text: add.value, position, effectiveOn: context.today });
    add.value = "";
    await draw();
  };
  const form = h("form", { class: "inline-form" }, add, button("Add", () => undefined, { icon: Plus, type: "submit" }));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    addStone().catch((error) => problem.say(String(error)));
  });
  await draw();
  return {
    heading: "Stepping stones",
    lines: script(context, "stepping-stones"),
    body: [aboveNote(context, items, "stepping-stone"), list, form, problem.element],
    save: addStone,
  };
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
  const mark = (kind: Exclude<TrajectoryKind, "stepping-stone">) => {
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
      await client.finishMeeting(meeting.id);
      context.onDone();
    },
  };
}
