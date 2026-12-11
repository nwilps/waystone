/**
 * The onboarding: the first meeting, in two halves (ADR-0012, ADR-0026).
 *
 * Before it begins: name and birth date, typed; the faith preference on its
 * own screen (ADR-0021); the cairn, explained. The first half looks back:
 * the opening, the reflections (one screen each, a field per follow-up,
 * the ones the preference allows), memory prompts at spots drawn once and
 * kept (ADR-0024), and how the year felt, on the slider. The halfway point
 * offers a rest. The second half looks forward: areas, how each one felt
 * (one area a screen), their levels, the direction from the 30-year vision
 * to the 5-year mark, by area, the stepping stones in two stages (ADR-0025),
 * goals guided area by area, an optional focus, the load check as a card,
 * and a review whose last button lays the first stone (ADR-0018).
 *
 * Each Waystone word is taught on its own screen first, and only then
 * underlined (`logic/glossary.ts`). Felt scores stay drafts, changeable from
 * the review, until the first stone is laid (ADR-0023). Signals and one-off
 * tasks aren't set up here: Signals are offered at the first check-in, and
 * tasks are added from the dashboard. Throughout, it starts small
 * (ADR-0020): one goal an area is plenty, and an area can have none.
 *
 * Everything saves as it is entered, and every step reached is recorded, so
 * the onboarding reopens at the exact step it was left on (ADR-0014). The
 * step order and the resume rule live in `logic/onboarding.ts`.
 */
import { Ban, Eye, Flag, Merge, Pause, Pencil, Plus, Repeat, Sparkles, Stone, X } from "lucide";
import type { Client } from "../data/client.ts";
import type { Category, FaithPreference, FeltScore, Goal, Level, Meeting, MemorySpot, Profile, QuestionDraw, StepReached, Task, TrajectoryItem } from "../data/types.ts";
import { MARKS, markAge } from "../logic/ages.ts";
import { birthDateParts, parseBirthDate } from "../logic/birth-date.ts";
import { contentText } from "../logic/content-files.ts";
import { copyFrom } from "../logic/copy.ts";
import { fieldsOf, headed, parseScript, type Prompt } from "../logic/content.ts";
import { drawFields } from "../logic/draw.ts";
import { feltDraftText, feltKey, feltPrefix, feltToCommit, readFeltDraft, type FeltDraft } from "../logic/felt.ts";
import { taughtBefore } from "../logic/glossary.ts";
import { AREA_BUCKET, GOAL_KINDS, areaProgress, areaPrompt, goalCountWords, priorityQuestion, whatHundredMeans } from "../logic/guided-goals.ts";
import { areaCount, goalsAcross, loadCheck } from "../logic/load.ts";
import { drawMemorySpots, spotsFor } from "../logic/memories.ts";
import { mergedName, planMerge } from "../logic/merge.ts";
import { halfOf, halfWords, memoryIndex, nextStep, onboardingSteps, onboardingYears, reflectIndex, resumeStep, type OnboardingYears } from "../logic/onboarding.ts";
import { describeConfig, type StyleChoice } from "../logic/styles.ts";
import { areaCountWords, suggestCategories } from "../logic/suggestions.ts";
import { activeMinutes, aboutDuration } from "../logic/time.ts";
import { markText, nearestStone, stonesOf } from "../logic/trajectory.ts";
import { localDay } from "../logic/today.ts";
import { latest } from "../logic/versions.ts";
import { autosave, button, fill, h, icon, note } from "../ui/dom.ts";
import { feltMark, feltSlider } from "../ui/felt-slider.ts";
import { choices, segmented } from "../ui/inputs.ts";
import { cairn } from "../ui/cairn.ts";
import { ALL_WORDS } from "../ui/term.ts";
import { faithPicker } from "./faith-picker.ts";
import { goalForm } from "./goal-form.ts";
import { NUDGES, onboardingPrompts, preferenceIn } from "./questions.ts";
import { pagedStep } from "./paged.ts";
import { finishWithReport } from "./report-writer.ts";
import { MARK_WORDS, memoryStep, pathDiagram, stoneList, stonesStep, trajectoryStep, writingStep, type AreaLine, type Mark } from "./shared-steps.ts";
import { stoneLaid } from "./stone-laid.ts";
import { runSteps, type Page } from "./stepper.ts";

/** The onboarding's own words, in `content/interface/onboarding.txt` (ADR-0027). */
const t = copyFrom("interface/onboarding.txt");

/** The three levels, each with its one line (ADR-0026). */
const levels = (): readonly { value: Level; text: string; detail: string }[] => [
  { value: "Core", text: t("levels.core"), detail: t("levels.core-detail") },
  { value: "Important", text: t("levels.important"), detail: t("levels.important-detail") },
  { value: "Light", text: t("levels.light"), detail: t("levels.light-detail") },
];
/** Removing something while it is first being set up still leaves a dated record, with this as its reason. */
const SETUP_REMOVAL = "Removed while setting up the first meeting.";
/** The kinds of goal, by their Lucide icon. */
const KIND_ICONS = { regular: Repeat, less: Ban, finish: Flag, feel: Sparkles } as const;

interface Context {
  readonly client: Client;
  readonly meeting: Meeting;
  readonly years: OnboardingYears;
  readonly today: string;
  readonly onDone: () => void;
  readonly screen: () => HTMLElement;
  profile: Profile;
  /** The reflections, as the faith preference allows (ADR-0021), and the steps they make. */
  prompts: Prompt[];
  /** Where the memory prompts fall, drawn once (ADR-0024). */
  spots: MemorySpot[];
  /** The fields drawn for a drawn screen (the inner life), saved once. */
  draws: QuestionDraw[];
  steps: string[];
  reached: StepReached[];
  /** Set by an Edit button on the review: Continue goes back to it. */
  returnToReview: boolean;
  /** The page of a paged step an Edit button asked for. */
  page: number | null;
}

export async function renderOnboarding(root: HTMLElement, client: Client, onDone: () => void): Promise<void> {
  let state = await client.getOnboarding();
  if (!state.meeting) {
    const years = onboardingYears(localDay());
    state = await client.beginOnboarding(years.periodStart, years.periodEnd);
  }
  const meeting = state.meeting!;
  // The years come from the day the meeting began, so a second half that
  // runs past midnight on December 31 still plans the right year.
  const started = localDay(new Date(meeting.startedAt));
  const [profile, spots, draws] = await Promise.all([client.getProfile(), client.listMemorySpots(meeting.id), client.listQuestionDraws("yearly")]);
  const context: Context = {
    client,
    meeting,
    years: onboardingYears(started),
    today: localDay(),
    onDone,
    screen: () => screen,
    profile,
    prompts: onboardingPrompts(preferenceIn(profile)),
    spots,
    draws: draws.filter((d) => d.meetingId === meeting.id),
    steps: [],
    reached: [...state.steps],
    returnToReview: false,
    page: null,
  };
  // Once the faith preference is known, so are the reflections: the memory
  // prompts and the drawn fields can be drawn.
  if (profile.faith !== null) await drawOnce(context);
  refreshSteps(context);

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
      label: (step) => halfWords(halfOf(step)),
      words: (step) => taughtBefore(context.steps, step, ALL_WORDS),
      // Everything is saved already: leaving only closes the screen.
      corner: () => h("div", { class: "corner" }, button(t("common.leave-for-now"), () => onDone(), { icon: Pause, className: "button quiet" })),
    },
    context.reached.length === 0 ? context.steps[0]! : resumeStep(context.steps, context.reached),
  );
}

function refreshSteps(context: Context): void {
  context.steps = onboardingSteps(context.prompts.length, spotsFor(context.spots, context.prompts.length).map((s) => s.position));
}

/** Draws the memory prompts and the drawn screens' fields, once, and keeps them. */
async function drawOnce(context: Context): Promise<void> {
  const { client, meeting } = context;
  if (context.spots.length === 0 && context.prompts.length > 0) {
    context.spots = await client.saveMemorySpots(meeting.id, drawMemorySpots(context.prompts.length, NUDGES));
  }
  const drawn = context.prompts.filter((p) => p.draw !== null);
  if (context.draws.length === 0 && drawn.length > 0) {
    const fields = drawn.flatMap((p) => drawFields(p.followUps.map((f) => f.text), p.draw!).map((prompt) => ({ bucket: p.bucket, prompt })));
    context.draws = await client.saveQuestionDraw(meeting.id, fields);
  }
}

/** A prompt's fields: its own, or for a drawn screen the ones drawn for this meeting. */
function fieldsFor(context: Context, prompt: Prompt): string[] {
  if (prompt.draw === null) return fieldsOf(prompt);
  const drawn = context.draws.filter((d) => d.bucket === prompt.bucket).sort((a, b) => a.position - b.position).map((d) => d.prompt);
  return drawn.length > 0 ? drawn : prompt.followUps.slice(0, prompt.draw).map((f) => f.text);
}

function script(context: Context, section: string): string[] {
  const fill = {
    name: context.profile.name ?? "",
    year: context.years.reviewLabel,
    "next-year": String(context.years.planYear),
  };
  return parseScript(contentText("onboarding/script.txt"), fill).get(section) ?? [];
}

/** A screen that only explains: its heading and words from the script, and anything to show with them. */
function explain(context: Context, section: string, ...body: (Node | null)[]): Page {
  const { heading, lines } = headed(script(context, section));
  return { heading, lines, body };
}

const live = (categories: readonly Category[]) => categories.filter((c) => latest(c) && !latest(c)!.retired);
const areaLines = (categories: readonly Category[]): AreaLine[] => live(categories).map((c) => ({ id: c.id, name: latest(c)!.name, level: latest(c)!.level }));

async function pageFor(step: string, context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting } = context;
  const index = reflectIndex(step);
  if (index !== null) {
    const prompt = context.prompts[index]!;
    return writingStep(client, meeting.id, prompt, t("reflect.count", { number: index + 1, total: context.prompts.length }), index === 0 ? script(context, "reflect") : [], fieldsFor(context, prompt));
  }
  const spotAt = memoryIndex(step);
  if (spotAt !== null) {
    const spot = spotsFor(context.spots, context.prompts.length).find((s) => s.position === spotAt)!;
    const { heading, lines } = headed(script(context, "memory"));
    return memoryStep(client, meeting.id, spot, heading, lines);
  }
  const where = { effectiveOn: context.today, setupReason: SETUP_REMOVAL };
  switch (step) {
    case "profile":
      return profilePage(context);
    case "faith":
      return faithPage(context);
    case "cairn":
      return explain(context, "cairn", cairn(0));
    case "opening":
      return { ...explain(context, "opening"), nextText: t("opening.begin") };
    case "felt":
      return yearFeltPage(context);
    case "halfway":
      return halfwayPage(context);
    case "second-half":
    case "areas-intro":
    case "levels-intro":
    case "toward-ten":
    case "toward-five":
    case "goals-intro":
      return explain(context, step);
    case "direction":
    case "stones-intro":
      return explain(context, step, pathDiagram());
    case "categories":
      return categoriesPage(context);
    case "category-felt":
      return areaFeltPage(context, goTo);
    case "levels":
      return levelsPage(context);
    case "vision":
    case "ten-year":
    case "five-year": {
      const { heading, lines } = headed(script(context, step));
      return trajectoryStep(client, step, where, heading, lines, ageLine(context, step), areaLines(await client.listCategories()));
    }
    case "stones-far":
    case "stones-near": {
      const { heading, lines } = headed(script(context, step));
      const core = areaLines(await client.listCategories()).filter((a) => a.level === "Core").map((a) => a.name);
      const hint = core.length > 0 ? t("common.core-areas", { areas: core.join(", ") }) : null;
      return stonesStep(client, step === "stones-far" ? "far" : "near", where, heading, lines, hint);
    }
    case "goals":
      return goalsPage(context, goTo);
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

// ---------------------------------------------------------------- before we begin

function profilePage(context: Context): Page {
  const { heading } = headed(script(context, "profile"));
  const name = h("input", { type: "text", class: "wide", "aria-label": t("profile.name-label"), value: context.profile.name ?? "", autofocus: true });
  const parts = birthDateParts(context.profile.birthday);
  const part = (label: string, placeholder: string, length: number, value: string) =>
    h("input", { type: "text", inputMode: "numeric", class: `date-part date-part-${length}`, "aria-label": label, placeholder, maxLength: length, value });
  const day = part(t("profile.day-label"), t("profile.day-placeholder"), 2, parts.day);
  const month = part(t("profile.month-label"), t("profile.month-placeholder"), 2, parts.month);
  const year = part(t("profile.year-label"), t("profile.year-placeholder"), 4, parts.year);
  const dateProblem = note();
  const check = () => parseBirthDate(day.value, month.value, year.value, context.today);
  // Typing moves on to the next box by itself, and anything but digits is let go quietly.
  for (const [box, onward] of [[day, month], [month, year], [year, null]] as const) {
    box.addEventListener("input", () => {
      box.value = box.value.replace(/\D/g, "");
      if (onward && box.value.length === box.maxLength) onward.focus();
      const whole = day.value && month.value && year.value.length === 4;
      const parsed = check();
      dateProblem.say(whole && "problem" in parsed ? parsed.problem : null);
    });
  }
  return {
    heading,
    body: [
      h("label", { class: "field stacked" }, h("span", {}, t("profile.name-question")), name),
      h("div", { class: "field stacked" }, h("span", {}, t("profile.born-question")), h("div", { class: "date-parts", role: "group", "aria-label": t("profile.date-label") }, day, h("span", { class: "quiet" }, "/"), month, h("span", { class: "quiet" }, "/"), year), dateProblem.element),
    ],
    ready: async () => {
      if (!name.value.trim()) return t("profile.name-missing");
      const parsed = check();
      if ("problem" in parsed) return parsed.problem;
      context.profile = await context.client.setProfile(name.value, parsed.day);
      return null;
    },
  };
}

function faithPage(context: Context): Page {
  const { heading, lines } = headed(script(context, "faith"));
  let faith: FaithPreference | null = context.profile.faith === null ? null : preferenceIn(context.profile);
  return {
    heading,
    lines,
    body: [faithPicker(faith, (picked) => (faith = picked))],
    ready: async () => {
      if (!faith) return t("faith.pick-one");
      context.profile = await context.client.setFaith(faith.faith, faith.tradition);
      // The reflections follow the answer, and so do the memory prompts' places.
      context.prompts = onboardingPrompts(preferenceIn(context.profile));
      await drawOnce(context);
      refreshSteps(context);
      return null;
    },
  };
}

// ---------------------------------------------------------------- felt scores, as drafts

/** The meeting's felt drafts, by key, and the scores already set for good (from before ADR-0023). */
async function feltState(context: Context): Promise<{ drafts: Map<string, FeltDraft>; set: FeltScore[] }> {
  const [drafts, set] = await Promise.all([context.client.listDrafts(feltPrefix(context.meeting.id)), context.client.listFeltScores(context.meeting.id)]);
  return { drafts: new Map(drafts.flatMap((d) => (readFeltDraft(d.text) ? [[d.key, readFeltDraft(d.text)!] as const] : []))), set };
}

/** A felt score as it stands: set for good, or a draft, or nothing yet. */
function feltOf(state: Awaited<ReturnType<typeof feltState>>, meetingId: string, categoryId: string | null): { score: number; note: string | null; fixed: boolean } | null {
  const set = state.set.find((f) => (categoryId === null ? f.scope === "overall" : f.scope === "category" && f.categoryId === categoryId));
  if (set) return { score: set.score, note: set.note, fixed: true };
  const draft = state.drafts.get(feltKey(meetingId, categoryId === null ? "overall" : "category", categoryId));
  return draft ? { ...draft, fixed: false } : null;
}

async function yearFeltPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const { heading, lines } = headed(script(context, "felt"));
  const now = feltOf(await feltState(context), meeting.id, null);
  const save = autosave((score: number) => client.saveDraft(feltKey(meeting.id, "overall"), feltDraftText({ score, note: null })));
  const slider = feltSlider({ label: heading ?? t("felt.label"), value: now?.score ?? null, fixed: now?.fixed, onChange: (score) => save.change(score) });
  return {
    heading,
    lines,
    body: [slider.element],
    save: save.flush,
    ready: async () => (slider.value() === null ? t("felt.move-slider") : null),
  };
}

function halfwayPage(context: Context): Page {
  const { heading, lines } = headed(script(context, "halfway"));
  const minutes = activeMinutes(context.reached, "halfway");
  return {
    heading,
    lines,
    body: [cairn(0), minutes === null ? null : h("p", { class: "duration" }, t("halfway.so-far", { duration: aboutDuration(minutes) }))],
    nextText: t("halfway.carry-on"),
    quietNext: true,
    aside: button(t("halfway.stop-here"), () => context.onDone(), { icon: Pause, className: "button quiet" }),
  };
}

// ---------------------------------------------------------------- paged steps

/** A paged step of the onboarding: an Edit button's page first, and onward to the review when it sent the user here. */
function paged(context: Context, name: string, count: () => Promise<number>, render: Parameters<typeof pagedStep>[0]["render"], goTo: (step: string) => Promise<void>): Promise<Page> {
  const start = context.page;
  context.page = null;
  return pagedStep({
    client: context.client,
    meetingId: context.meeting.id,
    name,
    steps: context.steps,
    reached: context.reached,
    start,
    count,
    render,
    onward: () => goTo(context.returnToReview ? "review" : nextStep(context.steps, name) ?? "review"),
  });
}

/** How each area felt, one area a page (ADR-0026), on the slider, with an optional line on why. */
async function areaFeltPage(context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting } = context;
  let areas = live(await client.listCategories());
  const page = await paged(
    context,
    "category-felt",
    async () => (areas = live(await client.listCategories())).length,
    async (index) => {
      const area = areas[index];
      if (!area) return { body: [] };
      const name = latest(area)!.name;
      const now = feltOf(await feltState(context), meeting.id, area.id);
      let score = now?.score ?? null;
      const why = h("textarea", { class: "writing short", rows: 3, "aria-label": t("category-felt.why-label"), value: now?.note ?? "", disabled: now?.fixed });
      const key = feltKey(meeting.id, "category", area.id);
      const save = autosave(() => (score === null ? Promise.resolve() : client.saveDraft(key, feltDraftText({ score, note: why.value.trim() || null }))));
      const slider = feltSlider({ label: t("common.how-felt", { name }), value: score, fixed: now?.fixed, onChange: (s) => ((score = s), save.change(undefined)) });
      why.addEventListener("input", () => save.change(undefined));
      return {
        body: [
          h("p", { class: "progress" }, areaProgress(index, areas.length)),
          h("h2", {}, name),
          slider.element,
          h("label", { class: "field stacked" }, h("span", {}, t("category-felt.why-question")), why),
        ],
        save: save.flush,
        ready: async () => (slider.value() === null ? t("category-felt.move-slider") : null),
      };
    },
    goTo,
  );
  return { ...page, lines: script(context, "category-felt") };
}

// ---------------------------------------------------------------- areas and levels

async function categoriesPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const { heading, lines } = headed(script(context, "categories"));
  const [answers, memories] = await Promise.all([client.listAnswers(meeting.id), client.listMemories(meeting.id)]);
  const listed = h("ul", { class: "chosen" });
  const count = h("p", { class: "quiet area-count" });
  const offers = h("div", { class: "suggestions" });
  const combine = h("div", { class: "actions" });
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
          button(t("common.remove", { what: v.name }), async () => {
            await client.saveCategoryVersion({ categoryId: c.id, name: v.name, level: v.level, effectiveOn: context.today, retired: true, reason: SETUP_REMOVAL });
            await draw();
          }, { icon: X, iconOnly: true, className: "icon-button" }),
        );
      }),
    );
    count.textContent = areaCountWords(categories.length);
    fill(combine, categories.length > 1 ? button(t("categories.combine-two"), () => void openMerge(categories), { icon: Merge, className: "button quiet" }) : null);
    const { fromWriting, common } = suggestCategories([...answers.map((a) => a.answer), ...memories.map((m) => m.text)], names, preferenceIn(context.profile).faith);
    const chip = (name: string) => button(name, () => void addCategory(name), { icon: Plus, className: "chip" });
    fill(
      offers,
      fromWriting.length > 0 ? h("div", { class: "chips chips-writing" }, h("span", { class: "chips-label" }, t("categories.from-writing")), fromWriting.map(chip)) : null,
      common.length > 0 ? h("div", { class: "chips chips-common" }, h("span", { class: "chips-label" }, fromWriting.length > 0 ? t("categories.others") : t("categories.some")), common.map(chip)) : null,
    );
  };

  /** Combining two areas into one (ADR-0018). Setup, so no reason is asked for. */
  const openMerge = async (categories: readonly Category[]) => {
    const felt = await feltState(context);
    const scoreOf = (c: Category) => feltOf(felt, meeting.id, c.id)?.score ?? null;
    const mergeProblem = note();
    const pick = (label: string, selected: number) =>
      h("select", { "aria-label": label }, categories.map((c, i) => h("option", { value: c.id, selected: i === selected }, latest(c)!.name)));
    const one = pick(t("categories.pick-first-label"), 0);
    const other = pick(t("categories.pick-second-label"), 1);
    const byId = (id: string) => categories.find((c) => c.id === id)!;
    const name = h("input", { type: "text", class: "wide", "aria-label": t("categories.merged-name-label"), value: mergedName(latest(categories[0]!)!.name, latest(categories[1]!)!.name) });
    let named = false;
    name.addEventListener("input", () => (named = true));
    let keepFelt: string | undefined;
    const feltSlot = h("div", { class: "field" });
    const drawFelt = () => {
      keepFelt = undefined;
      const [a, b] = [byId(one.value), byId(other.value)];
      const [fa, fb] = [scoreOf(a), scoreOf(b)];
      fill(
        feltSlot,
        fa !== null && fb !== null && a !== b
          ? [`${t("categories.keep-which-felt")} `, segmented(t("categories.felt-to-keep-label"), [{ value: a.id, text: `${latest(a)!.name}: ${fa}` }, { value: b.id, text: `${latest(b)!.name}: ${fb}` }], undefined, (id) => (keepFelt = id))]
          : null,
      );
    };
    const changed = () => {
      if (!named) name.value = mergedName(latest(byId(one.value))!.name, latest(byId(other.value))!.name);
      drawFelt();
    };
    one.addEventListener("change", changed);
    other.addEventListener("change", changed);
    drawFelt();
    const form = h(
      "form",
      { class: "goal-form merge-form" },
      h("p", {}, `${t("categories.combine-lead")} `, one, ` ${t("categories.combine-with")} `, other),
      h("label", { class: "field" }, `${t("categories.call-it")} `, name),
      feltSlot,
      h("div", { class: "actions" }, button(t("categories.cancel"), () => mergeSlot.replaceChildren(), { className: "button quiet" }), button(t("categories.combine-button"), () => undefined, { icon: Merge, type: "submit" })),
      mergeProblem.element,
    );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const [a, b] = [byId(one.value), byId(other.value)];
      if (a === b) return mergeProblem.say(t("categories.pick-two-different"));
      const side = (c: Category) => ({ id: c.id, name: latest(c)!.name, level: latest(c)!.level, felt: scoreOf(c) });
      const plan = planMerge(side(a), side(b), name.value, keepFelt);
      if (plan.needs) return mergeProblem.say(t("categories.pick-felt"));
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

  const name = h("input", { type: "text", "aria-label": t("categories.new-area-label"), placeholder: t("categories.new-area-placeholder"), autofocus: true });
  const form = h("form", { class: "inline-form" }, name, button(t("common.add"), () => undefined, { icon: Plus, type: "submit" }));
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
    heading,
    lines,
    body: [listed, count, form, offers, h("p", { class: "quiet" }, t("categories.split-or-combine")), combine, mergeSlot, problem.element],
    ready: async () => (live(await client.listCategories()).length > 0 ? null : t("categories.add-one")),
  };
}

/** One area carries on under the combined name; the other is retired, and its goals, tasks and felt draft go with it. */
async function mergeAreas(context: Context, keep: string, retire: string, name: string, level: Level): Promise<void> {
  const { client, meeting, years } = context;
  const [categories, goals, tasks] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks()]);
  const gone = latest(categories.find((c) => c.id === retire)!)!;
  const reason = `Combined into ${name} while setting up the first meeting.`;
  await client.saveCategoryVersion({ categoryId: keep, name, level, effectiveOn: context.today });
  await client.saveCategoryVersion({ categoryId: retire, name: gone.name, level: gone.level, effectiveOn: context.today, retired: true, reason });
  // The kept area holds the felt score to keep (`planMerge` chose it so); the other's draft is let go.
  await client.saveDraft(feltKey(meeting.id, "category", retire), null);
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

/** Each area as a card: its felt score as a small mark, and three larger choices for its level. */
async function levelsPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const { heading, lines } = headed(script(context, "levels"));
  const categories = live(await client.listCategories());
  const felt = await feltState(context);
  const problem = note();
  return {
    heading,
    lines,
    body: [
      h(
        "ul",
        { class: "level-cards" },
        categories.map((c) => {
          const v = latest(c)!;
          return h(
            "li",
            { class: "level-card" },
            h("header", { class: "review-header" }, h("h3", {}, v.name), feltMark(feltOf(felt, meeting.id, c.id)?.score ?? null, t("common.how-felt", { name: v.name }))),
            choices(t("levels.level-of", { area: v.name }), levels(), v.level, (level) =>
              void client.saveCategoryVersion({ categoryId: c.id, name: v.name, level, effectiveOn: context.today }).then(() => problem.say(null), (e) => problem.say(String(e))),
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
  return t("common.age-line", { year: mark.year, age: mark.age });
}

// ---------------------------------------------------------------- goals

const liveGoals = (goals: readonly Goal[]) => goals.filter((g) => latest(g) && !latest(g)!.retired);
const plannedTasks = (tasks: readonly Task[], meetingId: string) => tasks.filter((t) => t.plannedAt === meetingId && t.versions.at(-1)!.status === "open");

function removeGoal(context: Context, g: Goal): Promise<unknown> {
  const v = latest(g)!;
  return context.client.saveGoalVersion({ ...v, goalId: g.id, effectiveOn: context.years.planStart, retired: true, reason: SETUP_REMOVAL, meetingId: null });
}

function removeTask(context: Context, t: Task): Promise<unknown> {
  const v = t.versions.at(-1)!;
  return context.client.saveTaskVersion({ ...v, taskId: t.id, status: "dropped", doneOn: null, reason: SETUP_REMOVAL, meetingId: null });
}

/**
 * The goals, guided (ADR-0018, ADR-0026): each area on two pages. Picture
 * it, in one small field; then pick one goal, or none, with the area's
 * 5-year line and the nearest stepping stone quoted above. The kind of goal
 * is a card; "Just watch it for now" is a card of equal weight, which moves
 * on with none, the area watched for a quarter (ADR-0020).
 */
async function goalsPage(context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting, years } = context;
  let areas = live(await client.listCategories());
  const page = await paged(
    context,
    "goals",
    async () => (areas = live(await client.listCategories())).length * 2,
    async (index, redraw, move) => {
      const area = areas[Math.floor(index / 2)];
      if (!area) return { body: [] };
      const name = latest(area)!.name;
      const progress = h("p", { class: "progress" }, areaProgress(Math.floor(index / 2), areas.length));
      if (index % 2 === 0) {
        const prompt = areaPrompt(name, years.planYear);
        const answers = await client.listAnswers(meeting.id);
        const text = h("textarea", { class: "writing short", rows: 3, "aria-label": prompt, value: answers.find((a) => a.prompt === prompt)?.answer ?? "" });
        const save = autosave((value: string) => client.saveAnswer(meeting.id, AREA_BUCKET, prompt, value));
        text.addEventListener("input", () => save.change(text.value));
        return { body: [progress, h("h2", {}, name), h("label", { class: "field stacked" }, h("span", {}, prompt), text)], save: save.flush };
      }
      const [goals, tasks, items] = await Promise.all([client.listGoals(), client.listTasks(), client.listTrajectory()]);
      const own = liveGoals(goals).filter((g) => latest(g)!.categoryId === area.id);
      const ownTasks = plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === area.id);
      const fiveYear = markText(items, "five-year", area.id);
      const stone = nearestStone(items);
      const slot = h("div", { class: "form-slot" });
      const removeButton = (what: string, remove: () => Promise<unknown>) => button(t("common.remove", { what }), async () => (await remove(), redraw()), { icon: X, iconOnly: true, className: "icon-button" });
      const open = (choices: readonly StyleChoice[]) =>
        slot.replaceChildren(
          goalForm({
            categories: areas,
            categoryId: area.id,
            choices,
            fixedCategory: true,
            showMeaning: true,
            noElevated: true,
            plainPriority: priorityQuestion(name),
            submitText: t("common.add"),
            onCancel: () => slot.replaceChildren(),
            onSubmit: async (r) => {
              await client.saveGoalVersion({ goalId: null, categoryId: r.categoryId, name: r.name, priority: r.priority, style: r.config!.style, config: r.config!, effectiveOn: years.planStart });
              await redraw();
            },
          }),
        );
      const none = own.length + ownTasks.length === 0;
      return {
        body: [
          progress,
          h("h2", {}, name),
          h(
            "div",
            { class: "quotes" },
            fiveYear || markText(items, "five-year")
              ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, fiveYear ? t("goals.five-year-mark-for", { area: name }) : MARK_WORDS["five-year"]), h("p", {}, fiveYear || markText(items, "five-year")))
              : null,
            stone ? h("blockquote", { class: "above" }, h("span", { class: "chips-label" }, t("goals.nearest-stone")), h("p", {}, stone)) : null,
          ),
          h("p", { class: "script" }, script(context, "goals")[0] ?? ""),
          h(
            "ul",
            { class: "plan-list" },
            own.map((g) => {
              const v = latest(g)!;
              return h("li", { class: "plan-item" }, h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}`), h("span", { class: "meaning" }, whatHundredMeans(v.name, { config: v.config }))), removeButton(v.name, () => removeGoal(context, g)));
            }),
            // One-off tasks are added from the dashboard now; any planned here before stay listed.
            ownTasks.map((task) => {
              const v = task.versions.at(-1)!;
              return h("li", { class: "plan-item" }, h("span", {}, v.title, h("span", { class: "entry-detail" }, ` ${t("common.one-off")}`)), removeButton(v.title, () => removeTask(context, task)));
            }),
          ),
          none ? null : h("p", { class: "quiet goal-count" }, goalCountWords(own.length + ownTasks.length)),
          h(
            "div",
            { class: "kind-cards", role: "group", "aria-label": t("goals.kind-label", { area: name }) },
            GOAL_KINDS.map((k) =>
              h(
                "button",
                { type: "button", class: "kind-card", onclick: () => open(k.choices) },
                icon(KIND_ICONS[k.key as keyof typeof KIND_ICONS]),
                h("span", { class: "choice-text" }, k.name),
                h("span", { class: "choice-detail" }, `“${k.example}”`),
              ),
            ),
            none
              ? h("button", { type: "button", class: "kind-card kind-watch", onclick: () => void move(index + 1) }, icon(Eye), h("span", { class: "choice-text" }, t("goals.no-goal-yet")), h("span", { class: "choice-detail" }, t("goals.no-goal-yet-detail")))
              : null,
          ),
          slot,
        ],
      };
    },
    goTo,
  );
  return page;
}

// ---------------------------------------------------------------- focus and load

/** The quarter's focus (ADR-0026): optional, with "No focus this quarter" chosen until another is. */
async function focusPage(context: Context): Promise<Page> {
  const { client, meeting, years } = context;
  const { heading, lines } = headed(script(context, "focus"));
  const categories = live(await client.listCategories());
  const chosen = await client.getFocus(years.firstQuarter);
  const options = [{ value: "", text: t("focus.none") }, ...categories.map((c) => ({ value: c.id, text: latest(c)!.name }))];
  const problem = note();
  let picked = chosen ? chosen.categoryId ?? "" : "";
  return {
    heading,
    lines,
    body: [
      choices(t("common.first-quarter-focus"), options, picked, (id) => {
        picked = id;
        void client.chooseFocus(years.firstQuarter, id || null, null, meeting.id).then(() => problem.say(null), (e) => problem.say(String(e)));
      }),
      problem.element,
    ],
    // Left as it was offered, no focus is the choice.
    save: async () => {
      if (!chosen && picked === "" && !(await client.getFocus(years.firstQuarter))) await client.chooseFocus(years.firstQuarter, null, null, meeting.id);
    },
  };
}

/**
 * The load check as a card (ADR-0018, ADR-0026): each area with its level
 * as a stone and its goals as dots, the total at the foot, and one question
 * under it. The notes and the trimming wait behind "Let me lighten it"; it
 * never blocks (ADR-0020).
 */
async function loadPage(context: Context): Promise<Page> {
  const { client, meeting } = context;
  const { heading, lines } = headed(script(context, "load"));
  const card = h("div", { class: "load-check" });
  const lighten = h("div", { class: "lighten", hidden: true });
  const draw = async () => {
    const [categories, goals, tasks] = await Promise.all([client.listCategories(), client.listGoals(), client.listTasks()]);
    const areas = live(categories);
    const rows = areas.map((c) => {
      const v = latest(c)!;
      const own = liveGoals(goals).filter((g) => latest(g)!.categoryId === c.id);
      const ownTasks = plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === c.id);
      return { c, v, own, ownTasks };
    });
    const check = loadCheck(rows.map((r) => ({ name: r.v.name, level: r.v.level, goals: r.own.length, tasks: r.ownTasks.length })));
    const dots = (n: number, className: string) => Array.from({ length: n }, () => h("span", { class: className }));
    fill(
      card,
      h(
        "table",
        { class: "load-card" },
        h(
          "tbody",
          {},
          rows.map((r) =>
            h(
              "tr",
              {},
              h("th", { scope: "row" }, r.v.name),
              h("td", { class: "load-level" }, icon(Stone, `icon stone-level stone-level-${r.v.level.toLowerCase()}`), h("span", { class: "entry-detail" }, r.v.level)),
              h(
                "td",
                { class: "load-goals", "aria-label": `${r.own.length === 1 ? t("common.goals-one", { count: r.own.length }) : t("common.goals-many", { count: r.own.length })}${r.ownTasks.length ? `, ${t("load.one-off-count", { count: r.ownTasks.length })}` : ""}` },
                r.own.length + r.ownTasks.length === 0 ? [icon(Eye), h("span", { class: "entry-detail" }, t("goals.watching").toLowerCase())] : [...dots(r.own.length, "dot"), ...dots(r.ownTasks.length, "dot hollow")],
              ),
            ),
          ),
        ),
        h("tfoot", {}, h("tr", {}, h("td", { colspan: 3 }, `${goalsAcross(check.goals, check.tasks, check.areas)}.`))),
      ),
      check.heavy ? h("p", { class: "quiet load-headline" }, check.headline) : null,
    );
    const trim = (what: string, remove: () => Promise<unknown>) => button(t("load.trim", { what }), async () => (await remove(), draw()), { icon: X, iconOnly: true, className: "icon-button" });
    fill(
      lighten,
      check.notes.map((n) => h("p", { class: "quiet" }, n)),
      h("p", { class: "quiet" }, t("load.keep-few")),
      rows
        .filter((r) => r.own.length + r.ownTasks.length > 0)
        .map((r) =>
          h(
            "section",
            { class: "area" },
            h("h3", {}, r.v.name),
            h(
              "ul",
              { class: "plan-list" },
              r.own.map((g) => h("li", { class: "plan-item" }, h("span", {}, latest(g)!.name), trim(latest(g)!.name, () => removeGoal(context, g)))),
              r.ownTasks.map((task) => h("li", { class: "plan-item" }, h("span", {}, task.versions.at(-1)!.title, h("span", { class: "entry-detail" }, ` ${t("common.one-off")}`)), trim(task.versions.at(-1)!.title, () => removeTask(context, task)))),
            ),
          ),
        ),
    );
  };
  await draw();
  const ask = lines.slice(1);
  return {
    heading,
    lines: lines.slice(0, 1),
    body: [card, ...ask.map((line) => h("p", { class: "script" }, line)), lighten],
    nextText: t("load.feels-right"),
    quietNext: true,
    aside: button(t("load.lighten"), () => {
      lighten.hidden = false;
      lighten.scrollIntoView?.({ block: "nearest" });
    }, { className: "button quiet" }),
  };
}

// ---------------------------------------------------------------- the review and the stone

/** "3 goals across 2 areas, leading with Health." */
function plan(goals: number, areas: number, focusName: string | null): string {
  const fill = { goals: goals === 1 ? t("common.goals-one", { count: goals }) : t("common.goals-many", { count: goals }), areas: areaCount(areas) };
  return focusName ? t("review.plan-leading", { ...fill, area: focusName }) : t("review.plan", fill);
}

/** The path from the 30-year vision down to the year ahead: shown as the first stone is laid. */
function pathOf(context: Context, items: readonly TrajectoryItem[], goals: number, areas: number, focusName: string | null): HTMLElement {
  const mark = (kind: Mark) =>
    h("li", { class: "path-mark" }, h("span", { class: "chips-label" }, `${MARK_WORDS[kind]}${ageLine(context, kind) ? ` · ${ageLine(context, kind)}` : ""}`), h("p", {}, markText(items, kind) || t("review.still-to-come")));
  const stones = (stage: "near" | "far") => [...stonesOf(items, stage)].reverse().map((s) => h("li", { class: "path-stone" }, h("p", {}, latest(s)!.text)));
  return h(
    "ol",
    { class: "path", reversed: true },
    mark("vision"),
    mark("ten-year"),
    stones("far"),
    mark("five-year"),
    stones("near"),
    h(
      "li",
      { class: "path-mark" },
      h("span", { class: "chips-label" }, String(context.years.planYear)),
      h("p", {}, plan(goals, areas, focusName)),
    ),
  );
}

/** Sets the onboarding's felt scores for good (ADR-0023): every draft still standing for the year and a live area. */
async function commitFelt(context: Context): Promise<void> {
  const { client, meeting } = context;
  const [drafts, set, categories] = await Promise.all([client.listDrafts(feltPrefix(meeting.id)), client.listFeltScores(meeting.id), client.listCategories()]);
  if (drafts.length === 0) return;
  const scores = feltToCommit(meeting.id, drafts, set, { areas: new Set(live(categories).map((c) => c.id)), goals: new Set() });
  await client.commitFeltScores(meeting.id, scores);
}

/**
 * Everything on one paper before the first stone is laid (ADR-0018). Each
 * section's plain Edit button goes to its step, whose Continue comes back
 * here; its accessible name says what it edits.
 */
async function reviewPage(context: Context, goTo: (step: string) => Promise<void>): Promise<Page> {
  const { client, meeting, years } = context;
  const { heading, lines } = headed(script(context, "review"));
  const [categories, goals, tasks, items, felt, focus] = await Promise.all([
    client.listCategories(),
    client.listGoals(),
    client.listTasks(),
    client.listTrajectory(),
    feltState(context),
    client.getFocus(years.firstQuarter),
  ]);
  const areas = live(categories);
  const edit = (what: string, step: string, page: number | null = null) =>
    button(t("review.edit"), () => {
      context.returnToReview = true;
      context.page = page;
      void goTo(step);
    }, { icon: Pencil, className: "button quiet edit-link", label: t("review.edit-label", { what }) });
  const section = (title: string, editButton: HTMLElement | null, ...body: (Node | null | (Node | null)[])[]) =>
    h("section", { class: "review-section" }, h("header", { class: "review-header" }, h("h3", {}, title), editButton), ...body);
  const focusName = focus?.categoryId ? latest(categories.find((c) => c.id === focus.categoryId)!)?.name ?? null : null;
  const watched = (c: Category) => !liveGoals(goals).some((g) => latest(g)!.categoryId === c.id) && !plannedTasks(tasks, meeting.id).some((t) => t.versions.at(-1)!.categoryId === c.id);
  const markSection = (kind: Mark, step: string, what: string) => {
    const lines = areas.flatMap((c) => {
      const text = markText(items, kind, c.id);
      return text ? [h("li", {}, h("span", { class: "entry-detail" }, `${latest(c)!.name}: `), text)] : [];
    });
    return section(
      MARK_WORDS[kind],
      edit(what, step),
      h("p", {}, markText(items, kind) || t("review.not-written"), ageLine(context, kind) ? h("span", { class: "entry-detail" }, ` ${ageLine(context, kind)}`) : null),
      lines.length > 0 ? h("ul", { class: "plan-list" }, lines) : null,
    );
  };
  const overall = feltOf(felt, meeting.id, null);
  const goalCount = liveGoals(goals).length;
  return {
    heading,
    lines,
    body: [
      section(t("review.you"), edit(t("review.edit-profile"), "profile"), h("p", {}, context.profile.name ?? "")),
      section(t("common.how-felt", { name: years.reviewLabel }), edit(t("review.edit-felt"), "felt"), feltMark(overall?.score ?? null, t("common.how-felt", { name: years.reviewLabel }))),
      section(
        t("review.areas"),
        edit(t("review.edit-areas"), "categories"),
        h("ul", { class: "plan-list" }, areas.map((c) => h("li", { class: "plan-item" }, h("span", {}, latest(c)!.name, watched(c) ? h("span", { class: "entry-detail" }, `, ${t("goals.watching").toLowerCase()}`) : null)))),
      ),
      section(
        t("review.each-area-felt"),
        edit(t("review.edit-each-area-felt"), "category-felt", 0),
        h("ul", { class: "plan-list" }, areas.map((c) => h("li", { class: "plan-item" }, h("span", {}, latest(c)!.name), feltMark(feltOf(felt, meeting.id, c.id)?.score ?? null, t("common.how-felt", { name: latest(c)!.name }))))),
      ),
      section(
        t("review.levels"),
        edit(t("review.edit-levels"), "levels"),
        h("ul", { class: "plan-list" }, areas.map((c) => h("li", { class: "plan-item" }, h("span", {}, latest(c)!.name, h("span", { class: "entry-detail" }, ` ${latest(c)!.level}${focus?.categoryId === c.id ? `, ${t("review.is-focus")}` : ""}`))))),
      ),
      markSection("vision", "vision", t("review.edit-vision")),
      markSection("ten-year", "ten-year", t("review.edit-ten-year")),
      section(t("review.stones-far"), edit(t("review.edit-stones-far"), "stones-far"), stoneList(items, "far")),
      markSection("five-year", "five-year", t("review.edit-five-year")),
      section(t("review.stones-near"), edit(t("review.edit-stones-near"), "stones-near"), stoneList(items, "near")),
      section(
        t("review.goals-for", { year: years.planYear }),
        null,
        areas.map((c, i) => {
          const own = liveGoals(goals).filter((g) => latest(g)!.categoryId === c.id);
          const ownTasks = plannedTasks(tasks, meeting.id).filter((t) => t.versions.at(-1)!.categoryId === c.id);
          return h(
            "div",
            { class: "review-area" },
            h("header", { class: "review-header" }, h("h4", {}, latest(c)!.name), edit(t("review.edit-goals-for", { area: latest(c)!.name }), "goals", i * 2 + 1)),
            own.length + ownTasks.length === 0
              ? h("p", { class: "quiet" }, t("review.no-goals", { watching: t("goals.watching").toLowerCase() }))
              : h(
                  "ul",
                  { class: "plan-list" },
                  own.map((g) => {
                    const v = latest(g)!;
                    return h("li", {}, h("span", {}, v.name, h("span", { class: "entry-detail" }, ` ${describeConfig(v.config)}`)), h("span", { class: "meaning" }, whatHundredMeans(v.name, { config: v.config })));
                  }),
                  ownTasks.map((task) => h("li", {}, h("span", {}, task.versions.at(-1)!.title, h("span", { class: "entry-detail" }, ` ${t("common.one-off")}`)))),
                ),
          );
        }),
      ),
      section(t("common.first-quarter-focus"), edit(t("review.edit-focus"), "focus"), h("p", {}, focusName ?? t("review.no-focus"))),
    ],
    nextText: t("review.lay-stone"),
    aside: h("span", { class: "quiet" }, script(context, "review-felt")[0] ?? ""),
    finish: async () => {
      // Felt scores are set for good as the stone is laid (ADR-0023); then
      // the report is built and kept as the meeting finishes (ADR-0002).
      await commitFelt(context);
      const finished = await finishWithReport(client, meeting);
      const minutes = activeMinutes(context.reached);
      // The path is revealed as the stone is laid.
      const reveal = h(
        "div",
        { class: "reveal-path" },
        script(context, "reveal").map((line) => h("p", { class: "script" }, line)),
        pathOf(context, items, goalCount, areas.length, focusName),
        minutes === null ? null : h("p", { class: "duration" }, t("review.took", { duration: aboutDuration(minutes) })),
      );
      stoneLaid(context.screen(), client, finished.meeting.id, finished.report, t("review.stone-laid"), context.onDone, true, reveal);
    },
  };
}
